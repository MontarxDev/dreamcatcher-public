//! In-app Ollama setup: detect, install into DreamCatcher's own folder
//! (resumable, no password), and run it only while DreamCatcher is open.

pub mod allowlist;
pub mod checksum;
pub mod detect;
pub mod download;
pub mod extract;
pub mod install;
pub mod managed;
pub mod progress;

pub use detect::{detect, OllamaDetectResult};
pub use install::{
    ensure_running, install_cancel, install_preview, install_start, OllamaCancelOutcome,
    OllamaEnsureOutcome, OllamaInstallOutcome, OllamaInstallPreview,
};
