//! Rust-side AI HTTP proxy.
//!
//! The WebView never receives API key material: every cloud call goes
//! through this module, which reads keys via `crate::secrets::get_key` and
//! never accepts a key from the frontend. Mirrors the FE adapters in
//! `src/ai/{openaiCompat,anthropic,gemini,grok,imagine,openaiImages}.ts`.

pub mod anthropic;
pub mod chat;
pub mod gemini;
pub mod images;
pub mod ollama;
pub mod openai_compat;
pub mod url_allowlist;

use std::io::{BufRead, BufReader, Read};
use std::time::Duration;

/// Non-streaming and list/test-connection requests.
pub const SHORT_TIMEOUT: Duration = Duration::from_secs(30);
/// Chat completions (streaming or not) — cloud models can be slow to start;
/// long chapter cleanup / import rewrites need headroom beyond a quick reply.
pub const CHAT_TIMEOUT: Duration = Duration::from_secs(240);
/// Image generation — routinely the slowest call.
pub const IMAGE_TIMEOUT: Duration = Duration::from_secs(180);
/// Ollama model pulls — multi-GB downloads over loopback, so this is
/// generous (mirrors the 600s used for the Ollama binary tarball download
/// in `src-tauri/src/ollama/install.rs`).
pub const PULL_TIMEOUT: Duration = Duration::from_secs(30 * 60);

/// Supported AI providers. Kept separate from the string ids used on the
/// wire so callers get a compile-time-checked match once parsed.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Provider {
    Ollama,
    Grok,
    OpenAi,
    Anthropic,
    Gemini,
    Custom,
    /// LM Studio's local OpenAI-compatible server (loopback only, no key).
    LmStudio,
}

impl Provider {
    pub fn parse(raw: &str) -> Result<Self, String> {
        match raw.trim().to_ascii_lowercase().as_str() {
            "ollama" => Ok(Provider::Ollama),
            "grok" => Ok(Provider::Grok),
            "openai" => Ok(Provider::OpenAi),
            "anthropic" => Ok(Provider::Anthropic),
            "gemini" => Ok(Provider::Gemini),
            "custom" => Ok(Provider::Custom),
            "lmstudio" => Ok(Provider::LmStudio),
            other => Err(format!(
                "Unknown AI provider '{other}'. Expected one of: ollama, grok, openai, anthropic, gemini, custom, lmstudio."
            )),
        }
    }

    /// Human-readable name for error messages.
    pub fn label(self) -> &'static str {
        match self {
            Provider::Ollama => "Ollama",
            Provider::Grok => "Grok",
            Provider::OpenAi => "OpenAI",
            Provider::Anthropic => "Anthropic",
            Provider::Gemini => "Gemini",
            Provider::Custom => "Custom",
            Provider::LmStudio => "LM Studio",
        }
    }

    /// Secret Service / secrets.json account id for this provider. Ollama
    /// is local-only and never reads a key — `require_key` is never called
    /// for it — but the id is kept for symmetry with the other providers.
    pub fn secret_id(self) -> &'static str {
        match self {
            Provider::Ollama => "ollama",
            Provider::Grok => "grok",
            Provider::OpenAi => "openai",
            Provider::Anthropic => "anthropic",
            Provider::Gemini => "gemini",
            Provider::Custom => "custom",
            Provider::LmStudio => "lmstudio",
        }
    }
}

/// Chat request options shared by every provider adapter. `prompt` is kept
/// as a separate argument on each provider function (mirrors `CallAiInput`
/// on the FE side, where `prompt`/`system` are top-level and the rest is
/// nested under `options`).
#[derive(Debug, Clone, Default)]
pub struct ChatOptions {
    pub system: Option<String>,
    pub temperature: Option<f64>,
    pub max_tokens: Option<u32>,
    pub stream: bool,
    /// Ollama only. When true, `/api/chat` sends `"format": "json"`.
    pub json_format: bool,
}

/// Read an API key for `provider`, mapping "not configured" into a friendly
/// error consistent with the FE adapters' messaging.
pub fn require_key(provider: Provider) -> Result<String, String> {
    let key = crate::secrets::get_key(provider.secret_id())?;
    key.filter(|k| !k.is_empty()).ok_or_else(|| {
        format!(
            "No {} API key. Add one in Settings → AI & Models.",
            provider.label()
        )
    })
}

/// Turn a `ureq::Error` into a readable message, including any response
/// body (truncated) for HTTP status errors — mirrors the FE pattern of
/// reading `res.text()` on `!res.ok`.
pub fn describe_http_error(context: &str, err: ureq::Error) -> String {
    match err {
        ureq::Error::Status(code, response) => {
            let body = response.into_string().unwrap_or_default();
            let detail = body.trim();
            if detail.is_empty() {
                format!("{context} failed: HTTP {code}")
            } else {
                format!(
                    "{context} failed: HTTP {code} — {}",
                    truncate_chars(detail, 200)
                )
            }
        }
        ureq::Error::Transport(t) => format!("{context} failed: {t}"),
    }
}

/// Read a `ureq::Response` body and parse it as JSON. `ureq`'s `into_json`
/// requires its `json` cargo feature, which this crate doesn't enable (we
/// already depend on `serde_json` directly), so we read-then-parse instead.
pub fn parse_json_response(
    response: ureq::Response,
    context: &str,
) -> Result<serde_json::Value, String> {
    let body = response
        .into_string()
        .map_err(|e| format!("{context}: failed to read response body: {e}"))?;
    serde_json::from_str(&body).map_err(|e| format!("{context}: failed to parse response: {e}"))
}

