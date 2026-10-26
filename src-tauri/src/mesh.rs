//! mesh.rs —— 同账号设备网的**客户端**(Tailscale 式「登录即成网」)。
//!
//! 在此之前,接入一台自己的远程主机要手工粘一串 PLRK1 连接码;N 台机器两两互连是 N² 次
//! 粘贴,还要各自保管对端的 owner 令牌。这个模块把那一步整个删掉:
//!
//! ```text
//! 用户在统一登录页填「邮箱 + 验证码」
//!   → 本机拿到身份断言 → pin 账号中心并通过本机成员准入
//!   → 向云端目录入网,把长期设备密钥 + UID + URL 原子落入 collab.db
//!   → 后台每 60s:报到 + 取同账号设备清单
//!       对清单里的设备实探 tunnel/session:
//!         iroh 隧道 → 拿新断言去**对端**换它的本机会话 token → fs_mount 挂成本机盘符
//! ```
//!
//! 三条设计上的要紧事:
//!  · **云端不持有远程盘会话或设备私钥。** 它只签身份断言；对端还要经过自己的成员资格、
//!    设备 proof、grant/冷静期与撤销闸。账号中心签名权一旦失陷仍是严重事件（可伪造身份），
//!    因而公网传输必须 HTTPS、authority 必须 pin，不能把“云端不存盘 token”夸成绝对安全。
//!  · **设备密钥落本机、可按设备吊销。** 丢一台电脑不必改密码,在别的设备上把它踢出设备网即可。
//!  · **对端离线不拆盘。** 只要它还在设备网名册上,盘符就留着,由 fsmount 看门狗等它回来 ——
//!    拆了再挂会换盘符,正在用的资源管理器窗口全断,那比"暂时读不到"糟得多。
#![cfg(feature = "collab-host")]

use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

/// 心跳周期。权威侧判在线的窗口是它的 3 倍余量(见 collab::mesh::ONLINE_WINDOW)。
const ANNOUNCE_TICK: Duration = Duration::from_secs(60);
/// 首次入网后第一轮对账等多久 —— 别让用户填完账号还要干等一分钟。
const FIRST_TICK: Duration = Duration::from_secs(2);
/// 与云端账号中心通信的超时。连不上要快失败:后台循环下一拍再试,不能把线程吊死。
const CLOUD_TIMEOUT: Duration = Duration::from_secs(12);
/// 等对端主人在弹窗上点「允许」时的重试间隔。
const APPROVAL_TICK: Duration = Duration::from_secs(5);
/// 链路错误码:对端正在弹窗确认(见 collab::approvals)。
const APPROVAL_PENDING: &str = "approval_pending";

/// 入网地址:用户填了就用用户的;没填先看环境变量,最后落到 `config/deploy.json` 里的官方云机。
/// 明文 HTTP 仍由 [`validate_authority_url`] 要求显式确认,这里不把默认地址当成已经登录成功。
fn default_authority() -> Result<String, String> {
    crate::runtime::deploy::account_authority_from_env()
}

// meta 键(都落在 collab.db,桌面双击启动也能读到 —— 环境变量在这个场景根本不存在)
const K_URL: &str = "mesh_url";
const K_KEY: &str = "mesh_key";
const K_UID: &str = "mesh_uid";

// ────────────────────────────── 本机身份小工具 ──────────────────────────────

fn my_name() -> String {
    std::env::var("COMPUTERNAME")
        .or_else(|_| std::env::var("HOSTNAME"))
        .unwrap_or_else(|_| "我的电脑".into())
}

fn my_os() -> String {
    std::env::consts::OS.to_string()
}

fn my_ver() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

/// 本机 iroh NodeId。设备网里「一台机器」的身份就是它。
/// 还没就绪(隧道未起/无 collab-net)时返回空串 —— 调用方据此判「稍后重试」。
fn my_node_id() -> String {
    #[cfg(feature = "collab-net")]
    {
        crate::collab::tunnel::host_node_id().unwrap_or_default()
    }
    #[cfg(not(feature = "collab-net"))]
    {
        String::new()
    }
}

// ────────────────────────────── 落库的入网状态 ──────────────────────────────

fn meta(k: &str) -> String {
    crate::collab::db::meta_get(k).unwrap_or_default()
}

/// 账号 UID 只有在设备密钥仍有效时才是当前身份。旧版本退网只清 `mesh_key`，因此这里也
/// fail closed：哪怕磁盘里残留过 UID，未入网状态也绝不再把它当成当前账号回给 UI。
fn current_uid(enrolled: bool, stored: String) -> String {
    if enrolled {
        stored
    } else {
        String::new()
    }
}

fn visible_uid() -> String {
    current_uid(cfg().is_some(), meta(K_UID))
}

struct Cfg {
    url: String,
    key: String,
}

/// 已入网的配置。任一项为空 = 还没入网。
fn cfg() -> Option<Cfg> {
    let url = meta(K_URL);
    let key = meta(K_KEY);
    if url.is_empty() || key.is_empty() {
        return None;
    }
    Some(Cfg { url, key })
}

// ────────────────────────────── 已建立的链路 ──────────────────────────────

struct Link {
    name: String,
    port: u16,
    /// 对端主机签给我的会话 token;None = 还没换到(下一拍重试)。
    token: Option<String>,
    /// 当前链路阶段：connecting / authenticating / mounting / ready / degraded。
    phase: String,
    /// 稳定错误码，UI 不再靠中文文案猜故障类型。
    error_code: String,
    /// 最近一次 tunnel + token 探测同时通过的 unix 秒。
    last_verified_at: u64,
    /// 最近一次失败原因(UI 如实展示,不糊成「连接中」)。
    err: String,
}

fn now_secs() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

fn link_connected(link: &Link) -> bool {
    let recently_verified = link.token.is_some()
        && link.last_verified_at > 0
        && now_secs().saturating_sub(link.last_verified_at) <= 180;
    #[cfg(feature = "collab-net")]
    {
        recently_verified && crate::collab::tunnel::client_state(link.port).connected
    }
    #[cfg(not(feature = "collab-net"))]
    {
        let _ = recently_verified;
        false
    }
}

fn links() -> &'static Mutex<HashMap<String, Link>> {
    static L: OnceLock<Mutex<HashMap<String, Link>>> = OnceLock::new();
    L.get_or_init(|| Mutex::new(HashMap::new()))
}

fn source_id(node_id: &str) -> String {
    format!("mesh-{}", &node_id[..node_id.len().min(16)])
}

/// 给一台新设备分一个本地端口。已在册的沿用原端口(重试不换口,免得旧隧道占着不放)。
/// 起点来自部署配置,并与手工远程源的端口段隔开。
fn port_for(node_id: &str) -> Result<u16, String> {
    let map = links().lock().unwrap();
    if let Some(l) = map.get(node_id) {
        if l.port != 0 {
            return Ok(l.port);
        }
    }
    let used: Vec<u16> = map.values().map(|l| l.port).collect();
    let mut p = crate::runtime::deploy::mesh_port_base_from_env()?;
    while used.contains(&p) {
        p = p.checked_add(1).ok_or("设备网本地端口已经用到 65535")?;
    }
    Ok(p)
}

// ────────────────────────────── 与云端目录通信 ──────────────────────────────

fn agent() -> ureq::Agent {
    ureq::AgentBuilder::new()
        .timeout_connect(CLOUD_TIMEOUT)
        .timeout_read(CLOUD_TIMEOUT)
        .build()
}

/// 把 ureq 错误翻成人话。云端明确给的业务错误原样透传(「设备已被移出设备网」这类
/// 必须让用户看见原文,糊成「网络错误」会让人对着正确的账号反复试)。
fn cloud_err(e: ureq::Error) -> String {
    match e {
        ureq::Error::Status(code, resp) => {
            let body = resp.into_string().unwrap_or_default();
            serde_json::from_str::<Value>(&body)
                .ok()
                .and_then(|v| v.get("error").and_then(|x| x.as_str()).map(String::from))
                .unwrap_or_else(|| format!("HTTP {code}"))
        }
        ureq::Error::Transport(t) => format!("连不上云端账号中心:{t}"),
    }
}

fn norm_url(u: &str) -> String {
    let t = u.trim().trim_end_matches('/');
    if t.starts_with("http://") || t.starts_with("https://") {
        t.to_string()
    } else {
        format!("https://{t}")
    }
}

fn loopback_http(url: &str) -> bool {
    let Some(rest) = url.strip_prefix("http://") else {
        return false;
    };
    let authority = rest.split('/').next().unwrap_or("");
    let host = authority.rsplit('@').next().unwrap_or(authority);
    host == "localhost"
        || host.starts_with("localhost:")
        || host == "127.0.0.1"
        || host.starts_with("127.0.0.1:")
        || host == "[::1]"
        || host.starts_with("[::1]:")
}

