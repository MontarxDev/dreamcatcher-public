//! Ollama (local daemon) chat/models/pull adapter. No API key: Ollama is
//! loopback-only, gated by `url_allowlist::is_allowed_ollama_base_url`.
//! Mirrors `src/ai/ollama.ts` (chat/health) and
//! `src/domain/ollama/pullModel.ts` (pull progress parsing).

use super::{
    describe_http_error, parse_json_response, url_allowlist::is_allowed_ollama_base_url,
    ChatOptions, CHAT_TIMEOUT, PULL_TIMEOUT, SHORT_TIMEOUT,
};
use serde_json::Value;
use std::io::{BufRead, BufReader, Read};

/// Default local daemon address (matches `DEFAULT_AI_SETTINGS.ollamaBaseUrl`
/// in `src/ai/types.ts`).
pub const DEFAULT_BASE_URL: &str = "http://127.0.0.1:11434";

fn join_url(base: &str, path: &str) -> String {
    format!("{}{}", base.trim_end_matches('/'), path)
}

pub fn chat_url(base_url: &str) -> String {
    join_url(base_url, "/api/chat")
}

pub fn tags_url(base_url: &str) -> String {
    join_url(base_url, "/api/tags")
}

pub fn pull_url(base_url: &str) -> String {
    join_url(base_url, "/api/pull")
}

/// Trimmed caller-provided base URL, or the loopback default when
/// absent/blank — callers (chat.rs, commands/ai.rs) never require an
/// explicit `base_url` for Ollama the way the "custom" provider does.
pub fn resolve_base_url(raw: Option<&str>) -> String {
    raw.map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| DEFAULT_BASE_URL.to_string())
}

fn assert_ollama_base_url(base_url: &str) -> Result<(), String> {
    if !is_allowed_ollama_base_url(base_url) {
        return Err("Ollama URL must be http(s)://127.0.0.1 or localhost (loopback only).".into());
    }
    Ok(())
}

/// Build the `/api/chat` request body. Mirrors `ollamaChat` in
/// `src/ai/ollama.ts`: `temperature` -> `options.temperature`, `maxTokens`
/// -> `options.num_predict`. Sends `think: false`: thinking models (gemma4,
/// qwen3, ...) otherwise spend the whole `num_predict` budget on hidden
/// reasoning and return an EMPTY reply (real-app finding on gemma4:12b: Write
/// cards "Done" with no text). Writing tools want the answer, not the chain of thought.
pub fn build_chat_body(model: &str, prompt: &str, opts: &ChatOptions) -> Value {
    build_chat_body_with_think(model, prompt, opts, true)
}

/// Same as [`build_chat_body`]; `disable_think = false` omits the `think` field
/// (retry path for a server/model that rejects it).
pub fn build_chat_body_with_think(
    model: &str,
    prompt: &str,
    opts: &ChatOptions,
    disable_think: bool,
) -> Value {
    let mut messages = Vec::new();
    if let Some(system) = opts.system.as_ref().filter(|s| !s.is_empty()) {
        messages.push(serde_json::json!({ "role": "system", "content": system }));
    }
    messages.push(serde_json::json!({ "role": "user", "content": prompt }));

    let mut body = serde_json::json!({
        "model": model,
        "messages": messages,
        "stream": opts.stream,
    });
    if disable_think {
        body["think"] = Value::Bool(false);
    }
    if opts.json_format {
        body["format"] = Value::String("json".into());
    }

    let mut options = serde_json::Map::new();
    if let Some(temp) = opts.temperature {
        options.insert("temperature".into(), serde_json::json!(temp));
    }
    if let Some(max_tokens) = opts.max_tokens {
        options.insert("num_predict".into(), serde_json::json!(max_tokens));
    }
    if !options.is_empty() {
        body["options"] = Value::Object(options);
    }
    body
}

fn extract_message_content(data: &Value) -> String {
    data.get("message")
        .and_then(|m| m.get("content"))
        .and_then(|c| c.as_str())
        .unwrap_or_default()
        .to_string()
}

