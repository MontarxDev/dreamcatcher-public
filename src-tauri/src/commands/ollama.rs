use crate::ollama::{
    detect, ensure_running, install_cancel, install_preview, install_start, OllamaCancelOutcome,
    OllamaDetectResult, OllamaEnsureOutcome, OllamaInstallOutcome, OllamaInstallPreview,
};
use crate::paths::{append_ollama_setup_log, ollama_setup_log_path};
use serde::Deserialize;
use tauri::AppHandle;

#[tauri::command]
pub fn ollama_detect() -> OllamaDetectResult {
    detect()
}

#[tauri::command]
pub fn ollama_install_preview() -> Result<OllamaInstallPreview, String> {
    install_preview()
}

/// Long-running: download + elevate. Runs on blocking pool so UI can receive progress events.
#[tauri::command]
pub async fn ollama_install_start(app: AppHandle) -> OllamaInstallOutcome {
    tauri::async_runtime::spawn_blocking(move || install_start(app))
        .await
        .unwrap_or_else(|e| OllamaInstallOutcome {
            ok: false,
            code: "spawn_failed".into(),
            message: format!("Install task failed: {e}"),
        })
}

#[tauri::command]
pub fn ollama_install_cancel() -> OllamaCancelOutcome {
    install_cancel()
}

#[tauri::command]
pub async fn ollama_ensure_running() -> OllamaEnsureOutcome {
    tauri::async_runtime::spawn_blocking(ensure_running)
        .await
        .unwrap_or_else(|e| OllamaEnsureOutcome {
            ok: false,
            code: "spawn_failed".into(),
            message: format!("Ensure-running task failed: {e}"),
        })
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OllamaAppendLogArgs {
    pub lines: Vec<String>,
}

#[tauri::command]
pub fn ollama_append_log(args: OllamaAppendLogArgs) -> Result<String, String> {
    append_ollama_setup_log(&args.lines)?;
    Ok(ollama_setup_log_path().display().to_string())
}

// ─── DreamCatcher's own local AI (runs only while the app is open) ──────────

#[derive(Debug, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct LocalAiStartArgs {
    /// The writer's chosen Ollama models folder (Settings), if any.
    #[serde(default)]
    pub models_dir: Option<String>,
}

#[tauri::command]
pub fn local_ai_status() -> crate::ollama::managed::LocalAiStatus {
    crate::ollama::managed::global().status()
}

#[tauri::command]
pub async fn local_ai_start(
    args: Option<LocalAiStartArgs>,
) -> Result<crate::ollama::managed::LocalAiStatus, String> {
    let args = args.unwrap_or_default();
    tauri::async_runtime::spawn_blocking(move || {
        use crate::ollama::managed;
        let home = dirs::home_dir().unwrap_or_else(|| std::path::PathBuf::from("."));
        let env = std::env::var_os("OLLAMA_MODELS").map(std::path::PathBuf::from);
        let models = managed::resolve_models_dir(args.models_dir.as_deref(), env, &home);
        let r = managed::global().start(
            &models,
            &managed::http_ready,
            std::time::Duration::from_secs(30),
        );
        let _ = append_ollama_setup_log(&[match &r {
            Ok(s) => format!(
                "local_ai start ok pid={:?} url={:?} models={}",
                s.pid,
                s.base_url,
                models.display()
            ),
            Err(e) => format!("local_ai start failed: {e}"),
        }]);
        r
    })
    .await
    .map_err(|e| format!("Start task failed: {e}"))?
}

#[tauri::command]
pub async fn local_ai_stop() -> crate::ollama::managed::LocalAiStatus {
    tauri::async_runtime::spawn_blocking(|| {
        let m = crate::ollama::managed::global();
        let pids = m.stop();
        let _ = append_ollama_setup_log(&[format!("local_ai stop pids={pids:?}")]);
        m.status()
    })
    .await
    .unwrap_or_default()
}
