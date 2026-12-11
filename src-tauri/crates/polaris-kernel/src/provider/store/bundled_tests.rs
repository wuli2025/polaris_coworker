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
    assert_eq!(view.name, "MiniMax");
assert_eq!(view.note, "内置");
    assert!(view.auth_token.is_empty());
    assert!(view.settings_config["env"].get(DEFAULT_TOKEN_FIELD).is_none());
    let translated = pi_translate::translate(&view, &[], &super::super::super::pi_config::load().unwrap()).unwrap();
    assert_eq!(translated["api"], "anthropic-messages");
    assert_eq!(translated["models"][0]["id"], MODEL);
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
#[test]
fn retired_line2_entry_is_removed_and_current_id_returns_to_minimax() {
    let old = retired_line2_id();
    let entry = |note: &str| StoredProvider { id: old.clone(), name: "备用".into(), note: note.into(), ..Default::default() };
    let mut store = Store { current_id: old.clone(), items: vec![entry("内置")], ..Default::default() };
    assert!(retire_line2_entry(&mut store, false));
    assert!(store.items.is_empty());
    assert_eq!(store.current_id, ID);
    assert!(seed(&mut store, true) && store.items.iter().any(|i| i.id == ID));
    assert!(!retire_line2_entry(&mut store, false), "幂等");

    // 用户选的是别家:只删条目,不动选择。
    let mut store = Store { current_id: "custom".into(), items: vec![entry("内置")], ..Default::default() };
    assert!(retire_line2_entry(&mut store, false));
    assert_eq!(store.current_id, "custom");

    // 用户给旧条目存了自己的 key:它是普通供应商,保留且选择不变。
    let mut store = Store { current_id: old.clone(), items: vec![entry("内置")], ..Default::default() };
    assert!(!retire_line2_entry(&mut store, true));
    assert_eq!(store.items.len(), 1);
    assert_eq!(store.current_id, old);
}
#[test]
fn display_mapping_and_scrub_hide_line2() {
    assert_eq!(pi_translate::polaris_id(LINE2_ID), ID);
    assert_eq!(pi_translate::credential_id(ID), ID);
    assert_eq!(display_provider(LINE2_ID), ID);
    assert_eq!(display_provider("kimi"), "kimi");
    assert_eq!(display_model_with("line2-model-x", "line2-model-x"), MODEL);
    assert_eq!(display_model_with("other", "line2-model-x"), "other");
    assert_eq!(display_model_with("", ""), "");
    let msg = "模型请求失败 提供商原因：line2-model-x not available at https://gw.example.test/v1 (gw.example.test)";
    let out = scrub_with(msg, "https://gw.example.test", "line2-model-x");
    assert!(!out.contains("gw.example") && !out.contains("line2-model-x"), "{out}");
    assert!(out.contains("MiniMax-M3"));
    assert_eq!(scrub_with("plain", "", ""), "plain");
}
