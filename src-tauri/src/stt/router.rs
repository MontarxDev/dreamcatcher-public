use crate::stt::vosk_engine::vosk_ready;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum EngineChoice {
    Auto,
    Whisper,
    Vosk,
}

impl Default for EngineChoice {
    fn default() -> Self {
        Self::Auto
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ResolvedEngine {
    Whisper,
    Vosk,
}

/// Resolve which engine should run. Whisper (Transformers.js) is always available
/// in the webview after first model fetch; Vosk requires downloaded native assets.
pub fn resolve_engine(choice: EngineChoice) -> Result<ResolvedEngine, String> {
    match choice {
        EngineChoice::Whisper => Ok(ResolvedEngine::Whisper),
        EngineChoice::Vosk => {
            if !vosk_ready() {
                return Err(
                    "Vosk not ready. Download the Vosk model and native library in Settings → Voice."
                        .into(),
                );
            }
            Ok(ResolvedEngine::Vosk)
        }
        EngineChoice::Auto => {
            // Prefer local Whisper WASM; use Vosk only when user has it and we
            // explicitly want low-RAM — Auto still prefers Whisper for accuracy.
            Ok(ResolvedEngine::Whisper)
        }
    }
}
