//! Google AI Studio / Gemini Developer API adapter. Mirrors `src/ai/gemini.ts`.

use super::{
    describe_http_error, parse_json_response, read_sse_stream, ChatOptions, FoldMode, CHAT_TIMEOUT,
    SHORT_TIMEOUT,
};
use serde_json::Value;

pub const GEMINI_API_BASE: &str = "https://generativelanguage.googleapis.com/v1beta";
pub const DEFAULT_GEMINI_MODEL: &str = "gemini-2.0-flash";

/// Strip `models/` prefix so settings store bare ids.
pub fn normalize_model_id(model: &str) -> String {
    let trimmed = model.trim();
    trimmed
        .strip_prefix("models/")
        .unwrap_or(trimmed)
        .to_string()
}

fn generate_url(model: &str, stream: bool) -> String {
    let id = {
        let n = normalize_model_id(model);
        if n.is_empty() {
            DEFAULT_GEMINI_MODEL.to_string()
        } else {
            n
        }
    };
    let action = if stream {
        "streamGenerateContent"
    } else {
        "generateContent"
    };
    let qs = if stream { "?alt=sse" } else { "" };
    format!(
        "{GEMINI_API_BASE}/models/{}:{action}{qs}",
        urlencoding_component(&id)
    )
}

/// Minimal path-segment percent-encoding (model ids are simple identifiers
/// like `gemini-2.0-flash`, but stay defensive since the id ultimately came
/// from user-editable settings).
fn urlencoding_component(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char)
            }
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

/// Build the generateContent / streamGenerateContent request body.
pub fn build_generate_body(prompt: &str, opts: &ChatOptions) -> Value {
    let mut body = serde_json::json!({
        "contents": [{ "role": "user", "parts": [{ "text": prompt }] }],
    });
    if let Some(system) = opts.system.as_ref().filter(|s| !s.trim().is_empty()) {
        body["systemInstruction"] = serde_json::json!({ "parts": [{ "text": system }] });
    }
    let mut generation_config = serde_json::Map::new();
    if let Some(temp) = opts.temperature {
        generation_config.insert("temperature".into(), serde_json::json!(temp));
    }
    if let Some(max_tokens) = opts.max_tokens {
        generation_config.insert("maxOutputTokens".into(), serde_json::json!(max_tokens));
    }
    if !generation_config.is_empty() {
        body["generationConfig"] = Value::Object(generation_config);
    }
    body
}

/// Extract concatenated text from a generateContent response/event.
pub fn extract_text(data: &Value) -> String {
    data.get("candidates")
        .and_then(|c| c.as_array())
        .and_then(|arr| arr.first())
        .and_then(|c| c.get("content"))
        .and_then(|c| c.get("parts"))
        .and_then(|p| p.as_array())
        .map(|parts| {
            parts
                .iter()
                .filter_map(|p| p.get("text").and_then(|t| t.as_str()))
                .collect::<String>()
        })
        .unwrap_or_default()
}

fn extract_stream_piece(payload: &str) -> Option<String> {
    let event: Value = serde_json::from_str(payload).ok()?;
    let text = extract_text(&event);
    if text.is_empty() {
        None
    } else {
        Some(text)
    }
}

pub fn chat(
    api_key: &str,
    model: &str,
    prompt: &str,
    opts: &ChatOptions,
    on_token: Option<&mut dyn FnMut(&str)>,
) -> Result<String, String> {
    let body = build_generate_body(prompt, opts);
    let json = serde_json::to_string(&body).map_err(|e| e.to_string())?;

    let response = ureq::post(&generate_url(model, opts.stream))
        .set("Content-Type", "application/json")
        .set("x-goog-api-key", api_key)
        .timeout(CHAT_TIMEOUT)
        .send_string(&json)
        .map_err(|e| describe_http_error("Gemini chat", e))?;

    if !opts.stream {
        let data = parse_json_response(response, "Gemini chat")?;
        return Ok(extract_text(&data));
    }

    read_sse_stream(
        response.into_reader(),
        FoldMode::CumulativeOrAppend,
        extract_stream_piece,
        on_token,
    )
}

