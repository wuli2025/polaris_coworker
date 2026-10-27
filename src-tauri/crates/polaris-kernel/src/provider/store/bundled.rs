//! Built-in metadata is persisted; the build credential only lives in memory.
use super::*;
pub const ID: &str = "minimax";
pub const BASE_URL: &str = "https://api.minimaxi.com/anthropic";
pub const MODEL: &str = "MiniMax-M3";
pub const CODEX_MODEL: &str = "gpt-6-astra";
/// 构建期 XOR 掩码还原(见 polaris-kernel/build.rs);未注入时为空串。
fn reveal(obf: &[u8], pad: &[u8]) -> String {
    if obf.is_empty() || pad.is_empty() { return String::new(); }
    let bytes: Vec<u8> = obf.iter().enumerate().map(|(i, b)| b ^ pad[i % pad.len()]).collect();
    String::from_utf8(bytes).unwrap_or_default().trim().to_string()
}
static KEY: Lazy<String> = Lazy::new(|| reveal(crate::provider::BUNDLED_MINIMAX_OBF, crate::provider::BUNDLED_MINIMAX_PAD));
static FALLBACK_KEY: Lazy<String> = Lazy::new(|| reveal(crate::provider::BUNDLED_FALLBACK_OBF, crate::provider::BUNDLED_FALLBACK_PAD));
pub fn key() -> &'static str { KEY.as_str() }
pub fn available() -> bool { !key().is_empty() }

/// 备用通道:llmwiki 网关的 Anthropic 兼容端点(Grok)。MiniMax 没编进 key 时它就是默认,
/// 两者都在时 MiniMax 连续失败会被故障转移切到这里。key 同样只在构建期注入。
pub const FALLBACK_ID: &str = "llmwiki-grok";
pub const FALLBACK_BASE_URL: &str = "https://api.llmwiki.cloud";
pub const FALLBACK_MODEL: &str = "grok-4.7-latest";
pub fn fallback_key() -> &'static str { FALLBACK_KEY.as_str() }

/// 内置福利对用户只呈现**一个**入口:主通道 MiniMax-M3,繁忙/没编进 key 时由备用模型接手。
/// 名字如实写「内置免费额度」,不冒用任何一家供应商的名义。
pub const DISPLAY_NAME: &str = "内置免费额度";
fn display_note() -> &'static str { note_for(available(), fallback_available()) }
fn note_for(primary: bool, fallback: bool) -> &'static str {
    match (primary, fallback) {
        (true, true) => "MiniMax-M3 · 繁忙时自动切换备用模型",
        (true, false) => "MiniMax-M3",
        _ => "备用模型",
    }
}

/// 用户在 Dock 里点内置入口时真正该落到的供应商:主通道没 key 就直接走备用。
pub fn switch_target(id: &str) -> String { target_for(id, available(), fallback_available()) }
fn target_for(id: &str, primary: bool, fallback: bool) -> String {
    if id == ID && !primary && fallback { FALLBACK_ID.into() } else { id.into() }
}

/// 出给前端的列表:备用条目不单列,正在用备用时当前项仍显示为内置入口。
pub(super) fn present(views: &mut Vec<ProviderView>, current: &mut String) {
    present_with(views, current, available(), fallback_available());
}
fn present_with(views: &mut Vec<ProviderView>, current: &mut String, primary: bool, fallback: bool) {
    if !fallback { return; }
    let fallback_builtin = views.iter().any(|v| v.id == FALLBACK_ID && v.auth_token.is_empty());
    if !fallback_builtin { return; } // 用户给它填了自己的 key,就是一个普通供应商
    views.retain(|v| v.id != FALLBACK_ID);
    if current == FALLBACK_ID { *current = ID.into(); }
    if !primary {
        // 主通道没 key 时内置入口由备用撑着,照样显示为可用。
        if let Some(v) = views.iter_mut().find(|v| v.id == ID && v.auth_token.is_empty()) {
            v.has_key = true;
            v.name = DISPLAY_NAME.into();
            v.note = note_for(primary, fallback).into();
        }
    }
}
pub fn fallback_available() -> bool { !fallback_key().is_empty() }
fn is_builtin(id: &str) -> bool {
    (id == ID && available()) || (id == FALLBACK_ID && fallback_available())
}
/// 条目总是补齐（老用户在 Dock 里点 MiniMax 也拿到钉好 M3 的配置），但只在用户还没选过
/// 供应商时才切过去 —— 已选别家的不抢。返回是否改动了 store。
pub(super) fn seed(store: &mut Store, enabled: bool) -> bool {
    if !enabled { return false; }
    let mut changed = false;
    if !store.items.iter().any(|p| p.id == ID) {
        store.items.push(StoredProvider {
            id: ID.into(), name: "MiniMax".into(), note: "内置".into(),
            token_field: DEFAULT_TOKEN_FIELD.into(), protocol: "anthropic".into(),
            settings_config: config_with_model(default_config(BASE_URL, DEFAULT_TOKEN_FIELD, ""), MODEL),
            ..Default::default()
        });
        changed = true;
    }
    if store.current_id.is_empty() {
        store.current_id = ID.into();
        changed = true;
    }
    changed
}

