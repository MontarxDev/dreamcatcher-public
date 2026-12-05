//! OpenAI-compatible chat/models adapter — shared by Grok, OpenAI, and the
//! user-supplied "custom" base URL. Mirrors `src/ai/openaiCompat.ts`.

use super::{
    describe_http_error, parse_json_response, read_sse_stream,
    url_allowlist::{cloud_base_url_error_message, is_allowed_cloud_base_url_with_extras},
    ChatOptions, FoldMode, CHAT_TIMEOUT, SHORT_TIMEOUT,
};
use serde_json::Value;
use url::Url;

pub struct OpenAiCompatConfig {
    pub base_url: String,
    pub api_key: String,
    pub model: String,
    /// Exact hostnames from the user-managed Trusted custom hosts list (SEC-001).
    pub allowed_extra_hosts: Vec<String>,
}

fn join_url(base: &str, path: &str) -> String {
    format!("{}{}", base.trim_end_matches('/'), path)
}

pub fn chat_completions_url(base_url: &str) -> String {
    join_url(base_url, "/chat/completions")
}

pub fn models_url(base_url: &str) -> String {
    join_url(base_url, "/models")
}

fn assert_cloud_base_url(base_url: &str, extra_hosts: &[String]) -> Result<(), String> {
    let extras: Vec<&str> = extra_hosts.iter().map(|s| s.as_str()).collect();
    if !is_allowed_cloud_base_url_with_extras(base_url, &extras) {
        return Err(cloud_base_url_error_message().into());
    }
    Ok(())
}

/// Never attach Authorization on plain http:// (SEC-001).
fn maybe_authorization(base_url: &str, api_key: &str) -> Option<String> {
    let url = Url::parse(base_url).ok()?;
    if url.scheme() != "https" {
        return None;
    }
    let key = api_key.trim();
    if key.is_empty() {
        return None;
    }
    Some(format!("Bearer {key}"))
}

/// Build the `/chat/completions` request body (public for tests + reuse).
pub fn build_chat_body(cfg: &OpenAiCompatConfig, prompt: &str, opts: &ChatOptions) -> Value {
    let mut messages = Vec::new();
    if let Some(system) = opts.system.as_ref().filter(|s| !s.is_empty()) {
        messages.push(serde_json::json!({ "role": "system", "content": system }));
    }
    messages.push(serde_json::json!({ "role": "user", "content": prompt }));

    let mut body = serde_json::json!({
        "model": cfg.model,
        "messages": messages,
        "stream": opts.stream,
    });
    if let Some(temp) = opts.temperature {
        body["temperature"] = serde_json::json!(temp);
    }
    if let Some(max_tokens) = opts.max_tokens {
        body["max_tokens"] = serde_json::json!(max_tokens);
    }
    body
}

fn extract_delta_content(payload: &str) -> Option<String> {
    let v: Value = serde_json::from_str(payload).ok()?;
    v.get("choices")?
        .get(0)?
        .get("delta")?
        .get("content")?
        .as_str()
        .map(|s| s.to_string())
}

fn extract_message_content(data: &Value) -> String {
    data.get("choices")
        .and_then(|c| c.get(0))
        .and_then(|c| c.get("message"))
        .and_then(|m| m.get("content"))
        .and_then(|c| c.as_str())
        .unwrap_or_default()
        .to_string()
}

/// Non-stream or streaming chat completion. When `opts.stream` is true,
/// `on_token` is called with cumulative text after every delta.
pub fn chat(
    cfg: &OpenAiCompatConfig,
    prompt: &str,
    opts: &ChatOptions,
    on_token: Option<&mut dyn FnMut(&str)>,
) -> Result<String, String> {
    assert_cloud_base_url(&cfg.base_url, &cfg.allowed_extra_hosts)?;
    let body = build_chat_body(cfg, prompt, opts);
    let json = serde_json::to_string(&body).map_err(|e| e.to_string())?;

    let mut req = ureq::post(&chat_completions_url(&cfg.base_url))
        .set("Content-Type", "application/json")
        .timeout(CHAT_TIMEOUT);
    if let Some(auth) = maybe_authorization(&cfg.base_url, &cfg.api_key) {
        req = req.set("Authorization", &auth);
    }
    let response = req
        .send_string(&json)
        .map_err(|e| describe_http_error("Cloud chat", e))?;

    if !opts.stream {
        let data = parse_json_response(response, "Cloud chat")?;
        return Ok(extract_message_content(&data));
    }

    read_sse_stream(
        response.into_reader(),
        FoldMode::Append,
        extract_delta_content,
        on_token,
    )
}

/// List model ids available to this API key.
pub fn list_models(
    base_url: &str,
    api_key: &str,
    allowed_extra_hosts: &[String],
) -> Result<Vec<String>, String> {
    assert_cloud_base_url(base_url, allowed_extra_hosts)?;
    let mut req = ureq::get(&models_url(base_url)).timeout(SHORT_TIMEOUT);
    if let Some(auth) = maybe_authorization(base_url, api_key) {
        req = req.set("Authorization", &auth);
    }
    let response = req
        .call()
        .map_err(|e| describe_http_error("List models", e))?;
    let data = parse_json_response(response, "List models")?;
    Ok(extract_model_ids(&data))
}

