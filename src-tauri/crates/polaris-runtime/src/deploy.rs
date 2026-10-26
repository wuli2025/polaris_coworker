//! 部署端点与端口的单一入口。
//!
//! 地址、镜像、服务端口、桌面主机扫描段和设备网端口起点来自 `config/deploy.json`，
//! 可被环境变量覆盖。空值视为未设置。已设置但非法时返回错误，不改写成另一套默认值。
//! 心跳周期、隧道缓冲这类协议常量不放在这里。
//!
//! 解析函数只看传入值，不读写可变全局配置，因此两套输入不会串用。

use serde::Deserialize;
use std::ops::RangeInclusive;
use std::sync::OnceLock;

const HOST_SCAN_LIMIT: u32 = 32;
const PORT_GAP: u16 = 64;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct DeployFile {
    account_authority_url: String,
    image_repo: String,
    image_tag: String,
    server_port: u16,
    host_port_start: u16,
    host_port_end: u16,
    mesh_port_base: u16,
    manual_tunnel_port_base: u16,
    dev_server_port: u16,
    desktop_update_endpoints: Vec<String>,
    mobile_update_endpoints: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DeployDefaults {
    pub account_authority_url: String,
    pub image_repo: String,
    pub image_tag: String,
    pub server_port: u16,
    pub host_port_start: u16,
    pub host_port_end: u16,
    pub mesh_port_base: u16,
    pub manual_tunnel_port_base: u16,
    pub dev_server_port: u16,
    pub desktop_update_endpoints: Vec<String>,
    pub mobile_update_endpoints: Vec<String>,
}

fn require_port(label: &str, port: u16) -> Result<u16, String> {
    parse_port(label, &port.to_string())
}

fn require_endpoints(label: &str, endpoints: &[String]) -> Result<(), String> {
    if endpoints.is_empty() {
        return Err(format!("{label} 不能是空列表"));
    }
    for endpoint in endpoints {
        parse_http_url(label, endpoint)?;
    }
    Ok(())
}

fn validate_documented(file: &DeployFile) -> Result<(), String> {
    parse_http_url("账号中心默认地址", &file.account_authority_url)?;
    parse_image_repo(&file.image_repo)?;
    parse_image_tag(&file.image_tag)?;
    require_port("默认服务端口", file.server_port)?;
    require_port("默认开发服务端口", file.dev_server_port)?;
    let host_start = require_port("默认主机扫描起点", file.host_port_start)?;
    let host_end = require_port("默认主机扫描终点", file.host_port_end)?;
    inclusive_range(host_start, host_end)?;
    let mesh = require_port("默认设备网端口", file.mesh_port_base)?;
    let manual = require_port("默认手工隧道端口", file.manual_tunnel_port_base)?;
    ensure_port_gap(mesh, manual)?;
    require_endpoints("桌面更新端点", &file.desktop_update_endpoints)?;
    require_endpoints("手机更新端点", &file.mobile_update_endpoints)?;
    Ok(())
}

pub fn defaults() -> &'static DeployDefaults {
    static DEFAULTS: OnceLock<DeployDefaults> = OnceLock::new();
    DEFAULTS.get_or_init(|| {
        let file: DeployFile = serde_json::from_str(include_str!("../../../../config/deploy.json"))
            .expect("config/deploy.json 无法解析");
        validate_documented(&file).expect("config/deploy.json 未通过部署配置校验");
        DeployDefaults {
            account_authority_url: file.account_authority_url,
            image_repo: file.image_repo,
            image_tag: file.image_tag,
            server_port: file.server_port,
            host_port_start: file.host_port_start,
            host_port_end: file.host_port_end,
            mesh_port_base: file.mesh_port_base,
            manual_tunnel_port_base: file.manual_tunnel_port_base,
            dev_server_port: file.dev_server_port,
            desktop_update_endpoints: file.desktop_update_endpoints,
            mobile_update_endpoints: file.mobile_update_endpoints,
        }
    })
}

