use crate::stt::models::{vosk_lib_path, vosk_model_dir};
use libloading::{Library, Symbol};
use once_cell::sync::Lazy;
use std::ffi::{CStr, CString};
use std::os::raw::{c_char, c_int};
use std::path::Path;
use std::sync::Mutex;

type ModelNew = unsafe fn(*const c_char) -> *mut std::ffi::c_void;
type ModelFree = unsafe fn(*mut std::ffi::c_void);
type RecNew = unsafe fn(*mut std::ffi::c_void, f32) -> *mut std::ffi::c_void;
type RecAcceptS = unsafe fn(*mut std::ffi::c_void, *const i16, c_int) -> c_int;
type RecFinal = unsafe fn(*mut std::ffi::c_void) -> *const c_char;
type RecFree = unsafe fn(*mut std::ffi::c_void);

struct VoskApi {
    _lib: Library,
    model_new: ModelNew,
    model_free: ModelFree,
    rec_new: RecNew,
    rec_accept_s: RecAcceptS,
    rec_final: RecFinal,
    rec_free: RecFree,
}

static API: Lazy<Mutex<Option<VoskApi>>> = Lazy::new(|| Mutex::new(None));

fn load_api() -> Result<(), String> {
    let mut slot = API.lock().unwrap();
    if slot.is_some() {
        return Ok(());
    }
    let lib_path = vosk_lib_path().ok_or_else(|| {
        "Vosk library missing. Download “Vosk native library” in Settings → Voice.".to_string()
    })?;
    unsafe {
        let lib = Library::new(&lib_path).map_err(|e| {
            format!(
                "Failed to load {}: {e}. Re-download the Vosk library.",
                lib_path.display()
            )
        })?;
        let model_new: Symbol<ModelNew> = lib
            .get(b"vosk_model_new")
            .map_err(|e| format!("vosk_model_new: {e}"))?;
        let model_free: Symbol<ModelFree> = lib
            .get(b"vosk_model_free")
            .map_err(|e| format!("vosk_model_free: {e}"))?;
        let rec_new: Symbol<RecNew> = lib
            .get(b"vosk_recognizer_new")
            .map_err(|e| format!("vosk_recognizer_new: {e}"))?;
        let rec_accept_s: Symbol<RecAcceptS> = lib
            .get(b"vosk_recognizer_accept_waveform_s")
            .map_err(|e| format!("vosk_recognizer_accept_waveform_s: {e}"))?;
        let rec_final: Symbol<RecFinal> = lib
            .get(b"vosk_recognizer_final_result")
            .map_err(|e| format!("vosk_recognizer_final_result: {e}"))?;
        let rec_free: Symbol<RecFree> = lib
            .get(b"vosk_recognizer_free")
            .map_err(|e| format!("vosk_recognizer_free: {e}"))?;

        *slot = Some(VoskApi {
            model_new: *model_new,
            model_free: *model_free,
            rec_new: *rec_new,
            rec_accept_s: *rec_accept_s,
            rec_final: *rec_final,
            rec_free: *rec_free,
            _lib: lib,
        });
    }
    Ok(())
}

fn parse_vosk_text(json: &str) -> String {
    if let Ok(v) = serde_json::from_str::<serde_json::Value>(json) {
        if let Some(t) = v.get("text").and_then(|x| x.as_str()) {
            return t.trim().to_string();
        }
        if let Some(t) = v.get("partial").and_then(|x| x.as_str()) {
            return t.trim().to_string();
        }
    }
    json.trim().to_string()
}

/// Transcribe 16 kHz mono PCM s16le samples with Vosk.
pub fn transcribe_vosk_i16(pcm: &[i16]) -> Result<String, String> {
    load_api()?;
    let model_dir = vosk_model_dir().ok_or_else(|| {
        "Vosk model missing. Download “Vosk small English” in Settings → Voice.".to_string()
    })?;
    transcribe_with_model(&model_dir, pcm)
}

fn transcribe_with_model(model_dir: &Path, pcm: &[i16]) -> Result<String, String> {
    let api_guard = API.lock().unwrap();
    let api = api_guard
        .as_ref()
        .ok_or_else(|| "Vosk API not loaded".to_string())?;

    let path = CString::new(model_dir.to_string_lossy().as_bytes())
        .map_err(|_| "Invalid Vosk model path".to_string())?;

    unsafe {
        let model = (api.model_new)(path.as_ptr());
        if model.is_null() {
            return Err("Failed to open Vosk model.".into());
        }
        let rec = (api.rec_new)(model, 16000.0);
        if rec.is_null() {
            (api.model_free)(model);
            return Err("Failed to create Vosk recognizer.".into());
        }

        const CHUNK: usize = 4000;
        for chunk in pcm.chunks(CHUNK) {
            let _ = (api.rec_accept_s)(rec, chunk.as_ptr(), chunk.len() as c_int);
        }

        let ptr = (api.rec_final)(rec);
        let text = if ptr.is_null() {
            String::new()
        } else {
            parse_vosk_text(&CStr::from_ptr(ptr).to_string_lossy())
        };

        (api.rec_free)(rec);
        (api.model_free)(model);

        if text.is_empty() {
            Err("Heard silence or could not understand speech. Try again closer to the mic.".into())
        } else {
            Ok(text)
        }
    }
}

pub fn vosk_ready() -> bool {
    vosk_lib_path().is_some() && vosk_model_dir().is_some()
}
