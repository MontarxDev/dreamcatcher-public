//! URL / endpoint allowlists for the Rust AI proxy.
//!
//! Mirrors `src/domain/security/urlAllowlist.ts` so the WebView and the
//! Rust-side HTTP proxy agree about which hosts/schemes are trusted. The
//! proxy is the only place that ever sees API keys, so these checks are the
//! last line of defense against a compromised/careless caller pointing a
//! "custom" base URL at an arbitrary host (SSRF / key exfiltration).
//!
//! SEC-001: Custom OpenAI-compat bases must be https to a built-in vendor
//! host (or an exact-match entry from the user-managed trusted-hosts list),
//! or http(s) to loopback for local proxies. IP literals, `.local`, and
//! cloud-metadata / private ranges are rejected. Authorization must never
//! be sent over plain `http://` (see `openai_compat`).

use std::net::IpAddr;
use url::{Host, Url};

/// Well-known OpenAI-compatible API hosts. Exact hostname match (ASCII
/// case-insensitive). Azure OpenAI uses the `.openai.azure.com` suffix.
pub const BUILTIN_CLOUD_HOSTS: &[&str] = &[
    "api.openai.com",
    "api.x.ai",
    "openrouter.ai",
    "api.openrouter.ai",
    "api.together.xyz",
    "api.together.ai",
    "api.fireworks.ai",
    "api.groq.com",
    "api.deepinfra.com",
    "api.mistral.ai",
    "api.perplexity.ai",
    "api.deepseek.com",
    "api.cerebras.ai",
];

const AZURE_OPENAI_SUFFIX: &str = ".openai.azure.com";

/// True when hostname is loopback (IPv4 / IPv6 / localhost).
pub fn is_loopback_hostname(hostname: &str) -> bool {
    let trimmed = hostname.trim().to_ascii_lowercase();
    let stripped = trimmed
        .strip_prefix('[')
        .and_then(|s| s.strip_suffix(']'))
        .unwrap_or(&trimmed);
    matches!(stripped, "localhost" | "127.0.0.1" | "::1" | "0.0.0.0")
}

/// Normalize a hostname for allowlist comparison (lowercase, strip brackets).
pub fn normalize_hostname(hostname: &str) -> String {
    let trimmed = hostname.trim().to_ascii_lowercase();
    trimmed
        .strip_prefix('[')
        .and_then(|s| s.strip_suffix(']'))
        .unwrap_or(&trimmed)
        .to_string()
}

/// True when `host` is a built-in vendor host (exact) or Azure OpenAI suffix.
pub fn is_builtin_cloud_host(hostname: &str) -> bool {
    let h = normalize_hostname(hostname);
    if BUILTIN_CLOUD_HOSTS.iter().any(|b| *b == h) {
        return true;
    }
    // Azure: `{resource}.openai.azure.com` — require a non-empty resource label.
    if h.len() > AZURE_OPENAI_SUFFIX.len() && h.ends_with(AZURE_OPENAI_SUFFIX) {
        let resource = &h[..h.len() - AZURE_OPENAI_SUFFIX.len()];
        return !resource.is_empty()
            && !resource.contains('.')
            && resource
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '-');
    }
    false
}

/// True when `host` appears (exact, case-insensitive) in `extra_hosts`.
pub fn is_extra_allowed_host(hostname: &str, extra_hosts: &[&str]) -> bool {
    let h = normalize_hostname(hostname);
    if h.is_empty() {
        return false;
    }
    extra_hosts.iter().any(|e| normalize_hostname(e) == h)
}