pub fn truncate_chars(s: &str, max: usize) -> String {
    if s.chars().count() <= max {
        s.to_string()
    } else {
        let mut out: String = s.chars().take(max).collect();
        out.push('…');
        out
    }
}

/// How a streamed SSE chunk combines with the running "full text" reported
/// to the caller. OpenAI/Anthropic emit incremental deltas; Gemini
/// sometimes resends the whole-so-far text in each event.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FoldMode {
    Append,
    CumulativeOrAppend,
}

/// Read a Server-Sent-Events body line-by-line, extracting a text chunk
/// from each `data:` payload via `extract` and folding it into a running
/// "full text" that is reported (cumulative) to `on_token` after every
/// update. Shared by the OpenAI-compat, Anthropic, and Gemini streaming
/// adapters so each provider module only has to supply its own JSON
/// shape/parsing.
pub fn read_sse_stream<R: Read>(
    reader: R,
    fold_mode: FoldMode,
    mut extract: impl FnMut(&str) -> Option<String>,
    mut on_token: Option<&mut dyn FnMut(&str)>,
) -> Result<String, String> {
    let buffered = BufReader::new(reader);
    let mut full = String::new();

    for line in buffered.lines() {
        let line = line.map_err(|e| format!("Stream read failed: {e}"))?;
        let trimmed = line.trim();
        if !trimmed.starts_with("data:") {
            continue;
        }
        let payload = trimmed["data:".len()..].trim();
        if payload.is_empty() || payload == "[DONE]" {
            continue;
        }
        let Some(piece) = extract(payload) else {
            continue;
        };
        if piece.is_empty() {
            continue;
        }
        match fold_mode {
            FoldMode::Append => full.push_str(&piece),
            FoldMode::CumulativeOrAppend => {
                if piece.starts_with(full.as_str()) {
                    full = piece;
                } else {
                    full.push_str(&piece);
                }
            }
        }
        if let Some(cb) = on_token.as_deref_mut() {
            cb(&full);
        }
    }

    Ok(full)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn provider_parse_accepts_known_ids_case_insensitively() {
        assert_eq!(Provider::parse("ollama").unwrap(), Provider::Ollama);
        assert_eq!(Provider::parse("Ollama").unwrap(), Provider::Ollama);
        assert_eq!(Provider::parse("grok").unwrap(), Provider::Grok);
        assert_eq!(Provider::parse("OpenAI").unwrap(), Provider::OpenAi);
        assert_eq!(Provider::parse(" Anthropic ").unwrap(), Provider::Anthropic);
        assert_eq!(Provider::parse("GEMINI").unwrap(), Provider::Gemini);
        assert_eq!(Provider::parse("custom").unwrap(), Provider::Custom);
    }

    #[test]
    fn provider_parse_rejects_unknown_ids() {
        let err = Provider::parse("bogus").unwrap_err();
        assert!(err.contains("bogus"));
    }

    #[test]
    fn provider_secret_ids_match_wire_ids() {
        assert_eq!(Provider::Ollama.secret_id(), "ollama");
        assert_eq!(Provider::Grok.secret_id(), "grok");
        assert_eq!(Provider::OpenAi.secret_id(), "openai");
        assert_eq!(Provider::Anthropic.secret_id(), "anthropic");
        assert_eq!(Provider::Gemini.secret_id(), "gemini");
        assert_eq!(Provider::Custom.secret_id(), "custom");
    }

    #[test]
    fn read_sse_stream_appends_deltas() {
        let body = "data: {\"v\":\"Hel\"}\n\
                     data: {\"v\":\"lo\"}\n\
                     data: [DONE]\n";
        let mut tokens = Vec::new();
        let full = read_sse_stream(
            body.as_bytes(),
            FoldMode::Append,
            |payload| {
                let v: serde_json::Value = serde_json::from_str(payload).ok()?;
                v.get("v")?.as_str().map(|s| s.to_string())
            },
            Some(&mut |t: &str| tokens.push(t.to_string())),
        )
        .unwrap();
        assert_eq!(full, "Hello");
        assert_eq!(tokens, vec!["Hel".to_string(), "Hello".to_string()]);
    }

    #[test]
    fn read_sse_stream_cumulative_or_append_prefers_longer_cumulative() {
        let body = "data: {\"v\":\"Hel\"}\n\
                     data: {\"v\":\"Hello\"}\n\
                     data: {\"v\":\" world\"}\n";
        let full = read_sse_stream(
            body.as_bytes(),
            FoldMode::CumulativeOrAppend,
            |payload| {
                let v: serde_json::Value = serde_json::from_str(payload).ok()?;
                v.get("v")?.as_str().map(|s| s.to_string())
            },
            None,
        )
        .unwrap();
        // "Hello" starts with "Hel" so it replaces; " world" doesn't start
        // with "Hello" so it's appended.
        assert_eq!(full, "Hello world");
    }

    #[test]
    fn read_sse_stream_ignores_non_data_lines() {
        let body = ": heartbeat\n\
                     event: message\n\
                     data: {\"v\":\"hi\"}\n\
                     \n";
        let full = read_sse_stream(
            body.as_bytes(),
            FoldMode::Append,
            |payload| {
                let v: serde_json::Value = serde_json::from_str(payload).ok()?;
                v.get("v")?.as_str().map(|s| s.to_string())
            },
            None,
        )
        .unwrap();
        assert_eq!(full, "hi");
    }
}
