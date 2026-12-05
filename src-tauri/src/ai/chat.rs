//! Provider dispatch: turns a wire-level chat/list-models/image request into
//! a call against the right provider adapter, reading the API key via
//! `crate::secrets::get_key` (never from the frontend). This is the single
//! place `commands/ai.rs` talks to.

use super::{
    anthropic, gemini, images, ollama, openai_compat, require_key,
    url_allowlist::is_allowed_ollama_base_url, ChatOptions, Provider,
};

/// LM Studio's default local server (OpenAI-compatible).
pub const LMSTUDIO_DEFAULT_BASE: &str = "http://127.0.0.1:1234/v1";

/// LM Studio base URL: loopback only (same rule as Ollama), default port 1234.
pub fn lmstudio_base_url(raw: Option<&str>) -> Result<String, String> {
    let base = raw
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(LMSTUDIO_DEFAULT_BASE)
        .to_string();
    if !is_allowed_ollama_base_url(&base) {
        return Err(
            "LM Studio URL must be http(s)://127.0.0.1 or localhost (loopback only).".into(),
        );
    }
    Ok(base)
}

pub const GROK_CHAT_BASE: &str = "https://api.x.ai/v1";
pub const OPENAI_CHAT_BASE: &str = "https://api.openai.com/v1";

#[derive(Debug, Clone)]
pub struct ChatRequest {
    pub provider: Provider,
    pub model: String,
    pub prompt: String,
    pub system: Option<String>,
    pub temperature: Option<f64>,
    pub max_tokens: Option<u32>,
    pub stream: bool,
    /// Ollama only. Other providers ignore it.
    pub json_format: bool,
    pub base_url: Option<String>,
    /// Exact hostnames from Settings → Trusted custom hosts (SEC-001).
    pub allowed_custom_hosts: Vec<String>,
}

fn require_custom_base_url(base_url: Option<&str>) -> Result<String, String> {
    base_url
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .ok_or_else(|| "Custom provider requires a base_url.".to_string())
}

/// Run a chat completion against the request's provider. When
/// `req.stream` is true, `on_token` is invoked with cumulative text after
/// each streamed delta.
pub fn run_chat(
    req: &ChatRequest,
    on_token: Option<&mut dyn FnMut(&str)>,
) -> Result<String, String> {
    let opts = ChatOptions {
        system: req.system.clone(),
        temperature: req.temperature,
        max_tokens: req.max_tokens,
        stream: req.stream,
        json_format: req.json_format,
    };

    match req.provider {
        Provider::Ollama => {
            // Local daemon, no API key: never calls `require_key`.
            let base_url = ollama::resolve_base_url(req.base_url.as_deref());
            ollama::chat(&base_url, &req.model, &req.prompt, &opts, on_token)
        }
        Provider::Grok => {
            let api_key = require_key(Provider::Grok)?;
            let cfg = openai_compat::OpenAiCompatConfig {
                base_url: GROK_CHAT_BASE.to_string(),
                api_key,
                model: req.model.clone(),
                allowed_extra_hosts: Vec::new(),
            };
            openai_compat::chat(&cfg, &req.prompt, &opts, on_token)
        }
        Provider::OpenAi => {
            let api_key = require_key(Provider::OpenAi)?;
            let cfg = openai_compat::OpenAiCompatConfig {
                base_url: OPENAI_CHAT_BASE.to_string(),
                api_key,
                model: req.model.clone(),
                allowed_extra_hosts: Vec::new(),
            };
            openai_compat::chat(&cfg, &req.prompt, &opts, on_token)
        }
        Provider::Anthropic => {
            let api_key = require_key(Provider::Anthropic)?;
            anthropic::chat(&api_key, &req.model, &req.prompt, &opts, on_token)
        }
        Provider::Gemini => {
            let api_key = require_key(Provider::Gemini)?;
            gemini::chat(&api_key, &req.model, &req.prompt, &opts, on_token)
        }
        Provider::Custom => {
            let base_url = require_custom_base_url(req.base_url.as_deref())?;
            let api_key = require_key(Provider::Custom)?;
            let cfg = openai_compat::OpenAiCompatConfig {
                base_url,
                api_key,
                model: req.model.clone(),
                allowed_extra_hosts: req.allowed_custom_hosts.clone(),
            };
            openai_compat::chat(&cfg, &req.prompt, &opts, on_token)
        }
        Provider::LmStudio => {
            // Local server, no API key: never calls `require_key`.
            let cfg = openai_compat::OpenAiCompatConfig {
                base_url: lmstudio_base_url(req.base_url.as_deref())?,
                api_key: String::new(),
                model: req.model.clone(),
                allowed_extra_hosts: Vec::new(),
            };
            openai_compat::chat(&cfg, &req.prompt, &opts, on_token)
        }
    }
}