/// 登录凭据、OTP、assertion 与长期 meshKey 都会经过账号中心。公网 HTTP 必须显式确认，
/// 不能再因为用户把“高级地址”留空，就静默把整套身份发到明文 IP。
fn validate_authority_url(raw: &str, allow_insecure_http: bool) -> Result<String, String> {
    let url = norm_url(raw);
    if url == "https://" || url == "http://" {
        return Err("请填写账号中心地址".into());
    }
    if url.starts_with("https://") || loopback_http(&url) {
        return Ok(url);
    }
    if url.starts_with("http://") {
        if allow_insecure_http {
            return Ok(url);
        }
        return Err(format!(
            "账号中心 {url} 使用明文 HTTP，邮箱、验证码和设备密钥可能被窃取。请改用 HTTPS；若这是你明确信任的旧服务，请在高级设置勾选‘仍使用不安全 HTTP’后重试"
        ));
    }
    Err("账号中心地址只支持 https://（本机调试可用 http://localhost）".into())
}

fn authority_transport_state(url: &str) -> &'static str {
    if url.starts_with("https://") || loopback_http(url) {
        "secure"
    } else {
        "insecure_legacy"
    }
}

/// 心跳 + 取同账号设备清单。
fn announce(c: &Cfg) -> Result<Vec<Value>, String> {
    let resp = agent()
        .post(&format!("{}/api/mesh/announce", c.url))
        .set("Authorization", &format!("Bearer {}", c.key))
        .send_json(json!({ "name": my_name(), "os": my_os(), "ver": my_ver() }))
        .map_err(cloud_err)?;
    let v: Value = resp
        .into_json()
        .map_err(|e| format!("云端返回的不是 JSON:{e}"))?;
    if let Some(uid) = v.get("uid").and_then(|x| x.as_str()) {
        let _ = crate::collab::db::meta_set(K_UID, uid);
    }
    Ok(v.get("peers")
        .and_then(|x| x.as_array())
        .cloned()
        .unwrap_or_default())
}

/// 取一张新的身份断言(5 分钟有效),用来进对端主机的门。
fn fresh_assertion(c: &Cfg) -> Result<String, String> {
    let resp = agent()
        .post(&format!("{}/api/mesh/assert", c.url))
        .set("Authorization", &format!("Bearer {}", c.key))
        .send_json(json!({}))
        .map_err(cloud_err)?;
    let v: Value = resp
        .into_json()
        .map_err(|e| format!("云端返回的不是 JSON:{e}"))?;
    v.get("assertion")
        .and_then(|x| x.as_str())
        .map(String::from)
        .ok_or_else(|| "云端没返回身份断言".into())
}

/// 拿断言去**对端**(经隧道的本地口)换它的本机会话 token。
///
/// 这一步会失败的正常情形:对端还没把我这个账号加成它的成员。此时报错原文就是对端给的
/// 「本主机还没有邀请你」—— 如实展示给用户,他知道该去那台机器上放行。
fn login_peer(port: u16, assertion: &str) -> Result<String, String> {
    let resp = agent()
        .post(&format!(
            "http://127.0.0.1:{port}/api/collab/login_assertion"
        ))
        .send_json(json!({ "assertion": assertion, "deviceId": my_node_id(), "deviceName": my_name() }))
        .map_err(cloud_err)?;
    let v: Value = resp
        .into_json()
        .map_err(|e| format!("对端返回的不是 JSON:{e}"))?;
    v.get("token")
        .and_then(|x| x.as_str())
        .map(String::from)
        .ok_or_else(|| "对端没返回会话 token".into())
}

/// 同时验证 loopback 隧道与对端 session。`token.is_some()` 只能说明过去登录成功过，
/// 不能证明 tunnel 仍 connected、session 没被撤销；用轻量 `/api/collab/me` 才是事实。
fn probe_peer_session(port: u16, token: &str) -> Result<(), String> {
    agent()
        .get(&format!("http://127.0.0.1:{port}/api/collab/me"))
        .set("Authorization", &format!("Bearer {token}"))
        .call()
        .map(|_| ())
        .map_err(cloud_err)
}

// ────────────────────────────── 对账:清单 → 隧道 + 盘符 ──────────────────────────────

/// 确保一台设备的 tunnel、session 与挂载凭据都真实可用；历史 token 只是一条缓存，
/// 每轮对账都要用 tunnel registry + `/api/collab/me` 重新证明，不能拿缓存冒充在线。
async fn ensure_peer(c: &Cfg, node_id: &str, name: &str, uid: &str) {
    // 首次见到这台同账号设备 → 自动批准(带冷静期);已有契约 = 原样沿用用户调过的档。
    let first = !crate::collab::grants::any_granted().unwrap_or(false);
    let grant = match crate::collab::grants::auto_grant_self(node_id, uid, name, first) {
        Ok((g, _)) => g,
        Err(e) => {
            set_err(node_id, "grant_failed", format!("登记设备契约失败:{e}"));
            return;
        }
    };
    if grant.revoked || !grant.should_mount() {
        // 授权降为不可挂载时要立刻收回已经存在的盘和隧道，不能只阻止下一次新建。
        drop_peer(node_id).await;
        return;
    }
    let ro = grant.effective_fs() == crate::collab::grants::FS_RO;
    let drive_hint = grant.drive_hint.clone();
    let port = match port_for(node_id) {
        Ok(port) => port,
        Err(e) => {
            set_err(node_id, "bad_port_config", e);
            return;
        }
    };
    {
        let mut map = links().lock().unwrap();
        let link = map.entry(node_id.to_string()).or_insert_with(|| Link {
            name: name.to_string(),
            port,
            token: None,
            phase: "connecting".into(),
            error_code: String::new(),
            last_verified_at: 0,
            err: String::new(),
        });
        link.name = name.to_string();
        if link.port == 0 {
            link.port = port;
        }
    }

    // 快路径也必须实探。会话仍有效且 mount 已登记时，仅原位刷新 token，盘符完全不动。
    let cached = links()
        .lock()
        .unwrap()
        .get(node_id)
        .and_then(|l| l.token.clone());
    if let Some(token) = cached {
        #[cfg(feature = "collab-net")]
        let tunnel_ok = crate::collab::tunnel::client_state(port).connected;
        #[cfg(not(feature = "collab-net"))]
        let tunnel_ok = false;
        if tunnel_ok {
            let probe_token = token.clone();
            let probe = tokio::task::spawn_blocking(move || probe_peer_session(port, &probe_token))
                .await
                .unwrap_or_else(|e| Err(format!("探活任务失败:{e}")));
            if probe.is_ok() {
                let sid = source_id(node_id);
                if crate::fsmount::fs_mount_refresh_token(&sid, &token) {
                    let mounted = crate::fsmount::fs_mount_status()
                        .into_iter()
                        .find(|v| v.get("sourceId").and_then(|x| x.as_str()) == Some(sid.as_str()));
                    let mount_ok = mounted
                        .as_ref()
                        .and_then(|v| v.get("ok"))
                        .and_then(|v| v.as_bool())
                        .unwrap_or(false);
                    mark_verified(node_id, if mount_ok { "ready" } else { "mounting" });
                    return;
                }
                // session/tunnel 健康但挂载记录丢了：直接复用已经实探通过的 session。
                // 账号中心临时离线不应阻止一块仍获授权的远程盘恢复。
                match crate::fsmount::fs_mount(
                    sid,
                    name.to_string(),
                    node_id.to_string(),
                    port,
                    token.clone(),
                    Some(ro),
                    Some(drive_hint.clone()),
                )
                .await
                {
                    Ok(v) => {
                        let mount_ok = v.get("ok").and_then(|x| x.as_bool()).unwrap_or(false);
                        mark_verified(node_id, if mount_ok { "ready" } else { "mounting" });
                        if let Some(d) = v["drive"].as_str().filter(|s| !s.is_empty()) {
                            let _ = crate::collab::grants::remember_drive(node_id, d);
                        }
                    }
                    Err(e) => set_err(node_id, "mount_failed", format!("挂盘失败:{e}")),
                }
                return;
            } else if let Err(e) = probe {
                set_err(node_id, "session_probe_failed", e);
            }
        } else {
            let detail = {
                #[cfg(feature = "collab-net")]
                {
                    let s = crate::collab::tunnel::client_state(port);
                    if s.last_error.is_empty() {
                        format!("隧道状态:{}", s.state)
                    } else {
                        s.last_error
                    }
                }
                #[cfg(not(feature = "collab-net"))]
                {
                    "此构建没有 P2P 隧道(collab-net)".to_string()
                }
            };
            set_err(node_id, "tunnel_unhealthy", detail);
        }
        if let Some(l) = links().lock().unwrap().get_mut(node_id) {
            l.token = None;
        }
    }

    set_phase(node_id, "connecting");
    #[cfg(feature = "collab-net")]
    {
        let nid = node_id.to_string();
        let r =
            tokio::task::spawn_blocking(move || crate::collab::tunnel::connect_client(&nid, port))
                .await;
        match r {
            Ok(Ok(())) => {}
            Ok(Err(e)) => {
                set_err(
                    node_id,
                    "tunnel_connect_failed",
                    format!("隧道建立失败:{e}"),
                );
                return;
            }
            Err(e) => {
                set_err(node_id, "tunnel_task_failed", format!("隧道任务失败:{e}"));
                return;
            }
        }
    }
    #[cfg(not(feature = "collab-net"))]
    {
        set_err(
            node_id,
            "collab_net_missing",
            "此构建没有 P2P 隧道(collab-net),设备网只能看不能连".into(),
        );
        return;
    }

    set_phase(node_id, "authenticating");
    let url = c.url.clone();
    let key = c.key.clone();
    let got = tokio::task::spawn_blocking(move || {
        let a = fresh_assertion(&Cfg { url, key })?;
        login_peer(port, &a)
    })
    .await
    .unwrap_or_else(|e| Err(format!("登录任务失败:{e}")));
    let token = match got {
        Ok(t) => t,
        Err(e) => {
            // 对端开着桌面、正在弹窗问它的主人 —— 不是失败,是「等对方点允许」。
            // 对账循环看到这个码会缩短下一拍,对方一点允许这边几秒内就连上。
            match e.split_once(crate::collab::approvals::PENDING_PREFIX) {
                Some((_, msg)) => set_err(node_id, APPROVAL_PENDING, msg.to_string()),
                None => set_err(node_id, "peer_login_failed", e),
            }
            return;
        }
    };

    set_phase(node_id, "mounting");
    let sid = source_id(node_id);
    if crate::fsmount::fs_mount_refresh_token(&sid, &token) {
        if let Some(l) = links().lock().unwrap().get_mut(node_id) {
            l.token = Some(token);
        }
        mark_verified(node_id, "mounting");
        return;
    }
    match crate::fsmount::fs_mount(
        sid,
        name.to_string(),
        node_id.to_string(),
        port,
        token.clone(),
        Some(ro),
        Some(drive_hint),
    )
    .await
    {
        Ok(v) => {
            if let Some(l) = links().lock().unwrap().get_mut(node_id) {
                l.token = Some(token);
            }
            let mount_ok = v.get("ok").and_then(|x| x.as_bool()).unwrap_or(false);
            mark_verified(node_id, if mount_ok { "ready" } else { "mounting" });
            if let Some(d) = v["drive"].as_str().filter(|s| !s.is_empty()) {
                let _ = crate::collab::grants::remember_drive(node_id, d);
            }
            eprintln!(
                "[mesh] 「{name}」已接入(端口 {port},盘:{}{})",
                v["drive"],
                if ro { ",只读" } else { "" }
            );
        }
        Err(e) => set_err(node_id, "mount_failed", format!("挂盘失败:{e}")),
    }
}