fn present<'a>(raw: Option<&'a str>) -> Option<&'a str> {
    raw.map(str::trim).filter(|value| !value.is_empty())
}

fn read_env(key: &str) -> Result<Option<String>, String> {
    match std::env::var(key) {
        Ok(value) => {
            let trimmed = value.trim();
            if trimmed.is_empty() {
                Ok(None)
            } else {
                Ok(Some(trimmed.to_string()))
            }
        }
        Err(std::env::VarError::NotPresent) => Ok(None),
        Err(std::env::VarError::NotUnicode(_)) => Err(format!("环境变量 {key} 不是 UTF-8")),
    }
}

fn parse_port(label: &str, raw: &str) -> Result<u16, String> {
    let port: u16 = raw
        .parse()
        .map_err(|_| format!("{label} 不是有效端口: {raw}"))?;
    if port == 0 {
        return Err(format!("{label} 不能是 0"));
    }
    Ok(port)
}

fn parse_http_url(label: &str, raw: &str) -> Result<String, String> {
    let url = raw.trim();
    let rest = url
        .strip_prefix("https://")
        .or_else(|| url.strip_prefix("http://"))
        .ok_or_else(|| format!("{label} 只接受 http:// 或 https://"))?;
    let host = rest.split(['/', '?', '#']).next().unwrap_or("");
    if host.is_empty() || host.contains(' ') {
        return Err(format!("{label} 缺少主机名"));
    }
    Ok(url.to_string())
}

fn parse_image_repo(raw: &str) -> Result<String, String> {
    let repo = raw.trim();
    if repo.chars().any(char::is_whitespace)
        || repo.contains("://")
        || !repo.contains('/')
        || repo.starts_with('/')
        || repo.ends_with('/')
        || repo.contains("//")
    {
        return Err("POLARIS_IMAGE_REPO 必须是 registry/namespace/image，不能写成 URL".into());
    }
    Ok(repo.to_string())
}

fn parse_image_tag(raw: &str) -> Result<String, String> {
    let tag = raw.trim();
    let Some(first) = tag.chars().next() else {
        return Err("镜像标签不能为空".into());
    };
    let valid = tag.len() <= 128
        && (first.is_ascii_alphanumeric() || first == '_')
        && tag
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '_' | '.' | '-'));
    if !valid {
        return Err(format!("镜像标签不合法: {tag}"));
    }
    Ok(tag.to_string())
}

fn inclusive_range(start: u16, end: u16) -> Result<RangeInclusive<u16>, String> {
    if end < start {
        return Err(format!("主机端口扫描终点 {end} 小于起点 {start}"));
    }
    let span = u32::from(end) - u32::from(start) + 1;
    if span > HOST_SCAN_LIMIT {
        return Err(format!("主机端口扫描跨度 {span} 超过上限 {HOST_SCAN_LIMIT}"));
    }
    Ok(start..=end)
}

fn ensure_port_gap(mesh: u16, manual: u16) -> Result<(), String> {
    let gap = mesh.abs_diff(manual);
    if gap < PORT_GAP {
        return Err(format!(
            "设备网端口起点 {mesh} 与手工隧道端口起点 {manual} 相距 {gap}，至少要隔开 {PORT_GAP} 个端口"
        ));
    }
    Ok(())
}

pub fn account_authority_url(override_url: Option<&str>) -> Result<String, String> {
    match present(override_url) {
        Some(url) => parse_http_url("POLARIS_ACCOUNT_AUTHORITY_URL", url),
        None => parse_http_url("账号中心默认地址", &defaults().account_authority_url),
    }
}

pub fn account_authority_from_env() -> Result<String, String> {
    account_authority_url(read_env("POLARIS_ACCOUNT_AUTHORITY_URL")?.as_deref())
}

