use crate::stt::{
    capture_cancel, capture_is_paused, capture_level, capture_pause, capture_resume, capture_start,
    capture_stop, cleanup_stale_sessions, download_model, download_whisper_model,
    list_input_devices, list_models, list_whisper_models, probe_mic, read_whisper_file,
    resolve_engine, save_debug_wav, session_cleanup, session_info, session_read_chunk,
    session_save_debug_wav, session_transcribe_vosk, transcribe_vosk_i16, vosk_ready,
    CaptureSessionInfo, EngineChoice, InputDevice, ModelInfo, ModelStatus, ResolvedEngine,
    WhisperModelInfo, MAX_CHUNK_SAMPLES,
};
use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use serde::{Deserialize, Serialize};
use tauri::AppHandle;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SttVoskArgs {
    /// Base64-encoded PCM s16le mono @ 16 kHz
    pub pcm_base64: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SttDebugWavArgs {
    /// Base64-encoded float32 LE mono @ 16 kHz
    pub f32_base64: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SttStatusDto {
    pub vosk_ready: bool,
    pub models: ModelStatus,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SttResolveDto {
    pub engine: String,
}

#[tauri::command]
pub fn stt_status() -> SttStatusDto {
    SttStatusDto {
        vosk_ready: vosk_ready(),
        models: list_models(),
    }
}

/// Installed state of the local Whisper models (no network).
#[tauri::command]
pub fn stt_whisper_status() -> Vec<WhisperModelInfo> {
    list_whisper_models()
}

/// One-time, user-initiated download of a Whisper model into the local store.
#[tauri::command]
pub async fn stt_whisper_download(
    app: AppHandle,
    model_id: String,
) -> Result<WhisperModelInfo, String> {
    tauri::async_runtime::spawn_blocking(move || download_whisper_model(&app, &model_id))
        .await
        .map_err(|e| e.to_string())?
}

/// Raw bytes of one model file from the local store (binary IPC, no base64).
#[tauri::command]
pub fn stt_whisper_read_file(repo: String, file: String) -> Result<tauri::ipc::Response, String> {
    read_whisper_file(&repo, &file).map(tauri::ipc::Response::new)
}

#[tauri::command]
pub fn stt_list_models() -> ModelStatus {
    list_models()
}

#[tauri::command]
pub fn stt_download_model(app: AppHandle, model_id: String) -> Result<ModelInfo, String> {
    download_model(app, &model_id)
}

#[tauri::command]
pub fn stt_resolve_engine(engine: Option<EngineChoice>) -> Result<SttResolveDto, String> {
    let resolved = resolve_engine(engine.unwrap_or(EngineChoice::Auto))?;
    let name = match resolved {
        ResolvedEngine::Whisper => "whisper",
        ResolvedEngine::Vosk => "vosk",
    };
    Ok(SttResolveDto {
        engine: name.into(),
    })
}

#[tauri::command]
pub fn stt_transcribe_vosk(args: SttVoskArgs) -> Result<String, String> {
    let bytes = B64
        .decode(args.pcm_base64.trim())
        .map_err(|e| format!("Invalid PCM data: {e}"))?;
    if bytes.len() < 2 {
        return Err("Recording too short.".into());
    }
    if !bytes.len().is_multiple_of(2) {
        return Err("PCM byte length must be even (s16le).".into());
    }
    let mut pcm = Vec::with_capacity(bytes.len() / 2);
    for chunk in bytes.chunks_exact(2) {
        pcm.push(i16::from_le_bytes([chunk[0], chunk[1]]));
    }
    transcribe_vosk_i16(&pcm)
}

#[tauri::command]
pub fn stt_save_debug_wav(args: SttDebugWavArgs) -> Result<String, String> {
    let bytes = B64
        .decode(args.f32_base64.trim())
        .map_err(|e| format!("Invalid audio data: {e}"))?;
    if bytes.len() < 4 || !bytes.len().is_multiple_of(4) {
        return Err("Invalid float32 PCM payload.".into());
    }
    let mut samples = Vec::with_capacity(bytes.len() / 4);
    for chunk in bytes.chunks_exact(4) {
        samples.push(f32::from_le_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]));
    }
    save_debug_wav(&samples)
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SttProbeDto {
    pub ok: bool,
    pub device: Option<InputDevice>,
    pub device_count: usize,
    pub message: String,
}

#[tauri::command]
pub fn stt_list_input_devices() -> Result<Vec<InputDevice>, String> {
    list_input_devices()
}

#[tauri::command]
pub fn stt_probe_mic() -> SttProbeDto {
    match list_input_devices() {
        Ok(devices) if !devices.is_empty() => {
            let device = probe_mic().ok().or_else(|| {
                devices
                    .iter()
                    .find(|d| d.is_default)
                    .cloned()
                    .or_else(|| devices.first().cloned())
            });
            let name = device
                .as_ref()
                .map(|d| {
                    if d.is_default {
                        format!("{} (default)", d.name)
                    } else {
                        d.name.clone()
                    }
                })
                .unwrap_or_else(|| "unknown".into());
            SttProbeDto {
                ok: true,
                device_count: devices.len(),
                message: format!(
                    "{} input device(s) available via host audio. Using “{}”.",
                    devices.len(),
                    name
                ),
                device,
            }
        }
        Ok(_) => SttProbeDto {
            ok: false,
            device: None,
            device_count: 0,
            message: "No microphone detected. Plug in a mic or check Settings → Sound. Installing audio packages cannot create a physical microphone.".into(),
        },
        Err(e) => SttProbeDto {
            ok: false,
            device: None,
            device_count: 0,
            message: e,
        },
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SttCaptureStartArgs {
    pub device_id: Option<String>,
}

#[tauri::command]
pub fn stt_capture_start(app: AppHandle, args: SttCaptureStartArgs) -> Result<(), String> {
    let _ = cleanup_stale_sessions();
    capture_start(app, args.device_id)
}

#[tauri::command]
pub fn stt_capture_stop() -> Result<CaptureSessionInfo, String> {
    capture_stop()
}

#[tauri::command]
pub fn stt_capture_cancel() {
    capture_cancel();
}

#[tauri::command]
pub fn stt_capture_pause() -> Result<(), String> {
    capture_pause()
}

#[tauri::command]
pub fn stt_capture_resume() -> Result<(), String> {
    capture_resume()
}

#[tauri::command]
pub fn stt_capture_level() -> f32 {
    capture_level()
}

#[tauri::command]
pub fn stt_capture_is_paused() -> bool {
    capture_is_paused()
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SttSessionChunkArgs {
    pub session_id: String,
    pub offset_samples: u64,
    pub length_samples: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SttSessionChunkDto {
    pub f32_base64: String,
    pub max_chunk_samples: u64,
}

#[tauri::command]
pub fn stt_session_read_chunk(args: SttSessionChunkArgs) -> Result<SttSessionChunkDto, String> {
    let f32_base64 =
        session_read_chunk(&args.session_id, args.offset_samples, args.length_samples)?;
    Ok(SttSessionChunkDto {
        f32_base64,
        max_chunk_samples: MAX_CHUNK_SAMPLES,
    })
}

#[tauri::command]
pub fn stt_session_info(session_id: String) -> Result<CaptureSessionInfo, String> {
    session_info(&session_id)
}

#[tauri::command]
pub fn stt_session_cleanup(session_id: String) -> Result<(), String> {
    session_cleanup(&session_id)
}

#[tauri::command]
pub fn stt_session_save_debug_wav(session_id: String) -> Result<String, String> {
    session_save_debug_wav(&session_id)
}

#[tauri::command]
pub fn stt_session_transcribe_vosk(session_id: String) -> Result<String, String> {
    session_transcribe_vosk(&session_id)
}