fn set_phase(node_id: &str, phase: &str) {
    if let Some(l) = links().lock().unwrap().get_mut(node_id) {
        l.phase = phase.to_string();
    }
}

fn mark_verified(node_id: &str, phase: &str) {
    if let Some(l) = links().lock().unwrap().get_mut(node_id) {
        l.phase = phase.to_string();
        l.error_code.clear();
        l.err.clear();
        l.last_verified_at = now_secs();
    }
}

fn set_err(node_id: &str, code: &str, e: String) {
    eprintln!("[mesh] {node_id} 接入未成({code}):{e}");
    let mut map = links().lock().unwrap();
    let link = map.entry(node_id.to_string()).or_insert_with(|| Link {
        name: node_id.to_string(),
        port: 0,
        token: None,
        phase: "degraded".into(),
        error_code: String::new(),
        last_verified_at: 0,
        err: String::new(),
    });
    link.phase = "degraded".into();
    link.error_code = code.to_string();
    link.err = e;
}

/// 从设备网名册里消失的设备(被吊销/被踢):拆盘 + 断隧道。
/// **只在"名册里没了"时拆** —— 单纯离线不拆(见文件头第三条)。
async fn drop_peer(node_id: &str) {
    let l = links().lock().unwrap().remove(node_id);
    // 挂载注册表和链路表应当同生共死，但撤权路径必须以“收回能力”为准：即使某次
    // 异常只留下了挂载，也照样幂等卸掉，不能因链路记录缺失而提前返回。
    let _ = crate::fsmount::fs_unmount(source_id(node_id)).await;
    let Some(l) = l else { return };
    #[cfg(feature = "collab-net")]
    {
        let port = l.port;
        let _ = tokio::task::spawn_blocking(move || crate::collab::tunnel::disconnect_client(port))
            .await;
    }
    eprintln!("[mesh] 「{}」已移出设备网,盘符已收回", l.name);
}

/// 本机成员资格的**旧状态自愈**：历史版本可能已先保存 meshKey，却没能进自己这台机器的门。
///
/// 新登录现在会在云端 enroll 前完成本机准入，不再产生这种半成品；这里仍要照顾磁盘上已经
/// 存在的旧状态，否则升级后登录卡不会再出现，而设备之间仍会因为缺少本机成员资格互相挡回去。
///
/// 便宜：先纯本地读一次成员资格（命中即 no-op，这是绝大多数情况），真的缺才去取一张断言。
/// 用的是本机自己的设备密钥 + [`login_with_assertion_local`]，与用户在这台机器前亲手登录同权。
fn heal_local_membership(c: &Cfg) {
    let uid = meta(K_UID);
    if uid.is_empty() || crate::collab::authority::is_member(&uid) {
        return;
    }
    let node_id = my_node_id();
    if node_id.is_empty() {
        return;
    }
    let r = fresh_assertion(c)
        .and_then(|a| crate::collab::authority::login_with_assertion_local(&a, &node_id));
    match r {
        Ok((u, _)) => {
            eprintln!("[mesh] 本机成员资格已补上(角色 {})", u.role);
            member_warn().lock().unwrap().clear();
        }
        // 补不上是有正当理由的(这台机器的主人是别人 → 要邀请码)。如实记下来给 UI 展示,
        // 但只在原因变了的时候刷屏,别每 60 秒吼一遍同一句话。
        Err(e) => {
            let mut w = member_warn().lock().unwrap();
            if *w != e {
                eprintln!("[mesh] 本机还不认这个账号:{e}");
                *w = e;
            }
        }
    }
}

/// 最近一次「进不了本机的门」的原因。空 = 没问题。UI 拿它提示用户去要一张邀请码。
fn member_warn() -> &'static Mutex<String> {
    static W: OnceLock<Mutex<String>> = OnceLock::new();
    W.get_or_init(|| Mutex::new(String::new()))
}

/// enrollment 的“有密钥”和“能双向互联”是两回事。旧版本可能已经留下 meshKey，
/// 却没有正确 pin authority 或本机成员资格；这里每次从真实持久状态推导，不相信旧成功标志。
fn enrollment_state() -> (String, bool, bool, String) {
    let Some(c) = cfg() else {
        return ("logged_out".into(), false, false, "本机还没登录".into());
    };
    let secure = authority_transport_state(&c.url) == "secure";
    let pinned = crate::collab::authority::pinned()
        .is_some_and(|(url, _, _)| url.trim_end_matches('/') == c.url.trim_end_matches('/'));
    if !pinned {
        return (
            "authority_mismatch".into(),
            false,
            secure,
            "本机信任的账号中心与设备网地址不一致，入站身份验证已阻断".into(),
        );
    }
    let uid = meta(K_UID);
    if uid.is_empty() || !crate::collab::authority::is_member(&uid) {
        let detail = member_warn().lock().unwrap().clone();
        return (
            "pending_local_admission".into(),
            false,
            secure,
            if detail.is_empty() {
                "账号已登记到设备网，但尚未成为本机成员；后台会继续自愈".into()
            } else {
                detail
            },
        );
    }
    if !secure {
        return (
            "insecure_legacy".into(),
            true,
            false,
            "当前账号中心仍使用明文 HTTP；互联可用，但登录凭据和设备密钥存在被窃取风险".into(),
        );
    }
    ("ready".into(), true, true, String::new())
}