pub fn image_ref(repo: Option<&str>, tag: Option<&str>) -> Result<(String, String), String> {
    let repo = match present(repo) {
        Some(value) => parse_image_repo(value)?,
        None => parse_image_repo(&defaults().image_repo)?,
    };
    let tag = match present(tag) {
        Some(value) => parse_image_tag(value)?,
        None => parse_image_tag(&defaults().image_tag)?,
    };
    Ok((repo, tag))
}

pub fn image_ref_from_env() -> Result<(String, String), String> {
    image_ref(
        read_env("POLARIS_IMAGE_REPO")?.as_deref(),
        read_env("POLARIS_TAG")?.as_deref(),
    )
}

pub fn server_port(override_port: Option<&str>) -> Result<u16, String> {
    match present(override_port) {
        Some(value) => parse_port("POLARIS_PORT", value),
        None => require_port("默认服务端口", defaults().server_port),
    }
}

pub fn server_port_from_env() -> Result<u16, String> {
    server_port(read_env("POLARIS_PORT")?.as_deref())
}

pub fn host_port_scan(start: Option<&str>, end: Option<&str>) -> Result<RangeInclusive<u16>, String> {
    let start = present(start);
    let end = present(end);
    let (start, end) = match (start, end) {
        (None, None) => (
            require_port("默认主机扫描起点", defaults().host_port_start)?,
            require_port("默认主机扫描终点", defaults().host_port_end)?,
        ),
        (Some(start), Some(end)) => (
            parse_port("POLARIS_HOST_PORT_START", start)?,
            parse_port("POLARIS_HOST_PORT_END", end)?,
        ),
        _ => {
            return Err(
                "POLARIS_HOST_PORT_START 与 POLARIS_HOST_PORT_END 必须同时设置".into(),
            )
        }
    };
    inclusive_range(start, end)
}

pub fn host_port_scan_from_env() -> Result<RangeInclusive<u16>, String> {
    host_port_scan(
        read_env("POLARIS_HOST_PORT_START")?.as_deref(),
        read_env("POLARIS_HOST_PORT_END")?.as_deref(),
    )
}

pub fn mesh_port_base(override_port: Option<&str>) -> Result<u16, String> {
    let port = match present(override_port) {
        Some(value) => parse_port("POLARIS_MESH_PORT_BASE", value)?,
        None => require_port("默认设备网端口", defaults().mesh_port_base)?,
    };
    let manual = require_port("默认手工隧道端口", defaults().manual_tunnel_port_base)?;
    ensure_port_gap(port, manual)?;
    Ok(port)
}