fn extract_model_ids(data: &Value) -> Vec<String> {
    let mut ids: Vec<String> = data
        .get("data")
        .and_then(|d| d.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|m| m.get("id")?.as_str())
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .collect()
        })
        .unwrap_or_default();
    ids.sort();
    ids.dedup();
    ids
}

#[cfg(test)]
mod tests {
    use super::*;

    fn cfg() -> OpenAiCompatConfig {
        OpenAiCompatConfig {
            base_url: "https://api.openai.com/v1".into(),
            api_key: "sk-test".into(),
            model: "gpt-4o".into(),
            allowed_extra_hosts: Vec::new(),
        }
    }

    #[test]
    fn urls_join_base_and_path() {
        assert_eq!(
            chat_completions_url("https://api.openai.com/v1"),
            "https://api.openai.com/v1/chat/completions"
        );
        assert_eq!(
            chat_completions_url("https://api.openai.com/v1/"),
            "https://api.openai.com/v1/chat/completions"
        );
        assert_eq!(
            models_url("https://api.x.ai/v1"),
            "https://api.x.ai/v1/models"
        );
    }

    #[test]
    fn build_chat_body_includes_system_and_options() {
        let opts = ChatOptions {
            system: Some("Be terse.".into()),
            temperature: Some(0.7),
            max_tokens: Some(256),
            stream: true,
            json_format: false,
        };
        let body = build_chat_body(&cfg(), "Hello", &opts);
        assert_eq!(body["model"], "gpt-4o");
        assert_eq!(body["stream"], true);
        assert_eq!(body["temperature"], 0.7);
        assert_eq!(body["max_tokens"], 256);
        let messages = body["messages"].as_array().unwrap();
        assert_eq!(messages.len(), 2);
        assert_eq!(messages[0]["role"], "system");
        assert_eq!(messages[0]["content"], "Be terse.");
        assert_eq!(messages[1]["role"], "user");
        assert_eq!(messages[1]["content"], "Hello");
    }

    #[test]
    fn build_chat_body_omits_system_when_absent() {
        let opts = ChatOptions::default();
        let body = build_chat_body(&cfg(), "Hello", &opts);
        let messages = body["messages"].as_array().unwrap();
        assert_eq!(messages.len(), 1);
        assert_eq!(messages[0]["role"], "user");
        assert!(body.get("temperature").is_none());
        assert!(body.get("max_tokens").is_none());
    }

    #[test]
    fn chat_rejects_disallowed_base_url() {
        let mut cfg = cfg();
        cfg.base_url = "http://api.openai.com/v1".into();
        let err = chat(&cfg, "hi", &ChatOptions::default(), None).unwrap_err();
        assert!(err.contains("https://") || err.contains("allowlisted"));
    }

    #[test]
    fn chat_rejects_arbitrary_https_host() {
        let mut cfg = cfg();
        cfg.base_url = "https://evil.example/v1".into();
        let err = chat(&cfg, "hi", &ChatOptions::default(), None).unwrap_err();
        assert!(err.contains("allowlisted") || err.contains("Trusted custom"));
    }

    #[test]
    fn list_models_rejects_disallowed_base_url() {
        let err = list_models("http://evil.example", "sk-test", &[]).unwrap_err();
        assert!(err.contains("https://") || err.contains("allowlisted"));
    }

    #[test]
    fn list_models_rejects_evil_https_host() {
        let err = list_models("https://evil.example/v1", "sk-test", &[]).unwrap_err();
        assert!(err.contains("allowlisted") || err.contains("Trusted custom"));
    }

    #[test]
    fn maybe_authorization_skips_http() {
        assert!(maybe_authorization("http://127.0.0.1:8080/v1", "sk-test").is_none());
        assert_eq!(
            maybe_authorization("https://api.openai.com/v1", "sk-test").as_deref(),
            Some("Bearer sk-test")
        );
    }

    #[test]
    fn extract_delta_content_reads_streaming_shape() {
        let payload = r#"{"choices":[{"delta":{"content":"Hi"}}]}"#;
        assert_eq!(extract_delta_content(payload), Some("Hi".to_string()));
        assert_eq!(extract_delta_content(r#"{"choices":[]}"#), None);
        assert_eq!(extract_delta_content("not json"), None);
    }

    #[test]
    fn extract_message_content_reads_non_stream_shape() {
        let data: Value =
            serde_json::from_str(r#"{"choices":[{"message":{"content":"Hello there"}}]}"#).unwrap();
        assert_eq!(extract_message_content(&data), "Hello there");
    }

    #[test]
    fn extract_model_ids_dedupes_and_sorts() {
        let data: Value = serde_json::from_str(
            r#"{"data":[{"id":"gpt-4o"},{"id":"gpt-3.5"},{"id":"gpt-4o"},{"id":""}]}"#,
        )
        .unwrap();
        assert_eq!(extract_model_ids(&data), vec!["gpt-3.5", "gpt-4o"]);
    }
}
