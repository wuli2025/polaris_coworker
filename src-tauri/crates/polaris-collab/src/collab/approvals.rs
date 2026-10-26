//! collab/approvals.rs —— 新设备接入的**弹窗确认**。
//!
//! 此前同账号的新设备首次进门走的是「静默批准 + 24h 冷静期」:先放进来,只读观察一天,
//! 用户事后在台账上点「信任」或「撤销」。用户的反馈是:自己的手机连自己的电脑,
//! 要么就当场问我一句,要么就别拦 —— 「先给一半权限再等一天」两头不讨好。
//!
//! 现在的口径:
//!  · 桌面 App 开着(有人能看到弹窗)→ 新设备进门被挂起成一条**待确认请求**,
//!    电脑上弹窗「允许 / 拒绝」。允许 = 直接全权(不再有冷静期);拒绝 = 记为撤销。
//!  · 没有界面的主机(server 壳 / NAS / 云机)→ 没人能点弹窗,沿用冷静期兜底,
//!    否则这类主机会把主人自己的新设备永远挡在门外。
//!
//! 待确认请求只活在内存里:进程重启 = 请求作废,对端下一次重试会重新挂起一条。
//! 这是有意的 —— 一条「三天前某台设备想进来」的陈年请求,用户点允许时根本不知道在批谁。
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, OnceLock};

use serde::Serialize;

use super::db::{self, now};
use super::grants;

/// 待确认请求的有效期(秒)。过期即作废,对端重试时重新挂起。
pub const PENDING_TTL_SECS: i64 = 10 * 60;

/// 返回给对端的错误前缀。客户端(手机 / 对端桌面)据此识别「在等电脑那边点允许」,
/// 而不是当成普通登录失败。
pub const PENDING_PREFIX: &str = "approval_pending:";

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Pending {
    pub node_id: String,
    pub uid: String,
    /// 账号昵称(给人看的「谁」)。
    pub who: String,
    /// 设备自报的名字 / 类型提示(手机会带 UA 摘要,对端桌面带主机名)。
    pub device_name: String,
    pub requested_at: i64,
}

static UI_ATTACHED: AtomicBool = AtomicBool::new(false);

type Notify = Box<dyn Fn(&Pending) + Send + Sync>;
static ON_REQUEST: OnceLock<Notify> = OnceLock::new();

/// 桌面壳注册「来了新请求」的回调:把藏在托盘里的窗口叫出来 + 发事件给前端弹窗。
/// 手机连电脑时电脑多半是最小化/托盘态,只靠前端轮询的话窗口隐藏时弹窗永远出不来。
pub fn on_request(f: impl Fn(&Pending) + Send + Sync + 'static) {
    let _ = ON_REQUEST.set(Box::new(f));
}

fn pending() -> &'static Mutex<HashMap<String, Pending>> {
    static P: OnceLock<Mutex<HashMap<String, Pending>>> = OnceLock::new();
    P.get_or_init(|| Mutex::new(HashMap::new()))
}

/// 桌面壳启动时调用:告诉准入层「这台机器前面有人能看到弹窗」。
pub fn set_ui_attached(on: bool) {
    UI_ATTACHED.store(on, Ordering::SeqCst);
}

pub fn ui_attached() -> bool {
    UI_ATTACHED.load(Ordering::SeqCst)
}

fn prune(map: &mut HashMap<String, Pending>) {
    let cutoff = now() - PENDING_TTL_SECS;
    map.retain(|_, p| p.requested_at > cutoff);
}