/// 一轮对账。返回 (清单条数, 错误) —— 错误只用于日志/状态,不中断循环。
/// 手机端入网时报的 os 是 `android` / `ios`(见 mobile/src/core/account.ts)。
fn is_mobile_os(os: &str) -> bool {
    let os = os.trim().to_ascii_lowercase();
    os == "android" || os == "ios" || os == "mobile"
}

async fn reconcile_once() -> Result<usize, String> {
    let Some(c) = cfg() else {
        return Err("本机还没入网".into());
    };
    // 先把「自己这台机器认不认我」修好 —— 它是别的设备能不能连进来的前提。
    {
        let c2 = Cfg {
            url: c.url.clone(),
            key: c.key.clone(),
        };
        let _ = tokio::task::spawn_blocking(move || heal_local_membership(&c2)).await;
    }
    let c2 = Cfg {
        url: c.url.clone(),
        key: c.key.clone(),
    };
    let peers = tokio::task::spawn_blocking(move || announce(&c2))
        .await
        .unwrap_or_else(|e| Err(format!("报到任务失败:{e}")))?;

    let uid = meta(K_UID);
    let port_config = crate::runtime::deploy::mesh_port_base_from_env();
    let mut seen: Vec<String> = Vec::new();
    for p in &peers {
        let node_id = p.get("node_id").and_then(|x| x.as_str()).unwrap_or("");
        if node_id.is_empty() {
            continue;
        }
        // 手机也入网(登录即在名册里出现),但手机是遥控器不是主机:不往它那儿起隧道、挂盘。
        let os = p.get("os").and_then(|x| x.as_str()).unwrap_or("");
        if is_mobile_os(os) {
            continue;
        }
        let name = p
            .get("name")
            .and_then(|x| x.as_str())
            .filter(|s| !s.is_empty())
            .unwrap_or("同账号设备");
        seen.push(node_id.to_string());
        if let Err(error) = &port_config {
            set_err(node_id, "bad_port_config", error.clone());
            continue;
        }
        ensure_peer(&c, node_id, name, &uid).await;
    }
    // 本机撤销的设备:名册上可能还在(云端没踢),但本机不认 —— 立刻收回它的盘和隧道。
    // 「在别的设备上点了移出」要**当场**生效,不能等到下次重启。
    let revoked_now: Vec<String> = links()
        .lock()
        .unwrap()
        .keys()
        .filter(|k| crate::collab::grants::is_revoked(k))
        .cloned()
        .collect();
    for r in revoked_now {
        eprintln!("[mesh] 「{r}」已被本机撤销,收回盘符");
        drop_peer(&r).await;
    }
    // 名册里没了的,收回。
    let gone: Vec<String> = links()
        .lock()
        .unwrap()
        .keys()
        .filter(|k| !seen.contains(k))
        .cloned()
        .collect();
    for g in gone {
        drop_peer(&g).await;
    }
    port_config?;
    Ok(peers.len())
}

// ────────────────────────────── 后台循环 ──────────────────────────────

fn rt() -> &'static tokio::runtime::Runtime {
    static RT: OnceLock<tokio::runtime::Runtime> = OnceLock::new();
    RT.get_or_init(|| {
        tokio::runtime::Builder::new_multi_thread()
            .worker_threads(2)
            .thread_name("mesh")
            .enable_all()
            .build()
            .expect("mesh runtime")
    })
}

static RUNNING: AtomicBool = AtomicBool::new(false);

/// 起后台对账循环。幂等:已在跑 = no-op(重复调 mesh_join 不会起出两个循环)。
fn spawn_loop() {
    if RUNNING.swap(true, Ordering::SeqCst) {
        return;
    }
    rt().spawn(async {
        tokio::time::sleep(FIRST_TICK).await;
        loop {
            if cfg().is_none() {
                // 已退网:收干净所有链路后停循环。
                let all: Vec<String> = links().lock().unwrap().keys().cloned().collect();
                for n in all {
                    drop_peer(&n).await;
                }
                RUNNING.store(false, Ordering::SeqCst);
                return;
            }
            match reconcile_once().await {
                Ok(n) => eprintln!("[mesh] 对账完成:名册 {n} 台"),
                Err(e) => eprintln!("[mesh] 对账失败(下一拍重试):{e}"),
            }
            // 有设备在等对方电脑上点「允许」:快拍重试,别让人点完还干等一分钟。
            let waiting = links()
                .lock()
                .unwrap()
                .values()
                .any(|l| l.error_code == APPROVAL_PENDING);
            tokio::time::sleep(if waiting { APPROVAL_TICK } else { ANNOUNCE_TICK }).await;
        }
    });
}

/// 开机时如果已入网就自动接上。桌面启动流程里调一次即可 —— 用户填过一次账号之后,
/// 此后每次开机都是「打开就已经连好」。
pub fn spawn_if_enrolled() {
    if cfg().is_some() {
        eprintln!("[mesh] 已入网,后台自动接入同账号设备");
        spawn_loop();
    }
}

// ────────────────────────────── 命令 ──────────────────────────────

/// 发一枚登录验证码到邮箱。整套登录流程的第一步,也是用户唯一要动手的两步之一。
///
/// `url` 留空 = 官方云端账号中心。这个参数只为自建账号中心的人保留,UI 收在「高级」里。
#[cfg_attr(feature = "desktop", tauri::command)]
#[allow(non_snake_case)]
pub async fn account_send_code(
    email: String,
    url: Option<String>,
    allowInsecureHttp: Option<bool>,
) -> Result<Value, String> {
    let url = validate_authority_url(&authority_of(url)?, allowInsecureHttp.unwrap_or(false))?;
    let out = tokio::task::spawn_blocking(move || -> Result<Value, String> {
        agent()
            .post(&format!("{url}/api/account/send_code"))
            .send_json(json!({ "email": email.trim() }))
            .map_err(cloud_err)?;
        Ok(json!({ "sent": true }))
    })
    .await
    .map_err(|e| format!("发码任务失败:{e}"))??;
    Ok(out)
}

/// **一步登录**:邮箱 + 验证码 → 从此这台机器就在你的设备网里。
///
/// 用户只做两件事(填邮箱、填码),下面这四件事全在这一个命令里做完 ——
/// 此前它们分散在「注册页 / 登录页 / 设为主机 / 入网表单」四个地方,那正是「怎么还要登两个账号」
/// 的来源:
///   ① 拿验证码换身份断言(账号不存在就当场建号 —— 注册页因此可以整个消失);
///   ② 把这个账号中心**钉在本机**(少了它,别的设备连过来会被自己挡回去);
///   ③ 拿断言进**本机**的门,确保当前账号确实获准使用这台主机;
///   ④ 前三步都通过后才入设备网,换一把长期设备密钥并与 UID/URL 原子落库。
///
/// `inviteCode` 只在第 ③ 步真的被本机挡住时才用得上(这台机器已经有**别人**当主人了)。
/// 裸码和 `PLRS1-…` 分享码都收 —— 归一在 `authority::normalize_invite`。
///
/// 云端 enroll 或最终落库失败会直接保留在登录界面并允许重试；不会再保存一份缺 UID、
/// authority pin 或本机成员资格的“已入网”半成品。已经安全建立的本机 pin/成员关系可幂等复用。
#[cfg_attr(feature = "desktop", tauri::command)]
#[allow(non_snake_case)]
pub async fn account_login_code(
    email: String,
    code: String,
    url: Option<String>,
    inviteCode: Option<String>,
    allowInsecureHttp: Option<bool>,
) -> Result<Value, String> {
    let url = validate_authority_url(&authority_of(url)?, allowInsecureHttp.unwrap_or(false))?;
    // NodeId 由本机密钥推导,不需要隧道在跑 —— 老版本那句「请先设为主机」其实是误导:
    // 真正需要主机在跑的是「别人连得进来」,不是「我拿得到身份」。所以这里不再拦人,
    // 拿不到才报错(那是密钥文件写不进去,是真问题)。
    let node_id = my_node_id();
    if node_id.is_empty() {
        return Err("本机 P2P 身份生成失败(数据目录写不进去?)—— 换个数据目录再试".into());
    }
    let invite = inviteCode.unwrap_or_default();
    let out = tokio::task::spawn_blocking({
        let url = url.clone();
        let node_id = node_id.clone();
        move || -> Result<Value, String> {
            // ① 验证码 → 身份断言(账号不存在则当场建号,由账号中心决定)。
            let resp = agent()
                .post(&format!("{url}/api/account/login_code"))
                .send_json(json!({ "email": email.trim(), "code": code.trim() }))
                .map_err(cloud_err)?;
            let v: Value = resp
                .into_json()
                .map_err(|e| format!("账号中心返回的不是 JSON:{e}"))?;
            let assertion = v
                .get("assertion")
                .and_then(|x| x.as_str())
                .ok_or("账号中心没返回身份断言 —— 确认这个地址开了 POLARIS_ACCOUNT_AUTHORITY=1")?
                .to_string();
            let email_back = v
                .get("user")
                .and_then(|u| u.get("email"))
                .and_then(|x| x.as_str())
                .unwrap_or("")
                .to_string();
            let mut out = enroll_with_assertion(&url, &node_id, &assertion, &invite, true)?;
            out["email"] = json!(email_back);
            Ok(out)
        }
    })
    .await
    .map_err(|e| format!("登录任务失败:{e}"))??;

    finish_enroll(&url, &node_id, &out)
}

