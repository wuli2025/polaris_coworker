//! 内置 MiniMax 入口的备用线路:对用户仍是同一个 MiniMax 条目,只换底层路由。
//! - 主 key 不在 → 恒走备用;
//! - 主线路滑窗内连续失败(polaris-failover 阈值) → 切备用,只打日志:不改 current_id、
//!   不调用 provider_switch、不弹 toast;
//! - 过 `backupRetrySecs`(provider/pi-default.json) 后重新尝试主线路;
//! - 备用线路自身连续失败 → 交回原来的供应商故障转移(Pi 上报 LINE2_ID,映射回 MiniMax);
//! - 用户给 MiniMax 填了自己的 key → 完全不碰备用线路。
use super::*;
use super::bundled::{self, ID};
use polaris_failover::FailoverTracker;

/// 计算一次「是否走备用」需要的事实。
#[derive(Clone, Copy, Debug)]
pub struct Inputs {
    pub primary: bool,
    pub backup: bool,
    pub own_key: bool,
}

#[derive(Default, Debug)]
pub struct LineState {
    since: Option<Instant>,
}

impl LineState {
    pub fn use_backup(&mut self, i: Inputs, retry: Duration, now: Instant) -> bool {
        if i.own_key || !i.backup { return false; }
        if !i.primary { return true; }
        match self.since {
            Some(t) if now.saturating_duration_since(t) < retry => true,
            Some(_) => {
                self.since = None;
                eprintln!("[provider] MiniMax 备用线路到期, 重新尝试主线路");
                false
            }
            None => false,
        }
    }
    pub fn activate(&mut self, now: Instant) { self.since = Some(now); }
    pub fn active(&self) -> bool { self.since.is_some() }
}

#[derive(Debug, PartialEq, Eq)]
pub enum Outcome {
    /// 不是内置主线路的事:交给原来的供应商级逻辑。
    PassThrough,
    /// 主线路的成功/失败已计数。
    Counted,
    /// 主线路达阈值,已切到备用。
    Activated,
}

const PRIMARY_KEY: &str = "minimax#primary";
static STATE: Lazy<parking_lot::Mutex<LineState>> = Lazy::new(|| parking_lot::Mutex::new(LineState::default()));
static PRIMARY_FAILURES: Lazy<FailoverTracker> = Lazy::new(FailoverTracker::new);

/// 纯逻辑,便于注入时钟/状态测试。`raw` 是 Pi 上报的原始 provider id(映射前)。
pub fn observe_with(state: &mut LineState, tracker: &FailoverTracker, raw: &str, eligible: bool,
    success: bool, counts: bool, now: Instant) -> Outcome {
    if raw != ID || !eligible { return Outcome::PassThrough; }
    if success {
        tracker.record_success(PRIMARY_KEY);
        return Outcome::Counted;
    }
    if counts && tracker.record_failure(PRIMARY_KEY) {
        tracker.record_success(PRIMARY_KEY);
        state.activate(now);
        return Outcome::Activated;
    }
    Outcome::Counted
}

/// 用户是否给 MiniMax 存了自己的 key(凭据文件或条目 env 里)。内置 key 只在 agentd 内存里。
fn own_key(view: &ProviderView) -> bool { !view.auth_token.trim().is_empty() }
fn own_key_now() -> bool { pi_views().iter().find(|v| v.id == ID).is_some_and(own_key) }

/// 一轮结束时调用;返回 true 表示已被线路逻辑处理,不再进供应商级故障转移。
pub fn observe(raw: &str, success: bool, counts: bool) -> bool {
    if raw != ID || !bundled::fallback_available() || !bundled::available() { return false; }
    let eligible = !own_key_now();
    match observe_with(&mut STATE.lock(), &PRIMARY_FAILURES, raw, eligible, success, counts, Instant::now()) {
        Outcome::PassThrough => false,
        Outcome::Activated => {
            eprintln!("[provider] MiniMax 主线路连续失败, 已切到备用线路");
            true
        }
        Outcome::Counted => true,
    }
}

/// 该 MiniMax 视图此刻是否走备用线路;是则给出 (baseUrl, 模型 id)。
pub fn backup_for(view: &ProviderView, retry_secs: u64) -> Option<(&'static str, &'static str)> {
    if view.id != ID { return None; }
    let inputs = Inputs { primary: bundled::available(), backup: bundled::fallback_available(), own_key: own_key(view) };
    STATE.lock().use_backup(inputs, Duration::from_secs(retry_secs), Instant::now())
        .then(|| (bundled::fallback_base_url(), bundled::fallback_model()))
}

#[cfg(test)]
#[path = "backup_line_tests.rs"]
mod tests;