/// Extract the message-content delta from one `/api/chat` NDJSON line.
fn extract_chat_line_content(line: &str) -> Option<String> {
    let v: Value = serde_json::from_str(line).ok()?;
    v.get("message")?
        .get("content")?
        .as_str()
        .map(|s| s.to_string())
}

/// Read Ollama's `/api/chat` NDJSON stream (one JSON object per line, each
/// carrying an incremental `message.content` delta — unlike the SSE
/// `data:`-framed streams the other providers use, see
/// `super::read_sse_stream`), folding deltas into a running "full text"
/// reported to `on_token` after every update.
fn read_ndjson_chat_stream<R: Read>(
    reader: R,
    mut on_token: Option<&mut dyn FnMut(&str)>,
) -> Result<String, String> {
    let buffered = BufReader::new(reader);
    let mut full = String::new();
    for line in buffered.lines() {
        let line = line.map_err(|e| format!("Ollama stream read failed: {e}"))?;
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let Some(piece) = extract_chat_line_content(trimmed) else {
            continue;
        };
        if piece.is_empty() {
            continue;
        }
        full.push_str(&piece);
        if let Some(cb) = on_token.as_deref_mut() {
            cb(&full);
        }
    }
    Ok(full)
}

/// Non-stream or streaming chat completion via `/api/chat`. When
/// `opts.stream` is true, `on_token` is called with cumulative text after
/// every NDJSON line that carries a content delta.
pub fn chat(
    base_url: &str,
    model: &str,
    prompt: &str,
    opts: &ChatOptions,
    on_token: Option<&mut dyn FnMut(&str)>,
) -> Result<String, String> {
    assert_ollama_base_url(base_url)?;
    let post = |disable_think: bool| {
        let body = build_chat_body_with_think(model, prompt, opts, disable_think);
        let json = serde_json::to_string(&body).map_err(|e| e.to_string());
        json.map(|json| {
            ureq::post(&chat_url(base_url))
                .set("Content-Type", "application/json")
                .timeout(CHAT_TIMEOUT)
                .send_string(&json)
        })
    };
    let first = post(true)?;
    let response = match first {
        Ok(r) => r,
        // An older Ollama (or a model) that rejects the `think` field: retry once without it.
        Err(ureq::Error::Status(400, r)) => {
            let text = r.into_string().unwrap_or_default();
            if text.contains("think") {
                post(false)?.map_err(|e| describe_http_error("Ollama chat", e))?
            } else {
                return Err(format!("Ollama chat failed: HTTP 400 {}", text.trim()));
            }
        }
        Err(e) => return Err(describe_http_error("Ollama chat", e)),
    };

    if !opts.stream {
        let data = parse_json_response(response, "Ollama chat")?;
        return Ok(extract_message_content(&data));
    }

    read_ndjson_chat_stream(response.into_reader(), on_token)
}

/// List local model names via `/api/tags`.
pub fn list_models(base_url: &str) -> Result<Vec<String>, String> {
    assert_ollama_base_url(base_url)?;
    let response = ureq::get(&tags_url(base_url))
        .timeout(SHORT_TIMEOUT)
        .call()
        .map_err(|e| describe_http_error("Ollama list models", e))?;
    let data = parse_json_response(response, "Ollama list models")?;
    Ok(extract_model_names(&data))
}

fn extract_model_names(data: &Value) -> Vec<String> {
    let mut names: Vec<String> = data
        .get("models")
        .and_then(|d| d.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|m| m.get("name")?.as_str())
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .collect()
        })
        .unwrap_or_default();
    names.sort();
    names.dedup();
    names
}

/// One parsed line of Ollama's `/api/pull` NDJSON progress stream.
#[derive(Debug, Clone, PartialEq)]
pub struct PullProgress {
    pub status: String,
    pub completed: Option<u64>,
    pub total: Option<u64>,
    pub percent: Option<u32>,
}