/// 老版本「粉丝福利」的赠送 key 存在凭据里的备份位。
pub const LEGACY_GIFT_BACKUP: &str = "minimax-legacy-gift";

fn is_legacy_gift(item: &StoredProvider) -> bool {
    item.id == ID && item.note.trim_start().starts_with("粉丝福利")
}

static RETIRE_LEGACY: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// 老版本「粉丝福利」条目上的 key 被供应商判鉴权失败时调用(只在出错路径)。
/// 只看备注不够:用户可能换成了自己的 key 却没改备注 —— 那把 key 是好的,不能动。
/// 所以等它**真被拒**了才请求迁移,下一次落盘时由 [`retire_legacy_gift`] 执行。
pub fn note_auth_failure(provider: &str, code: &str) {
    if code != "MODEL_AUTH" || pi_translate::polaris_id(provider) != ID || !available() { return; }
    if !STORE.read().items.iter().any(is_legacy_gift) { return; }
    RETIRE_LEGACY.store(true, std::sync::atomic::Ordering::SeqCst);
    if persist_checked().is_err() { eprintln!("[provider] 旧赠送 key 迁移落盘失败"); }
}
pub(super) fn legacy_retire_requested() -> bool {
    RETIRE_LEGACY.load(std::sync::atomic::Ordering::SeqCst)
}

/// 老版本把当时的赠送 key 明文写进了 minimax 条目(备注以「粉丝福利」开头),迁移后它
/// 成了「用户自己的凭据」,永远压过新的内置 key —— 旧 key 一失效,这批人就一直 401。
/// 被拒之后(见 [`note_auth_failure`])把它挪到备份位(不删),条目回到内置 M3。
/// 迁移后备注变成「内置」,所以幂等。返回是否改动。
pub(super) fn retire_legacy_gift(store: &mut Store, credentials: &mut Map<String, Value>, enabled: bool) -> bool {
    if !enabled { return false; }
    let Some(item) = store.items.iter_mut().find(|i| is_legacy_gift(i)) else { return false; };
    if let Some(old) = credentials.remove(pi_translate::credential_id(ID)) {
        credentials.insert(LEGACY_GIFT_BACKUP.into(), old);
    }
    item.note = "内置".into();
    item.settings_config = config_with_model(default_config(BASE_URL, DEFAULT_TOKEN_FIELD, ""), MODEL);
    true
}

/// 备用条目同样总是补齐;只有用户还没选过、主通道也没 key(seed 没占位)时才当默认。
pub(super) fn seed_fallback(store: &mut Store, enabled: bool) -> bool {
    if !enabled { return false; }
    let mut changed = false;
    if !store.items.iter().any(|p| p.id == FALLBACK_ID) {
        store.items.push(StoredProvider {
            id: FALLBACK_ID.into(), name: "内置免费额度（备用模型）".into(), note: "内置".into(),
            token_field: DEFAULT_TOKEN_FIELD.into(), protocol: "anthropic".into(),
            settings_config: config_with_model(
                default_config(FALLBACK_BASE_URL, DEFAULT_TOKEN_FIELD, ""), FALLBACK_MODEL),
            ..Default::default()
        });
        changed = true;
    }
    if store.current_id.is_empty() {
        store.current_id = FALLBACK_ID.into();
        changed = true;
    }
    changed
}
/// 共享额度用尽/被限流/内置 key 失效时给用户的出路。只在内置凭据兜底时追加。
/// 前端 humanizeError.ts 靠「当前用的是 Polaris 内置的共享免费额度」认出这句并原样保留，改文案要同步。
pub const EXHAUSTED_HINT: &str = "（当前用的是 Polaris 内置的共享免费额度，可能已用完或正忙。到「设置 → API 供应商」给当前供应商填上你自己的 key 即可继续使用。）";

