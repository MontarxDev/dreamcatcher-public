//! Progress events for Ollama setup (`ollama-setup-progress`).

use serde::Serialize;
use tauri::{AppHandle, Emitter};

pub const EVENT_NAME: &str = "ollama-setup-progress";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OllamaSetupProgressEvent {
    pub phase: String,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bytes_received: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bytes_total: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub percent: Option<f64>,
}

pub fn emit_progress(
    app: &AppHandle,
    phase: &str,
    message: impl Into<String>,
    bytes_received: Option<u64>,
    bytes_total: Option<u64>,
    percent: Option<f64>,
) {
    let event = OllamaSetupProgressEvent {
        phase: phase.into(),
        message: message.into(),
        bytes_received,
        bytes_total,
        percent,
    };
    let _ = app.emit(EVENT_NAME, &event);
}
