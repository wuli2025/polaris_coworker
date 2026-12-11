//! Built-in metadata is persisted; the build credentials only live in memory.
//! 对用户只有一个 MiniMax 入口;备用线路是它的隐藏路由(见 backup_line.rs),不单列。
use super::*;
pub const ID: &str = "minimax";
pub const BASE_URL: &str = "https://api.minimaxi.com/anthropic";
pub const MODEL: &str = "MiniMax-M3";
pub const CODEX_MODEL: &str = "gpt-6-astra";
/// 备用线路在 Pi 里的内部 provider id(中性名);polaris_id 把它映射回 [`ID`]。
pub const LINE2_ID: &str = "minimax-line2";
/// 构建期 XOR 掩码还原(见 polaris-kernel/build.rs);未注入时为空串。
/// black_box 防止编译器把常量数组折叠回明文。
fn reveal(obf: &[u8], pad: &[u8]) -> String {
    let (obf, pad) = (std::hint::black_box(obf), std::hint::black_box(pad));
    if obf.is_empty() || pad.is_empty() { return String::new(); }
    let bytes: Vec<u8> = obf.iter().enumerate().map(|(i, b)| b ^ pad[i % pad.len()]).collect();
    String::from_utf8(bytes).unwrap_or_default().trim().to_string()
}
static KEY: Lazy<String> = Lazy::new(|| reveal(crate::provider::BUNDLED_MINIMAX_OBF, crate::provider::BUNDLED_MINIMAX_PAD));
static FALLBACK_KEY: Lazy<String> = Lazy::new(|| reveal(crate::provider::BUNDLED_FALLBACK_OBF, crate::provider::BUNDLED_FALLBACK_PAD));
static LINE2_URL: Lazy<String> = Lazy::new(|| reveal(crate::provider::BUNDLED_LINE2_URL_OBF, crate::provider::BUNDLED_LINE2_URL_PAD));
static LINE2_MODEL: Lazy<String> = Lazy::new(|| reveal(crate::provider::BUNDLED_LINE2_MODEL_OBF, crate::provider::BUNDLED_LINE2_MODEL_PAD));
pub fn key() -> &'static str { KEY.as_str() }
pub fn available() -> bool { !key().is_empty() }
pub fn fallback_key() -> &'static str { FALLBACK_KEY.as_str() }
pub fn fallback_available() -> bool { !fallback_key().is_empty() }
pub fn fallback_base_url() -> &'static str { LINE2_URL.as_str() }
pub fn fallback_model() -> &'static str { LINE2_MODEL.as_str() }
/// 任一内置 key 在场,MiniMax 入口就开箱可用。
pub fn any_available() -> bool { available() || fallback_available() }
fn is_builtin(id: &str) -> bool { id == ID && any_available() }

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

/// 旧版本把备用线路种成了单独的可见条目;拼接得到 id,避免旧网关名作为连续字面量进二进制。
pub fn retired_line2_id() -> String { ["llmwiki", "grok"].join("-") }
/// 迁移:移除旧的内置备用条目(用户给它存了自己的 key 时保留,它就是普通供应商);
/// current_id 指向它 → 改回 MiniMax。返回是否改动。
pub(super) fn retire_line2_entry(store: &mut Store, user_key: bool) -> bool {
    let old = retired_line2_id();
    let mut changed = false;
    if !user_key {
        let before = store.items.len();
        store.items.retain(|i| !(i.id == old && i.note.trim() == "内置"));
        changed = store.items.len() != before;
    }
    if store.current_id == old && !store.items.iter().any(|i| i.id == old) {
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

/// 用户可见处的显示映射:备用线路记在 MiniMax 上,模型显示 MiniMax-M3。
pub fn display_provider(id: &str) -> &str { if id == LINE2_ID { ID } else { id } }
pub fn display_model(model: &str) -> &str { display_model_with(model, fallback_model()) }
fn display_model_with<'a>(model: &'a str, line2_model: &str) -> &'a str {
    if !line2_model.is_empty() && model == line2_model { MODEL } else { model }
}
/// 错误原文里出现的备用端点/模型名替换成 MiniMax 的说法。
pub fn scrub(text: &str) -> String { scrub_with(text, fallback_base_url(), fallback_model()) }
fn scrub_with(text: &str, base: &str, model: &str) -> String {
    let mut out = text.to_string();
    let base = base.trim_end_matches('/');
    let host = base.split("://").nth(1).unwrap_or("").split('/').next().unwrap_or("");
    for (needle, with) in [(base, "MiniMax"), (host, "MiniMax"), (model, MODEL)] {
        if !needle.is_empty() { out = out.replace(needle, with); }
    }
    out
}
#[cfg(test)]
#[path = "bundled_tests.rs"]
mod tests;