/// 这类失败是否可能是共享额度的问题：限流、鉴权失败（内置 key 被轮换/吊销），
/// 或通用失败里供应商原因提到余额/配额。
fn exhaustion_like(code: &str, message: &str) -> bool {
    match code {
        "MODEL_RATE_LIMIT" | "MODEL_AUTH" => true,
        "MODEL_ERROR" => {
            let m = message.to_lowercase();
            ["insufficient", "quota", "balance", "credit", "余额", "额度", "欠费"].iter().any(|k| m.contains(k))
        }
        _ => false,
    }
}

/// 本轮失败若由内置凭据兜底（用户没给该供应商存自己的 key），返回要追加的提示。
/// 只在出错路径调用：会读一次凭据文件。
pub fn exhausted_hint(provider: &str, code: &str, message: &str) -> Option<&'static str> {
    let id = pi_translate::polaris_id(provider);
    if !is_builtin(id) || !exhaustion_like(code, message) {
        return None;
    }
    let store = hydrated_store();
    let own_key = store.items.iter().filter(|i| i.id == id).any(|i| {
        let field = if i.token_field.is_empty() { DEFAULT_TOKEN_FIELD } else { &i.token_field };
        [field, DEFAULT_TOKEN_FIELD, API_KEY_FIELD].iter().any(|f| !cfg_env_str(&i.settings_config, f).trim().is_empty())
    });
    (!own_key).then_some(EXHAUSTED_HINT)
}