/// 挂起一条待确认请求(同一台设备重复敲门只保留一条,不刷新时间 ——
/// 否则对端每拍重试都会把弹窗里的「x 分钟前」重置成「刚刚」)。返回给对端的错误文案。
pub fn request(node_id: &str, uid: &str, who: &str, device_name: &str) -> String {
    let node_id = node_id.trim().to_string();
    let fresh = {
        let mut map = pending().lock().unwrap_or_else(|e| e.into_inner());
        prune(&mut map);
        if map.contains_key(&node_id) {
            None
        } else {
            let p = Pending {
                node_id: node_id.clone(),
                uid: uid.trim().to_string(),
                who: who.trim().to_string(),
                device_name: device_name.trim().to_string(),
                requested_at: now(),
            };
            map.insert(node_id.clone(), p.clone());
            Some(p)
        }
    };
    if let Some(p) = fresh {
        db::audit(who, "peer.approval.request", &node_id, device_name);
        // 锁外回调:回调里会碰窗口 / 发事件,别让它拿着请求表的锁。
        if let Some(f) = ON_REQUEST.get() {
            f(&p);
        }
    }
    format!("{PENDING_PREFIX}已在电脑上弹出确认窗口 —— 请在那台电脑上点「允许」,这边会自动连上")
}

/// 当前所有待确认请求(已剔除过期的),按时间先后。
pub fn list() -> Vec<Pending> {
    let mut map = pending().lock().unwrap_or_else(|e| e.into_inner());
    prune(&mut map);
    let mut v: Vec<Pending> = map.values().cloned().collect();
    v.sort_by_key(|p| p.requested_at);
    v
}

/// 用户在弹窗上做了决定。允许 → 建一行全权契约(无冷静期);拒绝 → 记为撤销。
/// 请求已过期 / 不存在时报错,别让用户批了一条已经不存在的东西还以为成功了。
pub fn decide(node_id: &str, allow: bool, actor: &str) -> Result<(), String> {
    let node_id = node_id.trim();
    let p = {
        let mut map = pending().lock().unwrap_or_else(|e| e.into_inner());
        prune(&mut map);
        map.remove(node_id)
    }
    .ok_or("这条连接请求已过期 —— 让对方重新连接一次即可")?;
    if allow {
        grants::grant_approved(&p.node_id, &p.uid, &display(&p), actor)?;
        db::audit(actor, "peer.approval.allow", &p.node_id, &p.device_name);
    } else {
        grants::revoke(&p.node_id, actor)?;
        db::audit(actor, "peer.approval.deny", &p.node_id, &p.device_name);
    }
    Ok(())
}

fn display(p: &Pending) -> String {
    if p.device_name.is_empty() {
        p.who.clone()
    } else {
        p.device_name.clone()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(tag: &str) -> std::sync::MutexGuard<'static, ()> {
        let g = db::TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        std::env::set_var(
            "POLARIS_COLLAB_DB",
            std::env::temp_dir().join(format!(
                "approvals-{tag}-{}-{}.db",
                std::process::id(),
                now()
            )),
        );
        pending().lock().unwrap().clear();
        g
    }

    #[test]
    fn repeated_knocks_keep_one_request() {
        let _g = tmp("dedupe");
        let msg = request("node-phone", "acct_1", "我", "iPhone");
        assert!(msg.starts_with(PENDING_PREFIX));
        request("node-phone", "acct_1", "我", "iPhone");
        assert_eq!(list().len(), 1);
    }

    #[test]
    fn allow_grants_full_without_cooldown() {
        let _g = tmp("allow");
        request("node-phone", "acct_1", "我", "iPhone");
        decide("node-phone", true, "本机").unwrap();
        let g = grants::get("node-phone").unwrap().unwrap();
        assert!(!g.in_cooldown(), "弹窗允许后不该再有冷静期");
        assert_eq!(g.effective_fs(), grants::FS_RW);
        assert_eq!(g.effective_exec(), grants::EXEC_ALLOW);
        assert!(list().is_empty(), "决定后请求要消失");
    }

    #[test]
    fn deny_revokes() {
        let _g = tmp("deny");
        request("node-bad", "acct_1", "我", "陌生手机");
        decide("node-bad", false, "本机").unwrap();
        assert!(grants::is_revoked("node-bad"));
    }

    #[test]
    fn deciding_unknown_request_errors() {
        let _g = tmp("unknown");
        assert!(decide("node-ghost", true, "本机").is_err());
    }
}