/// List generative models available to the API key (chat-capable only),
/// returning bare model ids without the `models/` prefix.
pub fn list_models(api_key: &str) -> Result<Vec<String>, String> {
    let response = ureq::get(&format!("{GEMINI_API_BASE}/models?pageSize=100"))
        .set("x-goog-api-key", api_key)
        .timeout(SHORT_TIMEOUT)
        .call()
        .map_err(|e| describe_http_error("Gemini list models", e))?;
    let data = parse_json_response(response, "Gemini list models")?;
    Ok(extract_model_ids(&data))
}

fn extract_model_ids(data: &Value) -> Vec<String> {
    let mut ids: Vec<String> = data
        .get("models")
        .and_then(|m| m.as_array())
        .map(|arr| {
            arr.iter()
                .filter(|m| {
                    m.get("supportedGenerationMethods")
                        .and_then(|v| v.as_array())
                        .map(|methods| {
                            methods
                                .iter()
                                .any(|x| x.as_str() == Some("generateContent"))
                        })
                        .unwrap_or(false)
                })
                .filter_map(|m| m.get("name")?.as_str())
                .map(normalize_model_id)
                .filter(|id| !id.is_empty())
                .filter(|id| {
                    !id.contains("embedding") && !id.contains("aqa") && !id.contains("imagen")
                })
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
    fn normalize_strips_models_prefix() {
        assert_eq!(
            normalize_model_id("models/gemini-2.0-flash"),
            "gemini-2.0-flash"
        );
        assert_eq!(normalize_model_id("gemini-2.0-flash"), "gemini-2.0-flash");
        assert_eq!(normalize_model_id("  models/foo "), "foo");
    }

    #[test]
    fn generate_url_selects_action_and_query() {
        assert_eq!(
            generate_url("gemini-2.0-flash", false),
            "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent"
        );
        assert_eq!(
            generate_url("models/gemini-2.0-flash", true),
            "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:streamGenerateContent?alt=sse"
        );
    }

    #[test]
    fn generate_url_falls_back_to_default_model_when_blank() {
        assert!(generate_url("", false).contains(DEFAULT_GEMINI_MODEL));
    }

    #[test]
    fn build_generate_body_includes_system_instruction_and_generation_config() {
        let opts = ChatOptions {
            system: Some("Be brief.".into()),
            temperature: Some(0.5),
            max_tokens: Some(100),
            stream: false,
            json_format: false,
        };
        let body = build_generate_body("Hello", &opts);
        assert_eq!(body["contents"][0]["parts"][0]["text"], "Hello");
        assert_eq!(body["systemInstruction"]["parts"][0]["text"], "Be brief.");
        assert_eq!(body["generationConfig"]["temperature"], 0.5);
        assert_eq!(body["generationConfig"]["maxOutputTokens"], 100);
    }

    #[test]
    fn build_generate_body_omits_empty_sections() {
        let body = build_generate_body("Hello", &ChatOptions::default());
        assert!(body.get("systemInstruction").is_none());
        assert!(body.get("generationConfig").is_none());
    }

    #[test]
    fn extract_text_joins_parts() {
        let data: Value = serde_json::from_str(
            r#"{"candidates":[{"content":{"parts":[{"text":"Hello "},{"text":"world"}]}}]}"#,
        )
        .unwrap();
        assert_eq!(extract_text(&data), "Hello world");
        assert_eq!(extract_text(&serde_json::json!({})), "");
    }

    #[test]
    fn extract_model_ids_filters_non_chat_and_embedding_models() {
        let data: Value = serde_json::from_str(
            r#"{"models":[
                {"name":"models/gemini-2.0-flash","supportedGenerationMethods":["generateContent"]},
                {"name":"models/text-embedding-004","supportedGenerationMethods":["embedContent"]},
                {"name":"models/imagen-3","supportedGenerationMethods":["generateContent"]},
                {"name":"models/gemini-1.5-pro","supportedGenerationMethods":["generateContent","countTokens"]}
            ]}"#,
        )
        .unwrap();
        assert_eq!(
            extract_model_ids(&data),
            vec!["gemini-1.5-pro", "gemini-2.0-flash"]
        );
    }
}