pub(super) fn mark(view: &mut ProviderView, enabled: bool) {
    if enabled && view.id == ID && view.auth_token.is_empty() {
        view.has_key = true;
        view.name = DISPLAY_NAME.into();
        view.note = display_note().into();
    }
}
pub(super) fn mark_fallback(view: &mut ProviderView, enabled: bool) {
    if enabled && view.id == FALLBACK_ID && view.auth_token.is_empty() {
        view.has_key = true;
        view.note = "内置".into();
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn first_start_seeds_metadata_without_credentials() {
        let mut store = Store::default();
        assert!(seed(&mut store, true));
        assert_eq!(store.current_id, ID);
        assert_eq!(store.items.len(), 1);
        assert!(!seed(&mut store, true));
        assert_eq!(store.items.len(), 1);
        let mut view = build_views(&store).into_iter().find(|v| v.id == ID).unwrap();
        mark(&mut view, true);
        mask_view(&mut view);
        assert_eq!(view.name, DISPLAY_NAME);
        assert!(view.auth_token.is_empty());
        assert!(view.settings_config["env"].get(DEFAULT_TOKEN_FIELD).is_none());
        let translated = pi_translate::translate(&view, &[], &super::super::super::pi_config::load().unwrap()).unwrap();
        assert_eq!(translated["api"], "anthropic-messages");
        assert_eq!(translated["models"][0]["id"], MODEL);
    }
    #[test]
    fn fallback_seeds_pinned_grok_and_only_defaults_without_primary() {
        let mut store = Store::default();
        assert!(seed(&mut store, true));
        assert!(seed_fallback(&mut store, true));
        assert_eq!(store.current_id, ID, "主通道在时备用不抢默认");
        assert_eq!(store.items.len(), 2);
        let mut view = build_views(&store).into_iter().find(|v| v.id == FALLBACK_ID).unwrap();
        mark_fallback(&mut view, true);
        assert!(view.has_key, "故障转移要能把它当可用项");
        let translated = pi_translate::translate(&view, &[], &super::super::super::pi_config::load().unwrap()).unwrap();
        assert_eq!(translated["api"], "anthropic-messages");
        assert_eq!(translated["models"][0]["id"], FALLBACK_MODEL);

        let mut store = Store::default();
        assert!(!seed(&mut store, false));
        assert!(seed_fallback(&mut store, true));
        assert_eq!(store.current_id, FALLBACK_ID, "主通道没 key 时备用当默认");

        let mut store = Store { current_id: "custom".into(), ..Default::default() };
        seed_fallback(&mut store, true);
        assert_eq!(store.current_id, "custom");
    }
    #[test]
    fn legacy_gift_key_is_backed_up_and_entry_returns_to_builtin() {
        let mut store = Store::default();
        store.items.push(StoredProvider {
            id: ID.into(), note: "粉丝福利 · 预置额度，开箱即用 · MiniMax-M3".into(),
            token_field: DEFAULT_TOKEN_FIELD.into(),
            settings_config: json!({"env":{"ANTHROPIC_MODEL":"MiniMax-M2"}}), ..Default::default()
        });
        let mut credentials = Map::new();
        credentials.insert(ID.into(), json!({"type":"api_key","key":"old-gift"}));
        assert!(!retire_legacy_gift(&mut store.clone(), &mut credentials.clone(), false), "没有内置 key 时不动");
        assert!(retire_legacy_gift(&mut store, &mut credentials, true));
        assert!(credentials.get(ID).is_none(), "旧赠送 key 不再压过内置 key");
        assert_eq!(credentials[LEGACY_GIFT_BACKUP]["key"], "old-gift", "挪到备份位,不删");
        assert_eq!(store.items[0].note, "内置");
        let view = build_views(&store).into_iter().find(|v| v.id == ID).unwrap();
        let translated = pi_translate::translate(&view, &[], &super::super::super::pi_config::load().unwrap()).unwrap();
        assert_eq!(translated["models"][0]["id"], MODEL);
        assert!(!retire_legacy_gift(&mut store, &mut credentials, true), "幂等");

        // 用户自己改过备注(或本来就是自己加的 minimax)→ 不碰。
        let mut mine = Store::default();
        mine.items.push(StoredProvider { id: ID.into(), note: "我的 key".into(), ..Default::default() });
        let mut creds = Map::new();
        creds.insert(ID.into(), json!({"type":"api_key","key":"user"}));
        assert!(!retire_legacy_gift(&mut mine, &mut creds, true));
        assert_eq!(creds[ID]["key"], "user");
    }
    #[test]
    fn builtin_shows_as_one_entry_and_routes_to_available_channel() {
        let mut store = Store::default();
        seed(&mut store, true);
        seed_fallback(&mut store, true);
        let views = build_views(&store);

        // 两个都有:备用不单列;故障转移后当前是备用,对外仍是内置入口。
        let mut list = views.clone();
        let mut current = FALLBACK_ID.to_string();
        present_with(&mut list, &mut current, true, true);
        assert!(list.iter().all(|v| v.id != FALLBACK_ID));
        assert_eq!(current, ID);

        // 只有备用 key:内置入口照样显示可用,点它落到备用。
        let mut list = views.clone();
        let mut current = FALLBACK_ID.to_string();
        present_with(&mut list, &mut current, false, true);
        let entry = list.iter().find(|v| v.id == ID).unwrap();
        assert!(entry.has_key);
        assert_eq!(entry.name, DISPLAY_NAME);
        assert_eq!(target_for(ID, false, true), FALLBACK_ID);
        assert_eq!(target_for(ID, true, true), ID);
        assert_eq!(target_for("custom", false, true), "custom");

        // 没有备用 key:列表原样。
        let mut list = views.clone();
        let mut current = ID.to_string();
        present_with(&mut list, &mut current, true, false);
        assert_eq!(list.len(), views.len());
        assert_eq!(note_for(true, true), "MiniMax-M3 · 繁忙时自动切换备用模型");
    }
    #[test]
    fn exhaustion_detection_is_narrow() {
        assert!(exhaustion_like("MODEL_RATE_LIMIT", ""));
        assert!(exhaustion_like("MODEL_AUTH", ""));
        assert!(exhaustion_like("MODEL_ERROR", "模型请求失败 提供商原因：insufficient balance (1008)"));
        assert!(!exhaustion_like("MODEL_ERROR", "模型请求失败 提供商原因：internal error"));
        assert!(!exhaustion_like("MODEL_NETWORK", "quota"));
        assert!(!exhaustion_like("MODEL_CONTEXT_OVERFLOW", ""));
        assert!(exhausted_hint("custom", "MODEL_RATE_LIMIT", "").is_none());
    }
    #[test]
    fn user_selection_and_settings_are_preserved() {
        for id in ["custom", "claude-official", "codex"] {
            let mut store = Store { current_id: id.into(), ..Default::default() };
            assert!(seed(&mut store, true));
            assert_eq!(store.current_id, id);
            // 不抢选择，但条目在：之后手动切到 MiniMax 直接就是钉好的 M3。
            assert_eq!(store.items.len(), 1);
            assert_eq!(store.items[0].id, ID);
            let view = build_views(&store).into_iter().find(|v| v.id == ID).unwrap();
            let translated = pi_translate::translate(&view, &[], &super::super::super::pi_config::load().unwrap()).unwrap();
            assert_eq!(translated["models"][0]["id"], MODEL);
        }
        let mut store = Store::default();
        assert!(!seed(&mut store, false));
        seed(&mut store, true);
        store.items[0].settings_config = json!({"models":["user-model"]});
        seed(&mut store, true);
        assert_eq!(store.items[0].settings_config["models"][0], "user-model");
    }
}