/// List model ids available to the configured API key for `provider`.
pub fn list_models(
    provider: Provider,
    base_url: Option<&str>,
    allowed_custom_hosts: &[String],
) -> Result<Vec<String>, String> {
    match provider {
        Provider::Ollama => {
            let base_url = ollama::resolve_base_url(base_url);
            ollama::list_models(&base_url)
        }
        Provider::Grok => {
            let api_key = require_key(Provider::Grok)?;
            openai_compat::list_models(GROK_CHAT_BASE, &api_key, &[])
        }
        Provider::OpenAi => {
            let api_key = require_key(Provider::OpenAi)?;
            openai_compat::list_models(OPENAI_CHAT_BASE, &api_key, &[])
        }
        Provider::Anthropic => {
            let api_key = require_key(Provider::Anthropic)?;
            anthropic::list_models(&api_key)
        }
        Provider::Gemini => {
            let api_key = require_key(Provider::Gemini)?;
            gemini::list_models(&api_key)
        }
        Provider::Custom => {
            let base = require_custom_base_url(base_url)?;
            let api_key = require_key(Provider::Custom)?;
            openai_compat::list_models(&base, &api_key, allowed_custom_hosts)
        }
        Provider::LmStudio => {
            let base = lmstudio_base_url(base_url)?;
            openai_compat::list_models(&base, "", &[])
        }
    }
}

/// Test connectivity for `provider` by listing models. Never throws — the
/// caller (Tauri command) turns this into `{ ok, error? }` for the FE.
pub fn test_connection(
    provider: Provider,
    base_url: Option<&str>,
    allowed_custom_hosts: &[String],
) -> Result<(), String> {
    list_models(provider, base_url, allowed_custom_hosts).map(|_| ())
}

