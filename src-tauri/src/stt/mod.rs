//! Speech-to-text helpers: model downloads, optional Vosk native engine,
//! host mic capture (PipeWire/Pulse), and WAV persistence.
//! Whisper ASR runs in the webview (`@xenova/transformers`).
//! See docs/architecture/voice_to_text.md.

mod capture;
mod devices;
mod models;
mod resample;
mod router;
mod vosk_engine;
pub mod whisper_models;

pub use capture::{
    capture_cancel, capture_is_paused, capture_level, capture_pause, capture_resume, capture_start,
    capture_stop, cleanup_stale_sessions, session_cleanup, session_info, session_read_chunk,
    session_save_debug_wav, session_transcribe_vosk, CaptureSessionInfo, MAX_CHUNK_SAMPLES,
};
pub use devices::{list_input_devices, probe_mic, InputDevice};
pub use models::{download_model, list_models, save_debug_wav, ModelInfo, ModelStatus};
pub use router::{resolve_engine, EngineChoice, ResolvedEngine};
pub use vosk_engine::{transcribe_vosk_i16, vosk_ready};
pub use whisper_models::{
    download_whisper_model, list_whisper_models, read_whisper_file, WhisperModelInfo,
};