/// 已有一张断言时的入网 + 进本机门。`account_login_code` 与 `mesh_join` 共用这一段,
/// 免得两条路各写一份、慢慢漂成两个语义。**阻塞**,调用方须放 spawn_blocking。
///
/// `console`=用户就坐在这台机器前亲手登的(桌面 App)。它决定第 ④ 步走哪一档准入:
/// 控制台可以认领这台机器上原有的那个账号(见 `Admission::LocalConsole`),远程递进来的
/// 断言不行。`invite` 是最后的兜底:这台机器已经有**别人**当主人时才用得上。
fn enroll_with_assertion(
    url: &str,
    node_id: &str,
    assertion: &str,
    invite: &str,
    console: bool,
) -> Result<Value, String> {
    // ② 先钉账号中心。若本机已经信任另一套 authority，必须在取得长期 meshKey 之前
    // fail closed；否则会落出“云端已入网、别的设备永远进不来”的半成品。
    crate::collab::authority::pin_explicit(url)
        .map_err(|e| format!("账号中心信任未建立，尚未入网：{e}"))?;

    // ③ 再让当前账号进本机的门。邀请码兜底也必须在 enroll 前完成；本地准入失败时
    // 用户仍停留在登录界面，可以补设备码重试，而不是拿到 meshKey 后被假成功页藏住。
    let first = if console {
        crate::collab::authority::login_with_assertion_local(assertion, node_id)
    } else {
        crate::collab::authority::login_with_assertion(assertion, node_id)
    };
    let (user, token) = match first {
        Ok(v) => v,
        Err(e) if crate::collab::authority::normalize_invite(invite).is_empty() => {
            return Err(format!("本机成员准入未完成，尚未入网：{e}"));
        }
        Err(_) => {
            crate::collab::authority::join_with_ticket(assertion, invite, &my_name(), node_id)
                .map_err(|e| format!("本机成员准入未完成，尚未入网：{e}"))?
        }
    };

    // ④ 本地两道前置闸均通过后，才去云端换长期设备密钥。
    let resp = agent()
        .post(&format!("{url}/api/mesh/enroll"))
        .send_json(json!({
            "assertion": assertion,
            "nodeId": node_id,
            "name": my_name(),
            "os": my_os(),
            "ver": my_ver(),
        }))
        .map_err(cloud_err)?;
    let v: Value = resp
        .into_json()
        .map_err(|e| format!("账号中心返回的不是 JSON:{e}"))?;
    let key = v
        .get("meshKey")
        .and_then(|x| x.as_str())
        .ok_or("账号中心没返回设备密钥")?
        .to_string();
    let uid = v
        .get("uid")
        .and_then(|x| x.as_str())
        .unwrap_or("")
        .to_string();

    Ok(json!({
        "key": key,
        "uid": uid,
        "pinWarn": "",
        "memberRole": user.role,
        "token": token,
        "memberWarn": "",
    }))
}

/// 入网成功后的落库 + 起循环。同步小操作,单独抽出来是为了让两条登录路共用同一份收尾。
fn finish_enroll(url: &str, node_id: &str, out: &Value) -> Result<Value, String> {
    let key = out["key"]
        .as_str()
        .filter(|v| !v.is_empty())
        .ok_or("入网结果缺少设备密钥，未保存登录状态")?;
    let uid = out["uid"]
        .as_str()
        .filter(|v| !v.is_empty())
        .ok_or("入网结果缺少账号 UID，未保存登录状态")?;
    crate::collab::db::meta_set_many(&[(K_URL, url), (K_KEY, key), (K_UID, uid)])?;
    spawn_loop();
    Ok(json!({
        "enrolled": true,
        "url": url,
        "uid": out["uid"],
        "email": out.get("email").cloned().unwrap_or(json!("")),
        "nodeId": node_id,
        "token": out["token"],
        // 两条「半成品」警告如实上报,UI 据此告诉用户「还差一步」而不是假装全好了:
        //  · pinWarn   :本机之前信任着**另一个**账号中心 → 别的设备连不进来;
        //  · memberWarn:这个账号还没成为本机成员(比如本机已有同名本地账号)→ 同上。
        "pinWarn": out["pinWarn"],
        "memberWarn": out["memberWarn"],
        "memberRole": out["memberRole"],
    }))
}

/// 入网地址:调用方填了就用它,没填看环境变量,最后落到官方云机。
fn authority_of(url: Option<String>) -> Result<String, String> {
    match url.map(|s| s.trim().to_string()).filter(|s| !s.is_empty()) {
        Some(explicit) => Ok(explicit),
        None => default_authority(),
    }
}

/// 拿一张**已有的**断言入网(手机壳/脚本等已经自己登过的场景)。
/// 桌面 UI 走的是 [`account_login_code`],不经过这里。
#[cfg_attr(feature = "desktop", tauri::command)]
#[allow(non_snake_case)]
pub async fn mesh_join(
    assertion: String,
    url: Option<String>,
    inviteCode: Option<String>,
    allowInsecureHttp: Option<bool>,
) -> Result<Value, String> {
    let node_id = my_node_id();
    if node_id.is_empty() {
        return Err("本机 P2P 身份生成失败(数据目录写不进去?)—— 换个数据目录再试".into());
    }
    let url = validate_authority_url(&authority_of(url)?, allowInsecureHttp.unwrap_or(false))?;
    let invite = inviteCode.unwrap_or_default();
    let out = tokio::task::spawn_blocking({
        let url = url.clone();
        let node_id = node_id.clone();
        move || enroll_with_assertion(&url, &node_id, &assertion, &invite, false)
    })
    .await
    .map_err(|e| format!("入网任务失败:{e}"))??;
    finish_enroll(&url, &node_id, &out)
}