/// IP literal, `.local`, link-local / metadata / private ranges — never safe
/// as a Custom cloud base (loopback is handled separately before this runs).
pub fn is_blocked_cloud_hostname(hostname: &str) -> bool {
    let normalized = normalize_hostname(hostname);
    // A single trailing dot is the same DNS name ("evil.local." == "evil.local").
    let h = normalized.strip_suffix('.').unwrap_or(&normalized);
    if h.is_empty() {
        return true;
    }
    if h == "metadata.google.internal" || h.ends_with(".local") {
        return true;
    }
    // Any IP literal is blocked for cloud bases (loopback checked earlier).
    if let Ok(ip) = h.parse::<IpAddr>() {
        return match ip {
            IpAddr::V4(v4) => {
                let o = v4.octets();
                // Always block non-loopback IPs here; callers allow loopback first.
                !matches!(o, [127, _, _, _] | [0, 0, 0, 0])
            }
            IpAddr::V6(v6) => !v6.is_loopback(),
        };
    }
    // Also treat dotted-decimal / bare IPv6 that failed parse? Already handled.
    // Reject hosts that look like IPv4 even if parse failed oddly — covered by parse.
    false
}

/// One Trusted custom hosts entry → its canonical exact hostname, or `None`
/// when SEC-001 drops it: IP literals of any form (LAN, link-local
/// 169.254.x.x, IPv6, numeric/hex shorthands), loopback (always allowed
/// without an entry), `.local`, cloud metadata, anything with a scheme /
/// port / path / credentials, wildcards, or otherwise invalid. IDN is
/// returned in punycode, the form `Url::host_str` compares against.
///
/// Mirrors `sanitizeTrustedHosts` in `src/domain/security/urlAllowlist.ts`.
pub fn trusted_host_entry(entry: &str) -> Option<String> {
    let lower = entry.trim().to_ascii_lowercase();
    if lower.is_empty() || lower.chars().any(char::is_whitespace) || lower.contains('*') {
        return None;
    }
    let bare = lower
        .strip_prefix('[')
        .and_then(|s| s.strip_suffix(']'))
        .unwrap_or(&lower);
    // ':' is either IPv6 (always dropped) or a scheme / port.
    if bare.contains([':', '/', '@', '?', '#', '\\']) {
        return None;
    }
    let url = Url::parse(&format!("https://{bare}/")).ok()?;
    match url.host()? {
        Host::Domain(d) => {
            let no_dot = d.strip_suffix('.').unwrap_or(d);
            if no_dot.is_empty()
                || no_dot == "localhost"
                || no_dot.ends_with(".local")
                || no_dot == "metadata.google.internal"
                || is_blocked_cloud_hostname(d)
            {
                return None;
            }
            Some(d.to_string())
        }
        Host::Ipv4(_) | Host::Ipv6(_) => None,
    }
}

/// Sanitize a whole Trusted custom hosts list (order kept, duplicates removed).
pub fn sanitize_trusted_hosts<S: AsRef<str>>(entries: &[S]) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for e in entries {
        if let Some(h) = trusted_host_entry(e.as_ref()) {
            if !out.contains(&h) {
                out.push(h);
            }
        }
    }
    out
}

/// Ollama base URL must be http(s) to loopback only.
///
/// Enforced by `crate::ai::ollama` before every chat/list-models/pull
/// request the Rust proxy makes to a local Ollama daemon — mirrors
/// `isAllowedOllamaBaseUrl` in `src/domain/security/urlAllowlist.ts` so
/// both layers can never silently drift apart.
pub fn is_allowed_ollama_base_url(raw: &str) -> bool {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return false;
    }
    let url = match Url::parse(trimmed) {
        Ok(u) => u,
        Err(_) => return false,
    };
    if url.scheme() != "http" && url.scheme() != "https" {
        return false;
    }
    if !url.username().is_empty() || url.password().is_some() {
        return false;
    }
    match url.host_str() {
        Some(host) => is_loopback_hostname(host),
        None => false,
    }
}

/// Custom OpenAI-compatible endpoints (SEC-001).
///
/// Allowed when:
/// - scheme is `https` and host is built-in, or exact-match in `extra_hosts`,
///   or loopback; OR
/// - scheme is `http` and host is loopback (local proxies only).
///
/// Always rejects credentials-in-URL, non-http(s) schemes, IP literals
/// (except loopback forms), `.local`, and metadata hostnames.
///
/// Callers that attach an API key must still refuse to send `Authorization`
/// over plain `http://` (see `openai_compat`).
///
/// Test-only convenience (no trusted extras). Since SEC-001 (f7f1cff) the
/// proxy enforces this policy via [`is_allowed_cloud_base_url_with_extras`]
/// in `openai_compat` (user-managed trusted hosts); the unit tests below use
/// this wrapper to pin the built-in policy.
#[cfg(test)]
pub fn is_allowed_cloud_base_url(raw: &str) -> bool {
    is_allowed_cloud_base_url_with_extras(raw, &[])
}

