use crate::paths;
use crate::stt::resample::f32_to_i16_pcm;
use serde::Serialize;
use std::io::Write;
use std::path::PathBuf;
use tauri::{AppHandle, Emitter};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelInfo {
    pub id: String,
    pub label: String,
    pub engine: String,
    pub bytes: u64,
    pub present: bool,
    pub path: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelStatus {
    pub models: Vec<ModelInfo>,
    pub vosk_lib_present: bool,
    pub vosk_ready: bool,
}

#[derive(Clone, Copy)]
pub struct DownloadableModel {
    pub id: &'static str,
    pub label: &'static str,
    pub engine: &'static str,
    pub url: &'static str,
    pub relative_path: &'static str,
    pub bytes: u64,
    pub kind: ModelKind,
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum ModelKind {
    VoskZip,
    VoskLib,
}

pub const DOWNLOADABLE_MODELS: &[DownloadableModel] = &[
    DownloadableModel {
        id: "vosk-small-en",
        label: "Vosk small English (low-RAM fallback)",
        engine: "vosk",
        url: "https://alphacephei.com/vosk/models/vosk-model-small-en-us-0.15.zip",
        relative_path: "vosk-model-small-en-us-0.15",
        bytes: 40_000_000,
        kind: ModelKind::VoskZip,
    },
    DownloadableModel {
        id: "vosk-lib-linux",
        label: "Vosk native library (Linux x86_64)",
        engine: "vosk",
        url: "https://github.com/alphacep/vosk-api/releases/download/v0.3.45/vosk-linux-x86_64-0.3.45.zip",
        relative_path: "lib/libvosk.so",
        bytes: 15_000_000,
        kind: ModelKind::VoskLib,
    },
];

pub fn list_models() -> ModelStatus {
    let models = DOWNLOADABLE_MODELS
        .iter()
        .map(|m| {
            let path = paths::stt_models_dir().join(m.relative_path);
            let present = match m.kind {
                ModelKind::VoskLib => {
                    paths::stt_lib_dir().join("libvosk.so").is_file() || path.is_file()
                }
                ModelKind::VoskZip => path.is_dir(),
            };
            ModelInfo {
                id: m.id.to_string(),
                label: m.label.to_string(),
                engine: m.engine.to_string(),
                bytes: m.bytes,
                present,
                path: path.display().to_string(),
            }
        })
        .collect();
    let vosk_lib_present = vosk_lib_path().is_some();
    let vosk_ready = vosk_lib_present && vosk_model_dir().is_some();
    ModelStatus {
        models,
        vosk_lib_present,
        vosk_ready,
    }
}

pub fn download_model(app: AppHandle, model_id: &str) -> Result<ModelInfo, String> {
    let meta = DOWNLOADABLE_MODELS
        .iter()
        .find(|m| m.id == model_id)
        .ok_or_else(|| format!("Unknown model: {model_id}"))?;

    let dest_root = paths::stt_models_dir();
    std::fs::create_dir_all(&dest_root).map_err(|e| e.to_string())?;

    match meta.kind {
        ModelKind::VoskZip => {
            let zip_path = dest_root.join(format!("{}.zip", meta.id));
            download_file(&app, meta.id, meta.url, &zip_path)?;
            extract_zip(&zip_path, &dest_root)?;
            let _ = std::fs::remove_file(&zip_path);
            let expected = dest_root.join(meta.relative_path);
            if !expected.is_dir() {
                return Err(format!(
                    "Vosk model extract missing folder {}",
                    expected.display()
                ));
            }
        }
        ModelKind::VoskLib => {
            let zip_path = dest_root.join("vosk-lib.zip");
            download_file(&app, meta.id, meta.url, &zip_path)?;
            let lib_dir = paths::stt_lib_dir();
            extract_zip(&zip_path, &lib_dir)?;
            let _ = std::fs::remove_file(&zip_path);
            if let Some(found) = find_file_named(&lib_dir, "libvosk.so") {
                let target = lib_dir.join("libvosk.so");
                if found != target {
                    let _ = std::fs::copy(&found, &target);
                }
            }
            if !lib_dir.join("libvosk.so").is_file() {
                return Err("libvosk.so not found in Vosk library archive.".into());
            }
        }
    }

    list_models()
        .models
        .into_iter()
        .find(|m| m.id == meta.id)
        .ok_or_else(|| "Model download finished but status missing.".into())
}

pub fn save_debug_wav(mono_16k_f32: &[f32]) -> Result<String, String> {
    let path = paths::stt_debug_wav_path();
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let spec = hound::WavSpec {
        channels: 1,
        sample_rate: 16_000,
        bits_per_sample: 16,
        sample_format: hound::SampleFormat::Int,
    };
    let mut writer = hound::WavWriter::create(&path, spec).map_err(|e| e.to_string())?;
    for s in f32_to_i16_pcm(mono_16k_f32) {
        writer.write_sample(s).map_err(|e| e.to_string())?;
    }
    writer.finalize().map_err(|e| e.to_string())?;
    Ok(path.display().to_string())
}

fn download_file(app: &AppHandle, model_id: &str, url: &str, dest: &PathBuf) -> Result<(), String> {
    if let Some(parent) = dest.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let partial = dest.with_extension("partial");
    let response = ureq::get(url)
        .call()
        .map_err(|e| format!("Download failed: {e}"))?;
    let total = response
        .header("Content-Length")
        .and_then(|v| v.parse::<u64>().ok())
        .unwrap_or(0);
    let mut reader = response.into_reader();
    let mut file = std::fs::File::create(&partial).map_err(|e| e.to_string())?;
    let mut buf = [0u8; 64 * 1024];
    let mut received: u64 = 0;
    loop {
        let n = std::io::Read::read(&mut reader, &mut buf).map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        file.write_all(&buf[..n]).map_err(|e| e.to_string())?;
        received += n as u64;
        let _ = app.emit(
            "stt://download-progress",
            serde_json::json!({
                "modelId": model_id,
                "bytesReceived": received,
                "bytesTotal": total,
            }),
        );
    }
    file.flush().map_err(|e| e.to_string())?;
    drop(file);
    std::fs::rename(&partial, dest).map_err(|e| e.to_string())?;
    Ok(())
}

fn extract_zip(zip_path: &PathBuf, dest_dir: &PathBuf) -> Result<(), String> {
    std::fs::create_dir_all(dest_dir).map_err(|e| e.to_string())?;
    let file = std::fs::File::open(zip_path).map_err(|e| e.to_string())?;
    let mut archive = zip::ZipArchive::new(file).map_err(|e| e.to_string())?;
    for i in 0..archive.len() {
        let mut file = archive.by_index(i).map_err(|e| e.to_string())?;
        let outpath = match file.enclosed_name() {
            Some(p) => dest_dir.join(p),
            None => continue,
        };
        if file.name().ends_with('/') {
            std::fs::create_dir_all(&outpath).map_err(|e| e.to_string())?;
        } else {
            if let Some(parent) = outpath.parent() {
                std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            let mut outfile = std::fs::File::create(&outpath).map_err(|e| e.to_string())?;
            std::io::copy(&mut file, &mut outfile).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

fn find_file_named(root: &PathBuf, name: &str) -> Option<PathBuf> {
    let mut stack = vec![root.clone()];
    while let Some(dir) = stack.pop() {
        let Ok(entries) = std::fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                stack.push(path);
            } else if path.file_name().and_then(|s| s.to_str()) == Some(name) {
                return Some(path);
            }
        }
    }
    None
}

pub fn vosk_model_dir() -> Option<PathBuf> {
    let p = paths::stt_models_dir().join("vosk-model-small-en-us-0.15");
    if p.is_dir() {
        Some(p)
    } else {
        None
    }
}

pub fn vosk_lib_path() -> Option<PathBuf> {
    let a = paths::stt_lib_dir().join("libvosk.so");
    if a.is_file() {
        return Some(a);
    }
    let b = paths::stt_models_dir().join("lib").join("libvosk.so");
    if b.is_file() {
        Some(b)
    } else {
        None
    }
}