/// **设备台账**:一次给全 —— 云端目录(有哪些设备)+ 本机契约(各自什么档)+ 实时链路
/// (连上没、挂成哪个盘)。前端一个请求画完整页,不必自己 join 三份数据。
///
/// 云端拉不到(断网/云机挂了)不算失败:退回只用本机契约与实时链路画,并把原因带上 ——
/// 断网时看见「3 台设备,云端暂时联系不上」远好过看见一片空白。
#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn mesh_devices() -> Result<Value, String> {
    let me = my_node_id();
    let (cloud, cloud_msg) = match cfg() {
        Some(c) => {
            let r = tokio::task::spawn_blocking(move || -> Result<Value, String> {
                let resp = agent()
                    .get(&format!("{}/api/mesh/devices", c.url))
                    .set("Authorization", &format!("Bearer {}", c.key))
                    .call()
                    .map_err(cloud_err)?;
                resp.into_json::<Value>()
                    .map_err(|e| format!("云端返回的不是 JSON:{e}"))
            })
            .await
            .unwrap_or_else(|e| Err(format!("取台账任务失败:{e}")));
            match r {
                Ok(v) => (v, String::new()),
                Err(e) => (json!({}), e),
            }
        }
        None => (json!({}), "本机还没登录".to_string()),
    };

    // 本机契约:node_id → 档位。
    let grants: HashMap<String, crate::collab::grants::Grant> = crate::collab::grants::list()
        .unwrap_or_default()
        .into_iter()
        .map(|g| (g.node_id.clone(), g))
        .collect();
    // 实时链路 + 盘。
    let mounts: HashMap<String, Value> = crate::fsmount::fs_mount_status()
        .into_iter()
        .filter_map(|v| {
            v.get("sourceId")
                .and_then(|x| x.as_str())
                .map(|s| (s.to_string(), v.clone()))
        })
        .collect();
    let links_snapshot: HashMap<String, (bool, String, String, String, u64)> = links()
        .lock()
        .unwrap()
        .iter()
        .map(|(k, l)| {
            let connected = link_connected(l);
            (
                k.clone(),
                (
                    connected,
                    l.err.clone(),
                    l.phase.clone(),
                    l.error_code.clone(),
                    l.last_verified_at,
                ),
            )
        })
        .collect();

    // 云端台账为骨架;云端拉不到就拿本机契约当骨架(断网也要能看见自己批过哪些设备)。
    let skeleton: Vec<Value> = match cloud.get("devices").and_then(|x| x.as_array()) {
        Some(list) => list.clone(),
        None => grants
            .values()
            .map(|g| {
                json!({
                    "nodeId": g.node_id, "name": g.name, "os": "", "ver": "",
                    "lastSeen": 0, "online": false, "firstSeen": g.granted_at,
                    "revoked": g.revoked, "self": g.node_id == me,
                })
            })
            .collect(),
    };

    let devices: Vec<Value> = skeleton
        .into_iter()
        .map(|mut d| {
            let nid = d
                .get("nodeId")
                .and_then(|x| x.as_str())
                .unwrap_or("")
                .to_string();
            let g = grants.get(&nid);
            let m = mounts.get(&source_id(&nid));
            let (connected, err, phase, error_code, last_verified_at) = links_snapshot
                .get(&nid)
                .cloned()
                .unwrap_or((false, String::new(), "stopped".into(), String::new(), 0));
            d["isSelf"] = json!(d.get("self").and_then(|x| x.as_bool()).unwrap_or(nid == me));
            d["connected"] = json!(connected);
            d["phase"] = json!(phase);
            d["errorCode"] = json!(error_code);
            d["lastVerifiedAt"] = json!(last_verified_at);
            d["error"] = json!(err);
            d["drive"] = m.and_then(|x| x.get("drive")).cloned().unwrap_or(json!(""));
            d["mounted"] = m.and_then(|x| x.get("ok")).cloned().unwrap_or(json!(false));
            d["writable"] = m
                .and_then(|x| x.get("writable"))
                .cloned()
                .unwrap_or(json!(false));
            // 档位:没有契约的设备(还没连过)给个「未批准」而不是编一个默认值。
            d["fsAccess"] = json!(g.map(|x| x.fs_access.clone()).unwrap_or_default());
            d["effectiveFs"] = json!(g.map(|x| x.effective_fs().to_string()).unwrap_or_default());
            d["execAccess"] = json!(g.map(|x| x.exec_access.clone()).unwrap_or_default());
            d["autoMount"] = json!(g.map(|x| x.auto_mount).unwrap_or(false));
            d["inCooldown"] = json!(g.map(|x| x.in_cooldown()).unwrap_or(false));
            d["cooldownUntil"] = json!(g.map(|x| x.cooldown_until).unwrap_or(0));
            d["granted"] = json!(g.is_some());
            d["localRevoked"] = json!(g.map(|x| x.revoked).unwrap_or(false));
            d
        })
        .collect();

    let uid = visible_uid();
    let (enrollment_state, ready, secure, enrollment_warn) = enrollment_state();
    Ok(json!({
        "enrolled": cfg().is_some(),
        "ready": ready,
        "secure": secure,
        "enrollmentState": enrollment_state,
        "enrollmentWarn": enrollment_warn,
        "url": meta(K_URL),
        "uid": uid,
        "nodeId": me,
        "name": my_name(),
        "cloudError": cloud_msg,
        // 「这台机器认不认我」。false 时别的设备一律连不进来(它们进的就是这道门),
        // UI 据此把话说明白 + 给出邀请码那条出路,而不是让用户对着一片"看得见连不上"猜。
        "localMember": crate::collab::authority::is_member(&uid),
        "localMemberWarn": member_warn().lock().unwrap().clone(),
        "devices": devices,
    }))
}

/// 改一台设备在**本机**的档位(盘 none/ro/rw、执行 none/ask/allow、自动挂载)。
///
/// 立刻落库(重启仍在),并当场生效:关掉自动挂载/降成 none 会把已挂的盘收回来,
/// 改回来则下一拍对账自动挂上 —— 不必让用户重启应用才看见效果。
#[cfg_attr(feature = "desktop", tauri::command)]
#[allow(non_snake_case)]
pub async fn peer_grant_set(
    nodeId: String,
    fsAccess: Option<String>,
    execAccess: Option<String>,
    autoMount: Option<bool>,
) -> Result<Value, String> {
    let g = crate::collab::grants::update(
        &nodeId,
        None,
        fsAccess.as_deref(),
        execAccess.as_deref(),
        autoMount,
        "本机",
    )?;
    if !g.should_mount() {
        drop_peer(&nodeId).await;
    } else {
        // 档位变了(比如 ro→rw)要重挂才生效:writable 是挂载那一刻钉进系统的。
        drop_peer(&nodeId).await;
        let _ = mesh_sync().await;
    }
    Ok(json!({ "ok": true, "effectiveFs": g.effective_fs(), "autoMount": g.auto_mount }))
}

/// 「信任这台设备」:冷静期清零 **+ 升到全权**(顺带把误撤销的恢复回来)。
///
/// 升档这一半是设备码那条路带来的:靠码进来的设备没有冷静期,它的限制就是
/// `fs=ro / exec=none` 这两个档位本身。只清冷静期的话,用户点完按钮什么都不会变。
#[cfg_attr(feature = "desktop", tauri::command)]
#[allow(non_snake_case)]
pub async fn peer_trust(nodeId: String) -> Result<Value, String> {
    let g = crate::collab::grants::trust_fully(&nodeId, "本机")?;
    // 冷静期里那块盘是钉死只读挂上的,清零后必须重挂才真的可写。
    drop_peer(&nodeId).await;
    let _ = mesh_sync().await;
    Ok(json!({ "ok": true, "effectiveFs": g.effective_fs() }))
}

/// 等着主人在弹窗上点「允许 / 拒绝」的新设备(见 collab::approvals)。桌面前端轮询它弹窗。
#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn device_approvals_pending() -> Result<Value, String> {
    Ok(json!({ "pending": crate::collab::approvals::list() }))
}

/// 主人在弹窗上做了决定。允许 = 全权接入;拒绝 = 记为撤销(台账里可再恢复)。
#[cfg_attr(feature = "desktop", tauri::command)]
#[allow(non_snake_case)]
pub async fn device_approval_decide(nodeId: String, allow: bool) -> Result<Value, String> {
    let nid = nodeId.clone();
    tokio::task::spawn_blocking(move || crate::collab::approvals::decide(&nid, allow, "本机"))
        .await
        .map_err(|e| format!("确认任务失败:{e}"))??;
    if allow {
        // 若对方也是本账号设备网里的一台电脑,顺手对一次账,本机这边也立刻挂上它。
        let _ = mesh_sync().await;
    } else {
        drop_peer(&nodeId).await;
    }
    Ok(json!({ "ok": true }))
}

/// 撤销一台设备在**本机**的准入,并当场收回它的盘与隧道。
///
/// 与云端的 [`mesh_kick`] 是两道独立的闸,丢了电脑应该都点:
/// 云端那道让它拿不到新断言,本机这道让它连断言都递不进来。
#[cfg_attr(feature = "desktop", tauri::command)]
#[allow(non_snake_case)]
pub async fn peer_revoke(nodeId: String) -> Result<Value, String> {
    crate::collab::grants::revoke(&nodeId, "本机")?;
    drop_peer(&nodeId).await;
    Ok(json!({ "ok": true }))
}

/// 给设备改个人话名字(改的是云端台账,所有设备上都跟着变)。
#[cfg_attr(feature = "desktop", tauri::command)]
#[allow(non_snake_case)]
pub async fn mesh_rename(nodeId: String, name: String) -> Result<Value, String> {
    let Some(c) = cfg() else {
        return Err("本机还没登录".into());
    };
    tokio::task::spawn_blocking(move || -> Result<(), String> {
        agent()
            .post(&format!("{}/api/mesh/rename", c.url))
            .set("Authorization", &format!("Bearer {}", c.key))
            .send_json(json!({ "nodeId": nodeId, "name": name }))
            .map_err(cloud_err)?;
        Ok(())
    })
    .await
    .map_err(|e| format!("改名任务失败:{e}"))??;
    Ok(json!({ "ok": true }))
}

/// 退网:清掉本机的设备密钥与账号 UID,拆掉所有自动挂上的盘。
/// 云端名册上这台设备仍在(只是不再报到,很快显示离线)—— 要彻底踢掉用 [`mesh_kick`]。
#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn mesh_leave() -> Result<Value, String> {
    // 即使极少见的 SQLite 写入失败，也先把已挂盘和隧道收干净；错误最后如实上抛。
    let clear = crate::collab::db::meta_set_many(&[(K_KEY, ""), (K_UID, "")]);
    member_warn().lock().unwrap().clear();
    let all: Vec<String> = links().lock().unwrap().keys().cloned().collect();
    for n in all {
        drop_peer(&n).await;
    }
    clear?;
    Ok(json!({ "enrolled": false }))
}

