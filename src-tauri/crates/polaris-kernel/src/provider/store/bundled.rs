//! Built-in metadata is persisted; the build credential only lives in memory.
use super::*;
pub const ID: &str = "minimax";
pub const BASE_URL: &str = "https://api.minimaxi.com/anthropic";
pub const MODEL: &str = "MiniMax-M3";
pub const CODEX_MODEL: &str = "gpt-6-astra";
pub fn key() -> &'static str {
    option_env!("POLARIS_BUNDLED_MINIMAX_KEY").unwrap_or("").trim()
}
pub fn available() -> bool { !key().is_empty() }

/// 备用通道:llmwiki 网关的 Anthropic 兼容端点(Grok)。MiniMax 没编进 key 时它就是默认,
/// 两者都在时 MiniMax 连续失败会被故障转移切到这里。key 同样只在构建期注入。
pub const FALLBACK_ID: &str = "llmwiki-grok";
pub const FALLBACK_BASE_URL: &str = "https://api.llmwiki.cloud";
pub const FALLBACK_MODEL: &str = "grok-4.7-latest";
pub fn fallback_key() -> &'static str {
    option_env!("POLARIS_BUNDLED_FALLBACK_KEY").unwrap_or("").trim()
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

/// 备用条目同样总是补齐;只有用户还没选过、主通道也没 key(seed 没占位)时才当默认。
pub(super) fn seed_fallback(store: &mut Store, enabled: bool) -> bool {
    if !enabled { return false; }
    let mut changed = false;
    if !store.items.iter().any(|p| p.id == FALLBACK_ID) {
        store.items.push(StoredProvider {
            id: FALLBACK_ID.into(), name: "Grok（备用）".into(), note: "内置".into(),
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
        view.note = "内置".into();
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
        assert_eq!(view.note, "内置");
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