/// Parse one line of the `/api/pull` stream. Mirrors
/// `parsePullProgressLine` in `src/domain/ollama/pullModel.ts`: returns
/// `Ok(None)` for blank/non-JSON lines, `Err` when the line carries an
/// `error` field, and `Ok(Some(progress))` otherwise.
pub fn parse_pull_progress_line(line: &str) -> Result<Option<PullProgress>, String> {
    let trimmed = line.trim();
    if trimmed.is_empty() {
        return Ok(None);
    }
    let v: Value = match serde_json::from_str(trimmed) {
        Ok(v) => v,
        Err(_) => return Ok(None),
    };
    if let Some(err) = v.get("error").and_then(|e| e.as_str()) {
        return Err(err.to_string());
    }
    let status = v
        .get("status")
        .and_then(|s| s.as_str())
        .unwrap_or("pulling")
        .to_string();
    let completed = v.get("completed").and_then(|c| c.as_u64());
    let total = v.get("total").and_then(|t| t.as_u64());
    let percent = match (completed, total) {
        (Some(c), Some(t)) if t > 0 => {
            Some(((c as f64 / t as f64) * 100.0).round().clamp(0.0, 100.0) as u32)
        }
        _ => None,
    };
    Ok(Some(PullProgress {
        status,
        completed,
        total,
        percent,
    }))
}