/// 把自己账号名下的某台设备移出设备网(丢了电脑的应急操作)。
#[cfg_attr(feature = "desktop", tauri::command)]
#[allow(non_snake_case)]
pub async fn mesh_kick(nodeId: String) -> Result<Value, String> {
    let Some(c) = cfg() else {
        return Err("本机还没入网".into());
    };
    let nid = nodeId.clone();
    tokio::task::spawn_blocking(move || -> Result<(), String> {
        agent()
            .post(&format!("{}/api/mesh/revoke", c.url))
            .set("Authorization", &format!("Bearer {}", c.key))
            .send_json(json!({ "nodeId": nid }))
            .map_err(cloud_err)?;
        Ok(())
    })
    .await
    .map_err(|e| format!("吊销任务失败:{e}"))??;
    drop_peer(&nodeId).await;
    Ok(json!({ "ok": true }))
}

/// 丢失设备的一次性安全操作：云端撤 meshKey + 本机撤准入，两条腿无论谁先失败都继续。
/// 返回 partial 供 UI 明确提示并允许重试；两边接口都幂等，重复点击不会恢复任何权限。
#[cfg_attr(feature = "desktop", tauri::command)]
#[allow(non_snake_case)]
pub async fn mesh_device_remove(nodeId: String) -> Result<Value, String> {
    let node_id = nodeId.trim().to_string();
    if node_id.is_empty() {
        return Err("缺 NodeId".into());
    }
    if node_id == my_node_id() {
        return Err("不能从当前设备上移出当前设备；请使用退出登录".into());
    }

    let cloud = mesh_kick(node_id.clone()).await;
    let local = crate::collab::grants::revoke(&node_id, "本机");
    // 即便本地 SQLite 极少见地报错，也先拆掉当前内存链路，缩小权限窗口。
    drop_peer(&node_id).await;

    let cloud_ok = cloud.is_ok();
    let local_ok = local.is_ok();
    Ok(json!({
        "ok": cloud_ok && local_ok,
        "partial": cloud_ok != local_ok,
        "cloudRevoked": cloud_ok,
        "localRevoked": local_ok,
        "retryable": !(cloud_ok && local_ok),
        "cloudError": cloud.err().unwrap_or_default(),
        "localError": local.err().unwrap_or_default(),
    }))
}

/// 立刻对一次账(UI 点「刷新」用,不必等下一拍心跳)。
#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn mesh_sync() -> Result<Value, String> {
    let n = reconcile_once().await?;
    Ok(json!({ "peers": n }))
}

// ────────────────────────── 设备码:一码互联 ──────────────────────────
//
// 「主机」这个概念到此为止。每台机器都有一串自己的码,都能被连、也都能去连别人 ——
// 界面上不再有「设为主机」「owner 令牌」「邀请码」「入伙」这些只有我们自己懂的词。
//
// 码的形态:`PLR1-<访问码>-<NodeId>`。
// 为什么 NodeId 得在码里而不是像 UU远程 那样只给一串短数字:UU 有一台云端目录服务器
// 替它把「ID → 现在在哪」查出来,我们的云端账号中心只认**同一个账号**的设备,
// 别人的账号在上面查不到你。要做成 12 位短码,得在云机上再加一张公开的
// 「码 → NodeId」目录表并重新部署它 —— 那是另一步,得你点头。现在这串码的好处是
// **不依赖云端**:两台机器都断了公网、只在一个局域网里,照样粘码就连上。

/// 本机设备码。用户复制的就是这一串。
#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn device_code() -> Result<Value, String> {
    let node_id = my_node_id();
    let code = tokio::task::spawn_blocking(crate::collab::identity::access_code)
        .await
        .map_err(|e| format!("取设备码失败:{e}"))??;
    Ok(json!({
        "code": code,
        "nodeId": node_id,
        "name": my_name(),
        // NodeId 还没就绪(隧道没起来)时给半成品:UI 照实说「稍候」,别显示一串连不上的码。
        "share": if node_id.is_empty() { String::new() } else { format!("PLR1-{code}-{node_id}") },
        "ready": !node_id.is_empty(),
    }))
}

/// 换一串码:旧码当场失效,靠旧码连进来的设备会话一并作废。
#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn device_code_rotate() -> Result<Value, String> {
    let code = tokio::task::spawn_blocking(|| crate::collab::identity::rotate_access_code("本机"))
        .await
        .map_err(|e| format!("换码任务失败:{e}"))??;
    let node_id = my_node_id();
    Ok(json!({
        "code": code,
        "share": if node_id.is_empty() { String::new() } else { format!("PLR1-{code}-{node_id}") },
    }))
}

/// 解析一串设备码 → (访问码, NodeId)。只认 `PLR1-<code>-<nodeId>`。
fn parse_device_code(s: &str) -> Result<(String, String), String> {
    let t = s.trim();
    if t.to_ascii_uppercase().starts_with("PLRK1-") {
        return Err("legacy_code_unsupported:这是旧版 PLRK1 设备码，缺少一次性挑战和主机密钥证明，不能安全降级使用；请让对方升级 Polaris 后重新复制 PLR1 设备码".into());
    }
    let body = t
        .strip_prefix("PLR1-")
        .or_else(|| t.strip_prefix("plr1-"))
        .ok_or("这不是设备码 —— 它长这样:PLR1-XXXXXXXX-<一串字母数字>")?;
    let (code, node) = body
        .split_once('-')
        .ok_or("设备码不完整,少了后半段 —— 让对方整串重新复制一次")?;
    if code.trim().is_empty() || node.trim().is_empty() {
        return Err("设备码不完整 —— 让对方整串重新复制一次".into());
    }
    Ok((code.trim().to_ascii_uppercase(), node.trim().to_string()))
}

