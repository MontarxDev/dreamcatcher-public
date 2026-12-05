//! Detect Ollama binary, systemd unit, HTTP health, and local models.

use super::allowlist::{BINARY_CANDIDATES, OLLAMA_BASE_URL, PKEXEC};
use serde::Serialize;
use std::path::Path;
use std::time::Duration;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct OllamaDetectResult {
    pub binary_path: Option<String>,
    pub version: Option<String>,
    /// `"active" | "inactive" | "failed" | "not_found" | "unknown"`
    pub systemd_unit: String,
    pub http_up: bool,
    pub base_url: String,
    pub models: Vec<String>,
    pub can_elevate: bool,
    pub arch_supported: bool,
}

pub fn detect() -> OllamaDetectResult {
    let binary_path = find_binary();
    let version = binary_path.as_ref().and_then(|p| read_version(p));
    let systemd_unit = probe_systemd_unit();
    let base_url = OLLAMA_BASE_URL.to_string();
    let (http_up, models) = probe_http(&base_url);
    let can_elevate = Path::new(PKEXEC).is_file();
    let arch_supported = super::allowlist::host_arch().is_ok();

    OllamaDetectResult {
        binary_path,
        version,
        systemd_unit,
        http_up,
        base_url,
        models,
        can_elevate,
        arch_supported,
    }
}

fn find_binary() -> Option<String> {
    for candidate in BINARY_CANDIDATES {
        if Path::new(candidate).is_file() {
            return Some((*candidate).to_string());
        }
    }
    // Fixed last-resort candidates under common user prefixes (still not FE shell).
    if let Some(home) = dirs::home_dir() {
        let user_local = home.join(".local/bin/ollama");
        if user_local.is_file() {
            return Some(user_local.display().to_string());
        }
    }
    None
}

fn read_version(binary: &str) -> Option<String> {
    let output = crate::host_command::host_command(binary).arg("-v").output().ok()?;
    if !output.status.success() {
        // Some builds use `version` subcommand
        let output2 = crate::host_command::host_command(binary).arg("--version").output().ok()?;
        if !output2.status.success() {
            return None;
        }
        return normalize_version(&String::from_utf8_lossy(&output2.stdout));
    }
    normalize_version(&String::from_utf8_lossy(&output.stdout))
        .or_else(|| normalize_version(&String::from_utf8_lossy(&output.stderr)))
}

fn normalize_version(raw: &str) -> Option<String> {
    let t = raw.trim();
    if t.is_empty() {
        return None;
    }
    // "ollama version is 0.5.7" or "0.5.7"
    let line = t.lines().next()?.trim();
    if line.is_empty() {
        return None;
    }
    Some(line.chars().take(80).collect())
}

fn probe_systemd_unit() -> String {
    if !Path::new(super::allowlist::SYSTEMCTL).is_file() {
        return "unknown".into();
    }
    // LoadState: loaded | not-found | …
    let load = systemctl_show("LoadState").unwrap_or_default();
    if load == "not-found" {
        return "not_found".into();
    }
    if load.is_empty() && unit_not_found_via_list() {
        return "not_found".into();
    }
    let active = systemctl_show("ActiveState")
        .or_else(systemctl_is_active)
        .unwrap_or_else(|| "unknown".into());
    match active.as_str() {
        "active" => "active".into(),
        "inactive" | "deactivating" | "activating" | "reloading" => "inactive".into(),
        "failed" => "failed".into(),
        other if other.is_empty() && unit_not_found_via_list() => "not_found".into(),
        _ => "unknown".into(),
    }
}

fn systemctl_show(prop: &str) -> Option<String> {
    let output = crate::host_command::host_command(super::allowlist::SYSTEMCTL)
        .args(["show", "ollama", "-p", prop, "--value"])
        .output()
        .ok()?;
    let s = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if s.is_empty() {
        None
    } else {
        Some(s)
    }
}

fn systemctl_is_active() -> Option<String> {
    let output = crate::host_command::host_command(super::allowlist::SYSTEMCTL)
        .args(["is-active", "ollama"])
        .output()
        .ok()?;
    Some(String::from_utf8_lossy(&output.stdout).trim().to_string())
}

fn unit_not_found_via_list() -> bool {
    let output = crate::host_command::host_command(super::allowlist::SYSTEMCTL)
        .args(["list-unit-files", "ollama.service", "--no-legend"])
        .output();
    match output {
        Ok(o) => {
            let text = String::from_utf8_lossy(&o.stdout);
            text.trim().is_empty() || text.contains("0 unit files listed")
        }
        Err(_) => true,
    }
}

fn probe_http(base_url: &str) -> (bool, Vec<String>) {
    let url = format!("{}/api/tags", base_url.trim_end_matches('/'));
    match ureq::get(&url).timeout(Duration::from_secs(2)).call() {
        Ok(resp) if (200..300).contains(&resp.status()) => {
            let models = parse_tags_body(resp.into_string().unwrap_or_default());
            (true, models)
        }
        _ => (false, vec![]),
    }
}

/// Pure parse helper for /api/tags JSON.
pub fn parse_tags_body(body: String) -> Vec<String> {
    let Ok(v) = serde_json::from_str::<serde_json::Value>(&body) else {
        return vec![];
    };
    let Some(arr) = v.get("models").and_then(|m| m.as_array()) else {
        return vec![];
    };
    arr.iter()
        .filter_map(|m| {
            m.get("name")
                .and_then(|n| n.as_str())
                .map(|s| s.to_string())
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_tags_extracts_names() {
        let body = r#"{"models":[{"name":"llama3.2:3b"},{"name":"mistral:7b"}]}"#;
        let models = parse_tags_body(body.into());
        assert_eq!(models, vec!["llama3.2:3b", "mistral:7b"]);
    }

    #[test]
    fn parse_tags_empty_on_junk() {
        assert!(parse_tags_body("not json".into()).is_empty());
        assert!(parse_tags_body("{}".into()).is_empty());
    }
}