pub fn is_allowed_cloud_base_url_with_extras(raw: &str, extra_hosts: &[&str]) -> bool {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return false;
    }
    let url = match Url::parse(trimmed) {
        Ok(u) => u,
        Err(_) => return false,
    };
    if !url.username().is_empty() || url.password().is_some() {
        return false;
    }
    let host = match url.host_str() {
        Some(h) => h,
        None => return false,
    };

    if is_loopback_hostname(host) {
        return url.scheme() == "http" || url.scheme() == "https";
    }

    // Non-loopback: https only; never IP / .local / metadata.
    if url.scheme() != "https" {
        return false;
    }
    if is_blocked_cloud_hostname(host) {
        return false;
    }
    if is_builtin_cloud_host(host) {
        return true;
    }
    // Apply the same Trusted custom hosts rule as the Settings UI, so a dirty
    // list from an older build (or a careless caller) grants nothing extra.
    let trusted = sanitize_trusted_hosts(extra_hosts);
    let trusted_refs: Vec<&str> = trusted.iter().map(String::as_str).collect();
    is_extra_allowed_host(host, &trusted_refs)
}

/// Human-readable rejection hint for Custom base URL validation errors.
pub fn cloud_base_url_error_message() -> &'static str {
    "Custom API base URL must be https:// to an allowlisted host \
     (OpenAI, OpenRouter, Together, Fireworks, Groq, …), an exact host \
     from Settings → AI → Trusted custom hosts, or http://127.0.0.1 / \
     localhost for local proxies. IP literals, .local, and metadata hosts \
     are blocked. API keys are never sent over http://."
}