/// **连对方**:粘一串码就完事 —— 起隧道 → 敲门 → 挂盘。
///
/// 与设备网那条路(同账号自动连)并行不悖:这条用于**别人的**机器,或者
/// 自己的机器但云端暂时联系不上。两条路最后落到同一个地方:一行设备契约 + 一块盘。
#[cfg_attr(feature = "desktop", tauri::command)]
pub async fn connect_by_code(code: String) -> Result<Value, String> {
    let (access, node_id) = parse_device_code(&code)?;
    if node_id == my_node_id() {
        return Err("这是你自己这台机器的码 —— 要连的是**对方**那串".into());
    }
    let port = port_for(&node_id)?;
    links().lock().unwrap().insert(
        node_id.clone(),
        Link {
            name: "对方设备".into(),
            port,
            token: None,
            phase: "connecting".into(),
            error_code: String::new(),
            last_verified_at: 0,
            err: String::new(),
        },
    );

    // ① 隧道(幂等)。
    #[cfg(feature = "collab-net")]
    {
        let nid = node_id.clone();
        let r =
            tokio::task::spawn_blocking(move || crate::collab::tunnel::connect_client(&nid, port))
                .await;
        if let Ok(Err(e)) = r {
            drop_peer(&node_id).await;
            return Err(format!("连不上对方(隧道建立失败):{e}"));
        }
    }
    #[cfg(not(feature = "collab-net"))]
    {
        drop_peer(&node_id).await;
        return Err("此构建没有 P2P 隧道(collab-net),连不了".into());
    }

    // ② 敲门分两步：先取一次性挑战，再用本机 host.key 证明 `me` 真是自己的 NodeId。
    // 只有设备码而没有对应私钥的人，不能冒充台账里已经升过 rw/exec 的老设备。
    let me = my_node_id();
    let my_name_s = my_name();
    let got = tokio::task::spawn_blocking(move || -> Result<Value, String> {
        let challenge_resp = agent()
            .post(&format!(
                "http://127.0.0.1:{port}/api/collab/connect/challenge"
            ))
            .send_json(json!({ "nodeId": me.clone() }))
            .map_err(|e| format!("取对方连接挑战失败(对方可能需要升级):{}", cloud_err(e)))?;
        let challenge_body: Value = challenge_resp
            .into_json()
            .map_err(|e| format!("对方连接挑战不是 JSON:{e}"))?;
        let challenge = challenge_body["challenge"]
            .as_str()
            .filter(|s| !s.is_empty())
            .ok_or("对方没返回连接挑战 —— 请先升级对方的 Polaris")?;
        let signature = crate::collab::identity::sign_connect_proof(&me, &access, challenge)?;

        let resp = agent()
            .post(&format!("http://127.0.0.1:{port}/api/collab/connect"))
            .send_json(json!({
                "code": access,
                "nodeId": me,
                "challenge": challenge,
                "signature": signature,
                "name": my_name_s,
                "os": my_os(),
                "ver": my_ver(),
            }))
            .map_err(cloud_err)?;
        resp.into_json::<Value>()
            .map_err(|e| format!("对方返回的不是 JSON:{e}"))
    })
    .await
    .unwrap_or_else(|e| Err(format!("敲门任务失败:{e}")));
    let v = match got {
        Ok(v) => v,
        Err(e) => {
            drop_peer(&node_id).await;
            return Err(e);
        }
    };
    let token = v["token"].as_str().unwrap_or_default().to_string();
    if token.is_empty() {
        drop_peer(&node_id).await;
        return Err("对方没给会话令牌 —— 它可能是个还没升级的老版本".into());
    }

    // ③ 挂盘。对方给的是只读就挂只读 —— 挂成读写再让用户撞一鼻子灰是最糟的选择。
    let ro = v["fsAccess"].as_str().unwrap_or("ro") != crate::collab::grants::FS_RW;
    let name = v["peerName"]
        .as_str()
        .filter(|s| !s.is_empty())
        .unwrap_or("对方设备")
        .to_string();
    let mounted = crate::fsmount::fs_mount(
        source_id(&node_id),
        name.clone(),
        node_id.clone(),
        port,
        token.clone(),
        Some(ro),
        None,
    )
    .await;
    {
        let mount_ok = mounted
            .as_ref()
            .ok()
            .and_then(|v| v.get("ok"))
            .and_then(Value::as_bool)
            .unwrap_or(false);
        let mut map = links().lock().unwrap();
        if let Some(l) = map.get_mut(&node_id) {
            l.name = name.clone();
            l.token = Some(token);
            l.phase = if mount_ok {
                "ready"
            } else if mounted.is_ok() {
                "mounting"
            } else {
                "degraded"
            }
            .into();
            l.error_code = if mounted.is_ok() {
                String::new()
            } else {
                "mount_failed".into()
            };
            l.last_verified_at = now_secs();
            l.err = mounted.as_ref().err().cloned().unwrap_or_default();
        }
    }
    Ok(json!({
        "ok": true,
        "nodeId": node_id,
        "name": name,
        "readOnly": ro,
        "note": v["note"],
        "drive": mounted.as_ref().ok().and_then(|x| x["drive"].as_str()).unwrap_or(""),
        "mountError": mounted.err().unwrap_or_default(),
    }))
}

/// 设备网现状:入网了吗、名册上有谁、各自连上了没、挂成了哪块盘。
#[cfg_attr(feature = "desktop", tauri::command)]
pub fn mesh_status() -> Value {
    let enrolled = cfg().is_some();
    let (enrollment_state, ready, secure, enrollment_warn) = enrollment_state();
    // fsmount 的实况(盘符/读写档/在线)按 sourceId 对进来,前端一处就能全画出来。
    let mounts: HashMap<String, Value> = crate::fsmount::fs_mount_status()
        .into_iter()
        .filter_map(|v| {
            v.get("sourceId")
                .and_then(|x| x.as_str())
                .map(|s| (s.to_string(), v.clone()))
        })
        .collect();
    let peers: Vec<Value> = links()
        .lock()
        .unwrap()
        .iter()
        .map(|(node_id, l)| {
            let m = mounts.get(&source_id(node_id));
            json!({
                "nodeId": node_id,
                "name": l.name,
                "port": l.port,
                "connected": link_connected(l),
                "phase": l.phase,
                "errorCode": l.error_code,
                "lastVerifiedAt": l.last_verified_at,
                "error": l.err,
                // 对端会话 token 交给前端:远程终端(/api/exec)与「浏览盘」都靠它。
                // 与手工添加的远程源同一口径 —— 那条路的 owner 令牌本来就存在前端。
                "token": l.token.clone().unwrap_or_default(),
                "drive": m.and_then(|x| x.get("drive")).cloned().unwrap_or(json!("")),
                "writable": m.and_then(|x| x.get("writable")).cloned().unwrap_or(json!(false)),
                "ok": m.and_then(|x| x.get("ok")).cloned().unwrap_or(json!(false)),
            })
        })
        .collect();
    json!({
        "enrolled": enrolled,
        "ready": ready,
        "secure": secure,
        "enrollmentState": enrollment_state,
        "enrollmentWarn": enrollment_warn,
        "url": meta(K_URL),
        "uid": visible_uid(),
        "nodeId": my_node_id(),
        "name": my_name(),
        "peers": peers,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn url_normalization_prefers_https_and_public_http_requires_consent() {
        assert_eq!(norm_url(" example.com/ "), "https://example.com");
        assert_eq!(norm_url("https://a.com/"), "https://a.com");
        assert_eq!(norm_url("http://a.com"), "http://a.com");
        assert!(validate_authority_url("http://a.com", false)
            .unwrap_err()
            .contains("明文 HTTP"));
        assert_eq!(
            validate_authority_url("http://a.com", true).unwrap(),
            "http://a.com"
        );
        assert_eq!(
            validate_authority_url("http://127.0.0.1:8080", false).unwrap(),
            "http://127.0.0.1:8080"
        );
    }

    #[test]
    fn device_code_parser_requires_the_complete_plr1_shape() {
        let (code, node) = parse_device_code("plr1-abcd2345-node-identity").unwrap();
        assert_eq!(code, "ABCD2345");
        assert_eq!(node, "node-identity");
        assert!(parse_device_code("ABCD2345").is_err());
        assert!(parse_device_code("PLR1-ABCD2345").is_err());
        assert!(parse_device_code("PLR1--node").is_err());
        assert!(parse_device_code("PLRK1-old-owner-token")
            .unwrap_err()
            .starts_with("legacy_code_unsupported:"));
    }

    #[test]
    fn logged_out_status_never_exposes_a_stale_uid() {
        assert_eq!(current_uid(false, "uid-from-old-login".into()), "");
        assert_eq!(current_uid(true, "uid-current".into()), "uid-current");
    }

    #[test]
    fn cached_token_without_a_live_tunnel_is_not_connected() {
        let link = Link {
            name: "stale".into(),
            port: 65_534,
            token: Some("cached-session".into()),
            phase: "ready".into(),
            error_code: String::new(),
            last_verified_at: now_secs(),
            err: String::new(),
        };
        assert!(
            !link_connected(&link),
            "刚验证过的 token 也不能把不存在的 tunnel 冒充成在线"
        );
    }

    /// sourceId 必须稳定且不超长(fsmount 拿它当 key,长 NodeId 截断后仍要唯一到实用)。
    #[test]
    fn source_id_is_stable_and_short() {
        let a = "abcdefghijklmnopqrstuvwxyz0123456789";
        assert_eq!(source_id(a), source_id(a));
        assert_eq!(source_id(a), "mesh-abcdefghijklmnop");
        assert_eq!(source_id("short"), "mesh-short");
    }

    /// 端口分配:新设备各得一口,已在册的沿用原口(重试不换口)。
    #[test]
    fn ports_are_unique_and_sticky() {
        links().lock().unwrap().clear();
        let p1 = port_for("node-a").expect("默认设备网端口配置应可用");
        links().lock().unwrap().insert(
            "node-a".into(),
            Link {
                name: "a".into(),
                port: p1,
                token: None,
                phase: "connecting".into(),
                error_code: String::new(),
                last_verified_at: 0,
                err: String::new(),
            },
        );
        let p2 = port_for("node-b").expect("默认设备网端口配置应可用");
        assert_ne!(p1, p2, "两台设备不能撞同一个本地口");
        assert_eq!(port_for("node-a").unwrap(), p1, "已在册的必须沿用原端口");
        links().lock().unwrap().clear();
    }

    /// 配置错误发生在端口分配之前时，也要留下可展示的记录，并且不能把 0 当成已占用端口。
    #[test]
    fn bad_port_config_is_visible_and_not_a_real_port() {
        links().lock().unwrap().clear();
        set_err("node-z", "bad_port_config", "间距不够".into());
        {
            let map = links().lock().unwrap();
            let link = map.get("node-z").expect("应留下错误记录");
            assert_eq!(link.error_code, "bad_port_config");
            assert_eq!(link.err, "间距不够");
            assert_eq!(link.port, 0);
        }
        let allocated = port_for("node-z").expect("默认端口配置应可用");
        assert_ne!(allocated, 0);
        links().lock().unwrap().clear();
    }
}