/// Pull (download) a model, streaming NDJSON progress lines to
/// `on_progress`. `on_progress` returns `false` to request early
/// cancellation — the response reader is dropped (closing the connection)
/// and this returns `Ok(())` immediately; there is no server-side "cancel"
/// endpoint, so dropping the connection is the best-effort mechanism.
pub fn pull_model(
    base_url: &str,
    model: &str,
    mut on_progress: impl FnMut(&PullProgress) -> bool,
) -> Result<(), String> {
    assert_ollama_base_url(base_url)?;
    let name = model.trim();
    if name.is_empty() {
        return Err("Model name required".into());
    }

    let body = serde_json::json!({ "name": name, "stream": true });
    let json = serde_json::to_string(&body).map_err(|e| e.to_string())?;

    let response = ureq::post(&pull_url(base_url))
        .set("Content-Type", "application/json")
        .timeout(PULL_TIMEOUT)
        .send_string(&json)
        .map_err(|e| describe_http_error("Ollama pull", e))?;

    let buffered = BufReader::new(response.into_reader());
    for line in buffered.lines() {
        let line = line.map_err(|e| format!("Ollama pull stream read failed: {e}"))?;
        if let Some(progress) = parse_pull_progress_line(&line)? {
            if !on_progress(&progress) {
                return Ok(());
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use std::net::TcpListener;

    /// Spin up a one-shot loopback HTTP server that replies with `lines`
    /// joined by `\n` as its body (NDJSON-style), then closes. Lets tests
    /// exercise the real `ureq` read path (streaming + early-stop) without
    /// a live Ollama daemon.
    fn spawn_ndjson_stub_server(lines: Vec<String>) -> (String, std::thread::JoinHandle<()>) {
        let listener = TcpListener::bind("127.0.0.1:0").expect("bind stub server");
        let port = listener.local_addr().unwrap().port();
        let handle = std::thread::spawn(move || {
            if let Ok((mut stream, _)) = listener.accept() {
                let mut buf = [0u8; 1024];
                let _ = stream.read(&mut buf);
                let mut body = String::new();
                for line in &lines {
                    body.push_str(line);
                    body.push('\n');
                }
                let response = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: application/x-ndjson\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{}",
                    body.len(),
                    body
                );
                let _ = stream.write_all(response.as_bytes());
                let _ = stream.flush();
            }
        });
        (format!("http://127.0.0.1:{port}"), handle)
    }

    #[test]
    fn urls_join_base_and_path() {
        assert_eq!(
            chat_url("http://127.0.0.1:11434"),
            "http://127.0.0.1:11434/api/chat"
        );
        assert_eq!(
            chat_url("http://127.0.0.1:11434/"),
            "http://127.0.0.1:11434/api/chat"
        );
        assert_eq!(
            tags_url("http://localhost:11434"),
            "http://localhost:11434/api/tags"
        );
        assert_eq!(
            pull_url("http://127.0.0.1:11434"),
            "http://127.0.0.1:11434/api/pull"
        );
    }

    #[test]
    fn resolve_base_url_defaults_to_loopback_when_absent_or_blank() {
        assert_eq!(resolve_base_url(None), DEFAULT_BASE_URL);
        assert_eq!(resolve_base_url(Some("")), DEFAULT_BASE_URL);
        assert_eq!(resolve_base_url(Some("   ")), DEFAULT_BASE_URL);
        assert_eq!(
            resolve_base_url(Some(" http://localhost:11434 ")),
            "http://localhost:11434"
        );
    }

    #[test]
    fn build_chat_body_maps_temperature_and_max_tokens_to_options() {
        let opts = ChatOptions {
            system: Some("Be terse.".into()),
            temperature: Some(0.7),
            max_tokens: Some(256),
            stream: true,
            json_format: false,
        };
        let body = build_chat_body("llama3.1", "Hello", &opts);
        assert_eq!(body["model"], "llama3.1");
        assert_eq!(body["stream"], true);
        assert_eq!(body["options"]["temperature"], 0.7);
        assert_eq!(body["options"]["num_predict"], 256);
        // Thinking models must not burn the token budget on hidden reasoning.
        assert_eq!(body["think"], false);
        assert!(body.get("format").is_none());
        let json_opts = ChatOptions {
            json_format: true,
            ..opts.clone()
        };
        assert_eq!(build_chat_body("llama3.1", "Hello", &json_opts)["format"], "json");
        assert!(build_chat_body_with_think("llama3.1", "Hello", &opts, false)
            .get("think")
            .is_none());
        let messages = body["messages"].as_array().unwrap();
        assert_eq!(messages.len(), 2);
        assert_eq!(messages[0]["role"], "system");
        assert_eq!(messages[1]["role"], "user");
        assert_eq!(messages[1]["content"], "Hello");
    }

    #[test]
    fn build_chat_body_omits_options_and_system_when_absent() {
        let opts = ChatOptions::default();
        let body = build_chat_body("llama3.1", "Hi", &opts);
        let messages = body["messages"].as_array().unwrap();
        assert_eq!(messages.len(), 1);
        assert_eq!(messages[0]["role"], "user");
        assert!(body.get("options").is_none());
    }

    #[test]
    fn chat_rejects_disallowed_base_url_without_touching_network() {
        let err = chat(
            "http://192.168.1.5:11434",
            "llama3.1",
            "hi",
            &ChatOptions::default(),
            None,
        )
        .unwrap_err();
        assert!(err.contains("loopback"));
    }

    #[test]
    fn list_models_rejects_disallowed_base_url() {
        let err = list_models("https://evil.example").unwrap_err();
        assert!(err.contains("loopback"));
    }

    #[test]
    fn pull_model_rejects_disallowed_base_url() {
        let err = pull_model("http://evil.example:11434", "llama3.1", |_| true).unwrap_err();
        assert!(err.contains("loopback"));
    }

    #[test]
    fn pull_model_rejects_blank_model_name() {
        let err = pull_model(DEFAULT_BASE_URL, "   ", |_| true).unwrap_err();
        assert_eq!(err, "Model name required");
    }

    #[test]
    fn extract_message_content_reads_non_stream_shape() {
        let data: Value =
            serde_json::from_str(r#"{"message":{"role":"assistant","content":"Hello there"}}"#)
                .unwrap();
        assert_eq!(extract_message_content(&data), "Hello there");
    }

    #[test]
    fn extract_chat_line_content_reads_ndjson_delta() {
        let line = r#"{"message":{"role":"assistant","content":"Hi"},"done":false}"#;
        assert_eq!(extract_chat_line_content(line), Some("Hi".to_string()));
        let done_line = r#"{"done":true}"#;
        assert_eq!(extract_chat_line_content(done_line), None);
        assert_eq!(extract_chat_line_content("not json"), None);
    }

    #[test]
    fn read_ndjson_chat_stream_appends_deltas_and_ignores_blank_lines() {
        let body = "{\"message\":{\"content\":\"Hel\"}}\n\
                     \n\
                     {\"message\":{\"content\":\"lo\"}}\n\
                     {\"done\":true}\n";
        let mut tokens = Vec::new();
        let full = read_ndjson_chat_stream(
            body.as_bytes(),
            Some(&mut |t: &str| tokens.push(t.to_string())),
        )
        .unwrap();
        assert_eq!(full, "Hello");
        assert_eq!(tokens, vec!["Hel".to_string(), "Hello".to_string()]);
    }

    #[test]
    fn extract_model_names_dedupes_and_sorts() {
        let data: Value = serde_json::from_str(
            r#"{"models":[{"name":"llama3.1"},{"name":"mistral"},{"name":"llama3.1"},{"name":""}]}"#,
        )
        .unwrap();
        assert_eq!(extract_model_names(&data), vec!["llama3.1", "mistral"]);
    }

    #[test]
    fn parse_pull_progress_line_computes_percent() {
        let p = parse_pull_progress_line(r#"{"status":"downloading","completed":50,"total":200}"#)
            .unwrap()
            .unwrap();
        assert_eq!(p.status, "downloading");
        assert_eq!(p.completed, Some(50));
        assert_eq!(p.total, Some(200));
        assert_eq!(p.percent, Some(25));
    }

    #[test]
    fn parse_pull_progress_line_omits_percent_without_total() {
        let p = parse_pull_progress_line(r#"{"status":"pulling manifest"}"#)
            .unwrap()
            .unwrap();
        assert_eq!(p.status, "pulling manifest");
        assert_eq!(p.percent, None);
    }

    #[test]
    fn parse_pull_progress_line_errors_on_error_field() {
        let err = parse_pull_progress_line(r#"{"error":"file not found"}"#).unwrap_err();
        assert_eq!(err, "file not found");
    }

    #[test]
    fn parse_pull_progress_line_returns_none_for_blank_or_non_json() {
        assert_eq!(parse_pull_progress_line("").unwrap(), None);
        assert_eq!(parse_pull_progress_line("not-json").unwrap(), None);
    }

    #[test]
    fn pull_model_streams_real_response_and_stops_early_when_cancelled() {
        let lines = vec![
            r#"{"status":"pulling manifest"}"#.to_string(),
            r#"{"status":"downloading","completed":50,"total":200}"#.to_string(),
            r#"{"status":"downloading","completed":200,"total":200}"#.to_string(),
            r#"{"status":"success"}"#.to_string(),
        ];
        let (base_url, handle) = spawn_ndjson_stub_server(lines);

        let mut seen = Vec::new();
        pull_model(&base_url, "llama3.1", |p| {
            seen.push(p.status.clone());
            seen.len() < 2 // stop right after the 2nd progress line
        })
        .unwrap();

        handle.join().unwrap();
        assert_eq!(seen, vec!["pulling manifest", "downloading"]);
    }

    #[test]
    fn chat_streams_real_ndjson_response_end_to_end() {
        let lines = vec![
            r#"{"message":{"role":"assistant","content":"Hel"},"done":false}"#.to_string(),
            r#"{"message":{"role":"assistant","content":"lo"},"done":false}"#.to_string(),
            r#"{"done":true}"#.to_string(),
        ];
        let (base_url, handle) = spawn_ndjson_stub_server(lines);

        let mut tokens = Vec::new();
        let full = chat(
            &base_url,
            "llama3.1",
            "hi",
            &ChatOptions {
                stream: true,
                ..Default::default()
            },
            Some(&mut |t: &str| tokens.push(t.to_string())),
        )
        .unwrap();

        handle.join().unwrap();
        assert_eq!(full, "Hello");
        assert_eq!(tokens, vec!["Hel".to_string(), "Hello".to_string()]);
    }
}