/// Image / media URLs safe to hand back to the WebView as a data URL.
/// Allows `data:image/*;base64,...` and `blob:`; rejects http(s), file:,
/// javascript:, etc. The Rust proxy always constructs `data:image/...`
/// URLs itself, but this stays available (and unit-tested) so callers can
/// double-check anything before it reaches the WebView.
#[allow(dead_code)]
pub fn is_safe_image_src(raw: Option<&str>) -> bool {
    let s = match raw {
        Some(s) => s.trim(),
        None => return false,
    };
    if s.is_empty() {
        return false;
    }
    let lower = s.to_ascii_lowercase();
    if lower.starts_with("blob:") {
        return true;
    }
    if let Some(rest) = lower.strip_prefix("data:image/") {
        if let Some(semicolon) = rest.find(';') {
            let subtype = &rest[..semicolon];
            let after = &rest[semicolon..];
            let subtype_ok = !subtype.is_empty()
                && subtype
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '+' | '-'));
            return subtype_ok && after.starts_with(";base64,");
        }
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn loopback_hostname_accepts_localhost_forms() {
        assert!(is_loopback_hostname("localhost"));
        assert!(is_loopback_hostname("127.0.0.1"));
        assert!(is_loopback_hostname("::1"));
        assert!(is_loopback_hostname("[::1]"));
    }

    #[test]
    fn loopback_hostname_rejects_lan_and_public_hosts() {
        assert!(!is_loopback_hostname("192.168.1.1"));
        assert!(!is_loopback_hostname("ollama.example.com"));
        assert!(!is_loopback_hostname("169.254.169.254"));
    }

    #[test]
    fn ollama_base_url_allows_loopback_http_and_https() {
        assert!(is_allowed_ollama_base_url("http://127.0.0.1:11434"));
        assert!(is_allowed_ollama_base_url("http://localhost:11434/"));
        assert!(is_allowed_ollama_base_url("https://127.0.0.1:11434"));
    }

    #[test]
    fn ollama_base_url_rejects_remote_credentialed_or_bad_schemes() {
        assert!(!is_allowed_ollama_base_url("http://192.168.0.5:11434"));
        assert!(!is_allowed_ollama_base_url("https://evil.example/api"));
        assert!(!is_allowed_ollama_base_url(
            "http://user:pass@127.0.0.1:11434"
        ));
        assert!(!is_allowed_ollama_base_url("file:///etc/passwd"));
        assert!(!is_allowed_ollama_base_url("not a url"));
    }

    #[test]
    fn cloud_base_url_allows_builtin_https_and_loopback_http() {
        assert!(is_allowed_cloud_base_url("https://api.openai.com/v1"));
        assert!(is_allowed_cloud_base_url("https://api.x.ai/v1"));
        assert!(is_allowed_cloud_base_url("https://openrouter.ai/api/v1"));
        assert!(is_allowed_cloud_base_url("https://api.together.xyz/v1"));
        assert!(is_allowed_cloud_base_url(
            "https://api.fireworks.ai/inference/v1"
        ));
        assert!(is_allowed_cloud_base_url("https://api.groq.com/openai/v1"));
        assert!(is_allowed_cloud_base_url(
            "https://my-resource.openai.azure.com/openai/deployments/x"
        ));
        assert!(is_allowed_cloud_base_url("http://127.0.0.1:8080/v1"));
        assert!(is_allowed_cloud_base_url("http://localhost:8080/v1"));
        assert!(is_allowed_cloud_base_url("https://localhost:8443/v1"));
    }

    #[test]
    fn cloud_base_url_rejects_arbitrary_https_evil_host() {
        assert!(!is_allowed_cloud_base_url("https://evil.example/v1"));
        assert!(!is_allowed_cloud_base_url("https://attacker.test/steal"));
        assert!(!is_allowed_cloud_base_url("http://api.openai.com/v1"));
        assert!(!is_allowed_cloud_base_url(
            "https://user:pass@api.openai.com"
        ));
        assert!(!is_allowed_cloud_base_url("https://user:pass@evil.test"));
    }

    #[test]
    fn cloud_base_url_rejects_ip_literals_metadata_and_local() {
        assert!(!is_allowed_cloud_base_url("https://169.254.169.254/latest"));
        assert!(!is_allowed_cloud_base_url("http://169.254.169.254/"));
        assert!(!is_allowed_cloud_base_url("https://192.168.1.10/v1"));
        assert!(!is_allowed_cloud_base_url("https://10.0.0.5/v1"));
        assert!(!is_allowed_cloud_base_url("https://evil.local/v1"));
        assert!(!is_allowed_cloud_base_url(
            "https://metadata.google.internal/computeMetadata/v1"
        ));
    }

    #[test]
    fn cloud_base_url_allows_exact_extra_hosts_only() {
        assert!(is_allowed_cloud_base_url_with_extras(
            "https://llm.mycompany.com/v1",
            &["llm.mycompany.com"]
        ));
        // Suffix / parent tricks must not work.
        assert!(!is_allowed_cloud_base_url_with_extras(
            "https://evil.llm.mycompany.com/v1",
            &["llm.mycompany.com"]
        ));
        assert!(!is_allowed_cloud_base_url_with_extras(
            "https://llm.mycompany.com.evil.test/v1",
            &["llm.mycompany.com"]
        ));
        // Extra list cannot whitelist blocked host shapes.
        assert!(!is_allowed_cloud_base_url_with_extras(
            "https://169.254.169.254/",
            &["169.254.169.254"]
        ));
        assert!(!is_allowed_cloud_base_url_with_extras(
            "https://proxy.local/v1",
            &["proxy.local"]
        ));
        // http to non-loopback still rejected even if extra-listed.
        assert!(!is_allowed_cloud_base_url_with_extras(
            "http://llm.mycompany.com/v1",
            &["llm.mycompany.com"]
        ));
    }

    #[test]
    fn trusted_hosts_keep_exact_hostnames_and_drop_ip_and_local() {
        // Same case as QA SEC-001-store-clean-ip-local on the WebView side.
        let kept = sanitize_trusted_hosts(&[
            "evil.local".to_string(),
            "169.254.169.254".to_string(),
            "ok.example.com".to_string(),
        ]);
        assert_eq!(kept, vec!["ok.example.com".to_string()]);
    }

    #[test]
    fn trusted_hosts_drop_every_blocked_or_malformed_shape() {
        for entry in [
            "10.0.0.5",
            "192.168.1.10",
            "8.8.8.8",
            "[fe80::1]",
            "fd00::1",
            "0xa9fea9fe",
            "2852039166",
            "169.254",
            "localhost",
            "127.0.0.1",
            "[::1]",
            "metadata.google.internal",
            "evil.local.",
            "https://llm.acme.io/v1",
            "llm.acme.io:8443",
            "llm.acme.io/v1",
            "user@llm.acme.io",
            "*.acme.io",
            "two words.com",
            "",
            "   ",
        ] {
            assert_eq!(trusted_host_entry(entry), None, "{entry:?} must be dropped");
        }
    }

    #[test]
    fn trusted_hosts_normalize_dedupe_and_punycode() {
        let kept = sanitize_trusted_hosts(&[
            "  LLM.MyCompany.com ".to_string(),
            "llm.mycompany.com".to_string(),
            "gateway".to_string(),
            "bücher.example".to_string(),
        ]);
        assert_eq!(
            kept,
            vec![
                "llm.mycompany.com".to_string(),
                "gateway".to_string(),
                "xn--bcher-kva.example".to_string(),
            ]
        );
    }

    #[test]
    fn trailing_dot_cannot_smuggle_local_or_metadata() {
        assert!(!is_allowed_cloud_base_url_with_extras(
            "https://evil.local./v1",
            &["evil.local."]
        ));
        assert!(!is_allowed_cloud_base_url_with_extras(
            "https://metadata.google.internal./x",
            &["metadata.google.internal."]
        ));
    }

    #[test]
    fn extras_are_sanitized_before_matching() {
        // Dirty lists from older builds still only grant the clean entries.
        let extras = ["169.254.169.254", "evil.local", "OK.Example.com"];
        assert!(is_allowed_cloud_base_url_with_extras(
            "https://ok.example.com/v1",
            &extras
        ));
        assert!(!is_allowed_cloud_base_url_with_extras(
            "https://169.254.169.254/latest",
            &extras
        ));
        // Loopback still works with no entry at all (local LLM proxies).
        assert!(is_allowed_cloud_base_url_with_extras(
            "http://127.0.0.1:1234/v1",
            &[]
        ));
        assert!(is_allowed_cloud_base_url_with_extras(
            "http://localhost:8080/v1",
            &[]
        ));
    }

    #[test]
    fn azure_suffix_requires_single_resource_label() {
        assert!(is_builtin_cloud_host("contoso.openai.azure.com"));
        assert!(!is_builtin_cloud_host("openai.azure.com"));
        assert!(!is_builtin_cloud_host("evil.contoso.openai.azure.com"));
    }

    #[test]
    fn image_src_allows_data_image_and_blob() {
        assert!(is_safe_image_src(Some(
            "data:image/png;base64,iVBORw0KGgo="
        )));
        assert!(is_safe_image_src(Some("data:image/jpeg;base64,/9j/")));
        assert!(is_safe_image_src(Some("blob:http://localhost/abc")));
    }

    #[test]
    fn image_src_rejects_remote_file_and_javascript() {
        assert!(!is_safe_image_src(Some("https://evil.example/x.png")));
        assert!(!is_safe_image_src(Some("http://127.0.0.1/x.png")));
        assert!(!is_safe_image_src(Some("file:///home/user/secrets.json")));
        assert!(!is_safe_image_src(Some("javascript:alert(1)")));
        assert!(!is_safe_image_src(Some(
            "data:text/html;base64,PHNjcmlwdD4="
        )));
        assert!(!is_safe_image_src(None));
        assert!(!is_safe_image_src(Some("")));
    }
}