pub fn mesh_port_base_from_env() -> Result<u16, String> {
    mesh_port_base(read_env("POLARIS_MESH_PORT_BASE")?.as_deref())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn repo_root() -> PathBuf {
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../..")
    }

    #[test]
    fn documented_profile_matches_deploy_json() {
        let defaults = defaults();
        assert_eq!(
            account_authority_url(None).unwrap(),
            defaults.account_authority_url
        );
        assert_eq!(
            image_ref(None, None).unwrap(),
            (defaults.image_repo.clone(), defaults.image_tag.clone())
        );
        assert_eq!(server_port(None).unwrap(), defaults.server_port);
        assert_eq!(
            host_port_scan(None, None).unwrap(),
            defaults.host_port_start..=defaults.host_port_end
        );
        assert_eq!(mesh_port_base(None).unwrap(), defaults.mesh_port_base);
        assert!(
            defaults
                .mesh_port_base
                .abs_diff(defaults.manual_tunnel_port_base)
                >= PORT_GAP
        );
        assert_ne!(
            defaults.desktop_update_endpoints,
            defaults.mobile_update_endpoints
        );
    }

    #[test]
    fn private_profile_replaces_each_switch_without_leaking_into_the_next_call() {
        let authority = account_authority_url(Some("https://accounts.example.com")).unwrap();
        let image = image_ref(Some("registry.example.com/org/polaris"), Some("2.9.0")).unwrap();
        let port = server_port(Some("18080")).unwrap();
        let scan = host_port_scan(Some("9000"), Some("9004")).unwrap();
        let mesh = mesh_port_base(Some("20000")).unwrap();

        assert_eq!(authority, "https://accounts.example.com");
        assert_eq!(image, ("registry.example.com/org/polaris".into(), "2.9.0".into()));
        assert_eq!(port, 18080);
        assert_eq!(scan, 9000..=9004);
        assert_eq!(mesh, 20000);

        assert_eq!(server_port(None).unwrap(), defaults().server_port);
        assert_eq!(
            account_authority_url(Some("   ")).unwrap(),
            defaults().account_authority_url
        );
    }

    #[test]
    fn invalid_values_are_rejected() {
        assert!(server_port(Some("0")).is_err());
        assert!(server_port(Some("abc")).is_err());
        assert!(server_port(Some("65536")).is_err());
        assert!(account_authority_url(Some("ftp://accounts.example.com")).is_err());
        assert!(account_authority_url(Some("https://")).is_err());
        assert!(image_ref(Some("https://ghcr.io/org/app"), None).is_err());
        assert!(image_ref(None, Some("bad tag")).is_err());
        assert!(host_port_scan(Some("9000"), None).is_err());
        assert!(host_port_scan(Some("9004"), Some("9000")).is_err());
        assert!(host_port_scan(Some("1"), Some("100")).is_err());
        assert!(mesh_port_base(Some("18620")).is_err());
        assert!(mesh_port_base(Some("18650")).is_err());
    }

    #[test]
    fn documented_zero_ports_and_bad_endpoints_are_rejected() {
        let mut file: DeployFile =
            serde_json::from_str(include_str!("../../../../config/deploy.json")).unwrap();
        assert!(validate_documented(&file).is_ok());
        file.host_port_start = 0;
        assert!(validate_documented(&file).is_err());
        file.host_port_start = 8484;
        file.mesh_port_base = 0;
        assert!(validate_documented(&file).is_err());
        file.mesh_port_base = 18800;
        file.manual_tunnel_port_base = 0;
        assert!(validate_documented(&file).is_err());
        file.manual_tunnel_port_base = 18620;
        file.mobile_update_endpoints = vec!["https://".into()];
        assert!(validate_documented(&file).is_err());
        file.mobile_update_endpoints.clear();
        assert!(validate_documented(&file).is_err());
    }

    #[test]
    fn packaged_files_follow_deploy_json() {
        let root = repo_root();
        let defaults = defaults();
        let tauri: serde_json::Value = serde_json::from_str(
            &std::fs::read_to_string(root.join("src-tauri/tauri.conf.json")).unwrap(),
        )
        .unwrap();
        let endpoints = tauri["plugins"]["updater"]["endpoints"]
            .as_array()
            .unwrap()
            .iter()
            .map(|value| value.as_str().unwrap().to_string())
            .collect::<Vec<_>>();
        assert_eq!(endpoints, defaults.desktop_update_endpoints);
        assert_eq!(
            tauri["build"]["devUrl"].as_str().unwrap(),
            format!("http://127.0.0.1:{}", defaults.dev_server_port)
        );

        let compose = std::fs::read_to_string(root.join("docker-compose.yml")).unwrap();
        assert!(compose.contains(&format!(
            "${{POLARIS_IMAGE_REPO:-{}}}",
            defaults.image_repo
        )));
        assert!(compose.contains(&format!("${{POLARIS_IMAGE_TAG:-{}}}", defaults.image_tag)));
        assert!(compose.contains(&format!("${{POLARIS_PORT:-{}}}", defaults.server_port)));

        let vite = std::fs::read_to_string(root.join("vite.config.ts")).unwrap();
        assert!(vite.contains(&format!("port: {}", defaults.dev_server_port)));

        let mobile = std::fs::read_to_string(root.join("mobile/src/lib/update.ts")).unwrap();
        assert!(mobile.contains("config/deploy.json"));
        assert!(!mobile.contains("llmwiki.cloud"));
    }
}
