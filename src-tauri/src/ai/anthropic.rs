//! Anthropic Messages API adapter. Mirrors `src/ai/anthropic.ts`.

use super::{
    describe_http_error, parse_json_response, read_sse_stream, ChatOptions, FoldMode, CHAT_TIMEOUT,
    SHORT_TIMEOUT,
};
use serde_json::Value;

pub const ANTHROPIC_API_BASE: &str = "https://api.anthropic.com/v1";
pub const ANTHROPIC_VERSION: &str = "2023-06-01";

pub fn messages_url() -> String {
    format!("{ANTHROPIC_API_BASE}/messages")
}

pub fn models_url() -> String {
    format!("{ANTHROPIC_API_BASE}/models")
}

/// Build the Messages API request body (public for tests + reuse).
pub fn build_message_body(model: &str, prompt: &str, opts: &ChatOptions) -> Value {
    let mut body = serde_json::json!({
        "model": model,
        "max_tokens": opts.max_tokens.unwrap_or(4096),
        "messages": [{ "role": "user", "content": prompt }],
        "stream": opts.stream,
    });
    if let Some(system) = opts.system.as_ref().filter(|s| !s.is_empty()) {
        body["system"] = serde_json::json!(system);
    }
    if let Some(temp) = opts.temperature {
        body["temperature"] = serde_json::json!(temp);
    }
    body
}

fn extract_text_delta(payload: &str) -> Option<String> {
    let event: Value = serde_json::from_str(payload).ok()?;
    if event.get("type")?.as_str()? != "content_block_delta" {
        return None;
    }
    let delta = event.get("delta")?;
    if delta.get("type")?.as_str()? != "text_delta" {
        return None;
    }
    delta.get("text")?.as_str().map(|s| s.to_string())
}

fn extract_message_text(data: &Value) -> String {
    data.get("content")
        .and_then(|c| c.as_array())
        .map(|blocks| {
            blocks
                .iter()
                .filter(|b| b.get("type").and_then(|t| t.as_str()) == Some("text"))
                .filter_map(|b| b.get("text").and_then(|t| t.as_str()))
                .collect::<String>()
        })
        .unwrap_or_default()
}

pub fn chat(
    api_key: &str,
    model: &str,
    prompt: &str,
    opts: &ChatOptions,
    on_token: Option<&mut dyn FnMut(&str)>,
) -> Result<String, String> {
    let body = build_message_body(model, prompt, opts);
    let json = serde_json::to_string(&body).map_err(|e| e.to_string())?;

    let response = ureq::post(&messages_url())
        .set("Content-Type", "application/json")
        .set("x-api-key", api_key)
        .set("anthropic-version", ANTHROPIC_VERSION)
        .timeout(CHAT_TIMEOUT)
        .send_string(&json)
        .map_err(|e| describe_http_error("Anthropic chat", e))?;

    if !opts.stream {
        let data = parse_json_response(response, "Anthropic chat")?;
        return Ok(extract_message_text(&data));
    }

    read_sse_stream(
        response.into_reader(),
        FoldMode::Append,
        extract_text_delta,
        on_token,
    )
}

pub fn list_models(api_key: &str) -> Result<Vec<String>, String> {
    let response = ureq::get(&models_url())
        .set("x-api-key", api_key)
        .set("anthropic-version", ANTHROPIC_VERSION)
        .timeout(SHORT_TIMEOUT)
        .call()
        .map_err(|e| describe_http_error("Anthropic list models", e))?;
    let data = parse_json_response(response, "Anthropic list models")?;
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

    #[test]
    fn urls_are_stable() {
        assert_eq!(messages_url(), "https://api.anthropic.com/v1/messages");
        assert_eq!(models_url(), "https://api.anthropic.com/v1/models");
    }

    #[test]
    fn build_message_body_includes_system_and_defaults_max_tokens() {
        let opts = ChatOptions {
            system: Some("Be concise.".into()),
            ..Default::default()
        };
        let body = build_message_body("claude-sonnet-4-20250514", "Hi", &opts);
        assert_eq!(body["model"], "claude-sonnet-4-20250514");
        assert_eq!(body["max_tokens"], 4096);
        assert_eq!(body["system"], "Be concise.");
        assert_eq!(body["messages"][0]["role"], "user");
        assert_eq!(body["messages"][0]["content"], "Hi");
    }

    #[test]
    fn build_message_body_respects_explicit_max_tokens_and_temperature() {
        let opts = ChatOptions {
            max_tokens: Some(128),
            temperature: Some(0.2),
            ..Default::default()
        };
        let body = build_message_body("claude-3", "Hi", &opts);
        assert_eq!(body["max_tokens"], 128);
        assert_eq!(body["temperature"], 0.2);
        assert!(body.get("system").is_none());
    }

    #[test]
    fn extract_text_delta_matches_content_block_delta_events() {
        let payload = r#"{"type":"content_block_delta","delta":{"type":"text_delta","text":"Hi"}}"#;
        assert_eq!(extract_text_delta(payload), Some("Hi".to_string()));
        let other = r#"{"type":"message_start"}"#;
        assert_eq!(extract_text_delta(other), None);
        let wrong_delta = r#"{"type":"content_block_delta","delta":{"type":"input_json_delta","partial_json":"{}"}}"#;
        assert_eq!(extract_text_delta(wrong_delta), None);
    }

    #[test]
    fn extract_message_text_joins_text_blocks_only() {
        let data: Value = serde_json::from_str(
            r#"{"content":[{"type":"text","text":"Hello "},{"type":"tool_use","id":"x"},{"type":"text","text":"world"}]}"#,
        )
        .unwrap();
        assert_eq!(extract_message_text(&data), "Hello world");
    }

    #[test]
    fn extract_model_ids_dedupes_and_sorts() {
        let data: Value = serde_json::from_str(
            r#"{"data":[{"id":"claude-3-opus"},{"id":"claude-3-haiku"},{"id":"claude-3-opus"}]}"#,
        )
        .unwrap();
        assert_eq!(
            extract_model_ids(&data),
            vec!["claude-3-haiku", "claude-3-opus"]
        );
    }
}
