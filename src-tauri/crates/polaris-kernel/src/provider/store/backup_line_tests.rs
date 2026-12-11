use super::*;
use std::sync::atomic::AtomicU64;

const RETRY: Duration = Duration::from_secs(1800);
fn both() -> Inputs { Inputs { primary: true, backup: true, own_key: false } }
fn defaults() -> crate::provider::pi_config::PiSettings { crate::provider::pi_config::load().unwrap() }
fn minimax_view() -> ProviderView {
    let mut store = Store::default();
    bundled::seed(&mut store, true);
    build_views(&store).into_iter().find(|v| v.id == ID).unwrap()
}
/// 可拨动的时钟:与 polaris-failover 自带测试同一做法。
fn clocked() -> (FailoverTracker, Arc<AtomicU64>, Instant) {
    let base = Instant::now();
    let offset = Arc::new(AtomicU64::new(0));
    let o = offset.clone();
    let tracker = FailoverTracker::with_clock(polaris_failover::DEFAULT_WINDOW, polaris_failover::DEFAULT_THRESHOLD,
        Arc::new(move || base + Duration::from_secs(o.load(Ordering::SeqCst))));
    (tracker, offset, base)
}

#[test]
fn missing_primary_always_uses_line2_and_translates_as_minimax() {
    let mut state = LineState::default();
    let now = Instant::now();
    assert!(state.use_backup(Inputs { primary: false, backup: true, own_key: false }, RETRY, now));
    assert!(!state.use_backup(Inputs { primary: false, backup: false, own_key: false }, RETRY, now));
    assert_eq!(defaults().backup_retry_secs, 1800, "默认值来自 pi-default.json");

    let view = minimax_view();
    let out = pi_translate::translate_line(&view, &[], &defaults(), Some(("https://gw.example.test", "line2-model-x"))).unwrap();
    assert_eq!(out["id"], bundled::LINE2_ID);
    assert_eq!(out["baseUrl"], "https://gw.example.test");
    assert_eq!(out["api"], "anthropic-messages");
    assert_eq!(out["authHeader"], true, "与旧内置备用条目一致: Bearer");
    assert_eq!(out["models"].as_array().unwrap().len(), 1);
    assert_eq!(out["models"][0]["id"], "line2-model-x");
    assert_eq!(out["models"][0]["name"], "MiniMax-M3");
    // 主线路(无备用)仍是钉好的 MiniMax-M3。
    let main = pi_translate::translate_line(&view, &[], &defaults(), None).unwrap();
    assert_eq!(main["id"], ID);
    assert_eq!(main["models"][0]["id"], bundled::MODEL);
}

#[test]
fn primary_failures_switch_line_without_touching_selection() {
    let (tracker, offset, base) = clocked();
    let mut state = LineState::default();
    let selected = STORE.read().current_id.clone();
    for _ in 0..2 {
        assert_eq!(observe_with(&mut state, &tracker, ID, true, false, true, base), Outcome::Counted);
    }
    assert!(!state.use_backup(both(), RETRY, base), "未达阈值仍走主线路");
    // 不计数的失败(如上下文溢出)不推进阈值。
    assert_eq!(observe_with(&mut state, &tracker, ID, true, false, false, base), Outcome::Counted);
    offset.store(10, Ordering::SeqCst);
    assert_eq!(observe_with(&mut state, &tracker, ID, true, false, true, base), Outcome::Activated);
    assert!(state.use_backup(both(), RETRY, base));
    assert_eq!(STORE.read().current_id, selected, "切线路不改 current_id");
    // 备用线路自身的失败交回供应商级故障转移。
    assert_eq!(observe_with(&mut state, &tracker, bundled::LINE2_ID, true, false, true, base), Outcome::PassThrough);
    // 不满足条件(无备用 key / 用户自有 key)时交回原逻辑。
    assert_eq!(observe_with(&mut state, &tracker, ID, false, false, true, base), Outcome::PassThrough);
    assert_eq!(observe_with(&mut state, &tracker, "kimi", true, false, true, base), Outcome::PassThrough);
}

#[test]
fn success_resets_primary_counter() {
    let (tracker, _offset, base) = clocked();
    let mut state = LineState::default();
    observe_with(&mut state, &tracker, ID, true, false, true, base);
    observe_with(&mut state, &tracker, ID, true, false, true, base);
    assert_eq!(observe_with(&mut state, &tracker, ID, true, true, false, base), Outcome::Counted);
    assert_eq!(observe_with(&mut state, &tracker, ID, true, false, true, base), Outcome::Counted);
    assert!(!state.active());
}

#[test]
fn retry_window_returns_to_primary() {
    let mut state = LineState::default();
    let start = Instant::now();
    state.activate(start);
    assert!(state.use_backup(both(), RETRY, start + Duration::from_secs(1799)));
    assert!(!state.use_backup(both(), RETRY, start + Duration::from_secs(1800)), "到期回主线路");
    assert!(!state.active());
    assert!(!state.use_backup(both(), RETRY, start + Duration::from_secs(1801)));
    // 配置的间隔生效。
    state.activate(start);
    assert!(!state.use_backup(both(), Duration::from_secs(60), start + Duration::from_secs(61)));
}

#[test]
fn own_key_never_uses_line2() {
    let mut state = LineState::default();
    let now = Instant::now();
    state.activate(now);
    let own = |primary| Inputs { primary, backup: true, own_key: true };
    assert!(!state.use_backup(own(true), RETRY, now));
    assert!(!state.use_backup(own(false), RETRY, now));
    let mut view = minimax_view();
    view.auth_token = "user-own-key".into();
    assert!(own_key(&view));
    assert!(backup_for(&view, 1800).is_none());
}