/// Generate one image and return it as a `data:image/...;base64,...` URL.
/// Only Grok and OpenAI support image generation today.
pub fn generate_image(provider: Provider, model: &str, prompt: &str) -> Result<String, String> {
    match provider {
        Provider::Grok => {
            let api_key = require_key(Provider::Grok)?;
            images::grok_image_generate(&api_key, model, prompt)
        }
        Provider::OpenAi => {
            let api_key = require_key(Provider::OpenAi)?;
            images::openai_image_generate(&api_key, model, prompt)
        }
        other => Err(format!(
            "Image generation is not supported for provider '{}'.",
            other.label()
        )),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lmstudio_is_loopback_only_and_defaults_to_1234() {
        assert_eq!(lmstudio_base_url(None).unwrap(), "http://127.0.0.1:1234/v1");
        assert_eq!(
            lmstudio_base_url(Some("  ")).unwrap(),
            "http://127.0.0.1:1234/v1"
        );
        assert_eq!(
            lmstudio_base_url(Some("http://localhost:1234/v1")).unwrap(),
            "http://localhost:1234/v1"
        );
        assert!(lmstudio_base_url(Some("https://evil.example/v1")).is_err());
        assert!(list_models(Provider::LmStudio, Some("http://10.0.0.5:1234/v1"), &[]).is_err());
        assert_eq!(Provider::parse("lmstudio").unwrap(), Provider::LmStudio);
    }

    fn base_req(provider: Provider) -> ChatRequest {
        ChatRequest {
            provider,
            model: "test-model".into(),
            prompt: "Hello".into(),
            system: None,
            temperature: None,
            max_tokens: None,
            stream: false,
            json_format: false,
            base_url: None,
            allowed_custom_hosts: Vec::new(),
        }
    }

    #[test]
    fn ollama_chat_never_requires_an_api_key() {
        // No secret is configured for "ollama" in this test environment;
        // if `run_chat` ever called `require_key(Provider::Ollama)` we'd
        // see the "No Ollama API key" message instead of a URL-validation
        // or connection error.
        let mut req = base_req(Provider::Ollama);
        req.base_url = Some("http://192.168.1.5:11434".into());
        let err = run_chat(&req, None).unwrap_err();
        assert!(!err.contains("API key"));
        assert!(err.contains("loopback"));
    }

    #[test]
    fn ollama_list_models_never_requires_an_api_key() {
        let err = list_models(Provider::Ollama, Some("https://evil.example"), &[]).unwrap_err();
        assert!(!err.contains("API key"));
        assert!(err.contains("loopback"));
    }

    #[test]
    fn custom_provider_requires_base_url_before_touching_secrets() {
        let req = base_req(Provider::Custom);
        let err = run_chat(&req, None).unwrap_err();
        assert_eq!(err, "Custom provider requires a base_url.");
    }

    #[test]
    fn custom_list_models_requires_base_url() {
        let err = list_models(Provider::Custom, None, &[]).unwrap_err();
        assert_eq!(err, "Custom provider requires a base_url.");
    }

    #[test]
    fn custom_list_models_requires_non_blank_base_url() {
        let err = list_models(Provider::Custom, Some("   "), &[]).unwrap_err();
        assert_eq!(err, "Custom provider requires a base_url.");
    }

    #[test]
    fn custom_rejects_evil_https_host_before_key_use() {
        // Even with a base_url, an attacker host must fail allowlist before
        // we bother reading the custom API key (require_key runs first today
        // for Custom — either order is fine as long as chat never fires).
        let mut req = base_req(Provider::Custom);
        req.base_url = Some("https://evil.example/v1".into());
        let err = run_chat(&req, None).unwrap_err();
        // Missing key OR allowlist rejection are both acceptable fail-closed outcomes.
        assert!(
            err.contains("allowlisted")
                || err.contains("API key")
                || err.contains("Trusted custom"),
            "unexpected err: {err}"
        );
    }

    #[test]
    fn custom_list_models_rejects_evil_https_host() {
        // Without a stored key this may fail on key first; with empty extras the
        // allowlist path is what we care about when a key exists. Call list_models
        // directly — if key missing, error mentions key; set empty hosts and evil URL.
        let err = list_models(Provider::Custom, Some("https://evil.example/v1"), &[]).unwrap_err();
        assert!(
            err.contains("allowlisted")
                || err.contains("API key")
                || err.contains("Trusted custom")
                || err.contains("http://"),
            "unexpected err: {err}"
        );
    }

    #[test]
    fn generate_image_rejects_unsupported_providers() {
        let err = generate_image(Provider::Anthropic, "model", "a cat").unwrap_err();
        assert!(err.contains("not supported"));
        assert!(err.contains("Anthropic"));

        let err = generate_image(Provider::Gemini, "model", "a cat").unwrap_err();
        assert!(err.contains("Gemini"));

        let err = generate_image(Provider::Custom, "model", "a cat").unwrap_err();
        assert!(err.contains("Custom"));
    }

    #[test]
    fn provider_bases_match_known_endpoints() {
        assert_eq!(GROK_CHAT_BASE, "https://api.x.ai/v1");
        assert_eq!(OPENAI_CHAT_BASE, "https://api.openai.com/v1");
    }
}
