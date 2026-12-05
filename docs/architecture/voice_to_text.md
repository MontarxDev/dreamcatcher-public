# Voice-to-Text architecture

Canonical product plan: [`docs/plans/voice-to-text.md`](../plans/voice-to-text.md).

## Engines (v1)

| Engine | Role | Where it runs |
|--------|------|----------------|
| **Whisper** (primary) | Accurate English dictation | Webview via `@xenova/transformers` (local WASM/ONNX, free, offline after first download) |
| **Vosk** (fallback) | Low-RAM native path | Rust + dynamically loaded `libvosk.so` + model under XDG |

> **Build note:** Compiling whisper.cpp against system ALSA still requires `cmake` + `libasound2-dev` on the **build host** (`scripts/check-build-deps.sh`). End users never install those. v1 uses Transformers.js Whisper; native whisper.cpp remains deferred.

## Capture (Linux / AppImage)

**Host audio**, not WebKit `getUserMedia` (WebKitGTK often throws `OverconstrainedError: Invalid constraint`).

| Piece | Implementation |
|-------|----------------|
| Device list | Rust `stt_list_input_devices` via `pactl` / `wpctl` |
| Mic probe (dependency gate) | Rust `stt_probe_mic` |
| Record | Rust `stt_capture_start/stop/cancel` via `pw-record` (preferred) or `parec` → 16 kHz mono s16 → f32 |
| Level meter | Event `stt://level` `{ level }` |

Browser preview still uses `getUserMedia` as a fallback.

## Tauri commands

- `stt_status`, `stt_list_models`, `stt_download_model` (Vosk assets)
- `stt_resolve_engine`, `stt_transcribe_vosk`, `stt_save_debug_wav`
- `stt_list_input_devices`, `stt_probe_mic`
- `stt_capture_start`, `stt_capture_stop`, `stt_capture_cancel`, `stt_capture_level`

## Events

- `stt://download-progress` `{ modelId, bytesReceived, bytesTotal }`
- `stt://level` `{ level }`

## Frontend

- `src/domain/stt/*` — capture, whisper client, transcript insert helpers
- `src/components/voice/*` — MicButton, VoiceTextarea, VoiceFieldFrame
- `src/stores/sttStore.ts` — single active dictation session
- Settings → Voice tab

## Privacy

Audio and transcripts stay local. Never written to SQLite or project exports.
Whisper model files are cached by Transformers.js under the browser/webview cache; Vosk assets live in `~/.local/share/DreamCatcher/models/stt/`.
