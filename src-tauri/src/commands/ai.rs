//! Tauri commands for the Rust-side AI HTTP proxy.
//!
//! The WebView never sees API keys: every command below reads secrets via
//! `crate::secrets::get_key` (through `crate::ai::chat`) and only ever
//! returns text / data URLs to the frontend.

use crate::ai::{self, chat::ChatRequest, Provider};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter};

/// Event emitted while streaming a chat response. Payload carries the
/// cumulative text so far (not just the latest delta).
pub const CHAT_TOKEN_EVENT: &str = "ai://chat-token";

/// Event emitted while pulling an Ollama model. Payload carries the raw
/// `/api/pull` progress line plus a derived `percent` (see
/// `ai::ollama::PullProgress`).
pub const OLLAMA_PULL_PROGRESS_EVENT: &str = "ai://ollama-pull-progress";

/// Best-effort cancellation registry for in-flight `ai_ollama_pull` calls,
/// keyed by `requestId`. There is no server-side cancel endpoint on
/// Ollama's `/api/pull`, so cancelling just stops reading the stream and
/// drops the connection (see `ai::ollama::pull_model`).
static OLLAMA_PULL_CANCEL_FLAGS: once_cell::sync::Lazy<Mutex<HashMap<String, Arc<AtomicBool>>>> =
    once_cell::sync::Lazy::new(|| Mutex::new(HashMap::new()));

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiChatArgs {
    pub request_id: String,
    pub provider: String,
    pub model: String,
    #[serde(default)]
    pub system: Option<String>,
    pub prompt: String,
    #[serde(default)]
    pub temperature: Option<f64>,
    #[serde(default)]
    pub max_tokens: Option<u32>,
    #[serde(default)]
    pub stream: bool,
    /// Ollama only: ask the daemon for JSON (`format: "json"`).
    #[serde(default)]
    pub json_format: bool,
    #[serde(default)]
    pub base_url: Option<String>,
    /// Exact hostnames from Settings → Trusted custom hosts (SEC-001).
    #[serde(default)]
    pub allowed_custom_hosts: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiChatResult {
    pub text: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct AiChatTokenEvent {
    request_id: String,
    text: String,
}

#[tauri::command]
pub async fn ai_chat(app: AppHandle, args: AiChatArgs) -> Result<AiChatResult, String> {
    tauri::async_runtime::spawn_blocking(move || -> Result<AiChatResult, String> {
        let provider = Provider::parse(&args.provider)?;
        let request_id = args.request_id.clone();
        let stream = args.stream;
        let req = ChatRequest {
            provider,
            model: args.model,
            prompt: args.prompt,
            system: args.system,
            temperature: args.temperature,
            max_tokens: args.max_tokens,
            stream,
            json_format: args.json_format,
            base_url: args.base_url,
            allowed_custom_hosts: args.allowed_custom_hosts,
        };

        let text = if stream {
            let mut on_token = move |text: &str| {
                let _ = app.emit(
                    CHAT_TOKEN_EVENT,
                    AiChatTokenEvent {
                        request_id: request_id.clone(),
                        text: text.to_string(),
                    },
                );
            };
            ai::chat::run_chat(&req, Some(&mut on_token))?
        } else {
            ai::chat::run_chat(&req, None)?
        };

        Ok(AiChatResult { text })
    })
    .await
    .unwrap_or_else(|e| Err(format!("ai_chat task panicked: {e}")))
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiListModelsArgs {
    pub provider: String,
    #[serde(default)]
    pub base_url: Option<String>,
    #[serde(default)]
    pub allowed_custom_hosts: Vec<String>,
}

#[tauri::command]
pub async fn ai_list_models(args: AiListModelsArgs) -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let provider = Provider::parse(&args.provider)?;
        ai::chat::list_models(
            provider,
            args.base_url.as_deref(),
            &args.allowed_custom_hosts,
        )
    })
    .await
    .unwrap_or_else(|e| Err(format!("ai_list_models task panicked: {e}")))
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiTestConnectionArgs {
    pub provider: String,
    #[serde(default)]
    pub model: Option<String>,
    #[serde(default)]
    pub base_url: Option<String>,
    #[serde(default)]
    pub allowed_custom_hosts: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiTestConnectionResult {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

/// Test connectivity for a provider. Never fails at the Tauri-command
/// level — connection problems are reported via `{ ok: false, error }`
/// (mirrors `openaiCompatTestConnection` / `testAnthropicConnection` /
/// `testGeminiConnection` on the FE, which never throw either).
#[tauri::command]
pub async fn ai_test_connection(args: AiTestConnectionArgs) -> AiTestConnectionResult {
    // `model` isn't required to list models for any provider today; kept in
    // the API for forward-compat with providers where connectivity checks
    // may become model-specific.
    let AiTestConnectionArgs {
        provider,
        model: _model,
        base_url,
        allowed_custom_hosts,
    } = args;

    let result = tauri::async_runtime::spawn_blocking(move || {
        let provider = Provider::parse(&provider)?;
        ai::chat::test_connection(provider, base_url.as_deref(), &allowed_custom_hosts)
    })
    .await
    .unwrap_or_else(|e| Err(format!("ai_test_connection task panicked: {e}")));

    match result {
        Ok(()) => AiTestConnectionResult {
            ok: true,
            error: None,
        },
        Err(e) => AiTestConnectionResult {
            ok: false,
            error: Some(e),
        },
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiImageGenerateArgs {
    pub provider: String,
    pub model: String,
    pub prompt: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiImageGenerateResult {
    pub data_url: String,
}

#[tauri::command]
pub async fn ai_image_generate(args: AiImageGenerateArgs) -> Result<AiImageGenerateResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let provider = Provider::parse(&args.provider)?;
        let data_url = ai::chat::generate_image(provider, &args.model, &args.prompt)?;
        Ok(AiImageGenerateResult { data_url })
    })
    .await
    .unwrap_or_else(|e| Err(format!("ai_image_generate task panicked: {e}")))
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiOllamaPullArgs {
    pub request_id: String,
    pub model: String,
    #[serde(default)]
    pub base_url: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct AiOllamaPullProgressEvent {
    request_id: String,
    status: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    completed: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    total: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    percent: Option<u32>,
}

/// Pull (download) an Ollama model, emitting `ai://ollama-pull-progress`
/// events as the NDJSON stream comes in. `base_url` is validated against
/// the loopback allowlist inside `ai::ollama::pull_model`; never reads or
/// requires an API key.
#[tauri::command]
pub async fn ai_ollama_pull(app: AppHandle, args: AiOllamaPullArgs) -> Result<(), String> {
    let AiOllamaPullArgs {
        request_id,
        model,
        base_url,
    } = args;

    let cancel_flag = Arc::new(AtomicBool::new(false));
    OLLAMA_PULL_CANCEL_FLAGS
        .lock()
        .unwrap()
        .insert(request_id.clone(), cancel_flag.clone());

    let emit_request_id = request_id.clone();
    let result = tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
        let base_url = ai::ollama::resolve_base_url(base_url.as_deref());
        ai::ollama::pull_model(&base_url, &model, |progress| {
            let _ = app.emit(
                OLLAMA_PULL_PROGRESS_EVENT,
                AiOllamaPullProgressEvent {
                    request_id: emit_request_id.clone(),
                    status: progress.status.clone(),
                    completed: progress.completed,
                    total: progress.total,
                    percent: progress.percent,
                },
            );
            !cancel_flag.load(Ordering::Relaxed)
        })
    })
    .await
    .unwrap_or_else(|e| Err(format!("ai_ollama_pull task panicked: {e}")));

    OLLAMA_PULL_CANCEL_FLAGS.lock().unwrap().remove(&request_id);
    result
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiOllamaPullCancelArgs {
    pub request_id: String,
}

/// Best-effort cancel for an in-flight `ai_ollama_pull` call. No-op if the
/// request has already finished or was never started.
#[tauri::command]
pub fn ai_ollama_pull_cancel(args: AiOllamaPullCancelArgs) {
    if let Some(flag) = OLLAMA_PULL_CANCEL_FLAGS
        .lock()
        .unwrap()
        .get(&args.request_id)
    {
        flag.store(true, Ordering::Relaxed);
    }
}
