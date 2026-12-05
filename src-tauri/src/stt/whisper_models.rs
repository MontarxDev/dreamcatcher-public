//! Local Whisper model store (offline voice).
//!
//! The webview never touches the network for Whisper: model files live in
//! `<app data>/models/stt/whisper/<repo>/…` and are read through
//! `stt_whisper_read_file`. The only network access is the explicit,
//! user-clicked `stt_whisper_download` (huggingface.co, one time). Files can
//! also be copied into the folder by hand (side-load) — nothing else needed.

use crate::paths;
use serde::Serialize;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter};

#[derive(Debug, Clone, Copy)]
pub struct WhisperModelSpec {
    pub id: &'static str,
    pub label: &'static str,
    pub repo: &'static str,
    pub approx_bytes: u64,
}

pub const WHISPER_MODELS: &[WhisperModelSpec] = &[
    WhisperModelSpec {
        id: "tiny.en",
        label: "Whisper tiny.en (fastest, lowest accuracy)",
        repo: "Xenova/whisper-tiny.en",
        approx_bytes: 42_000_000,
    },
    WhisperModelSpec {
        id: "base.en",
        label: "Whisper base.en (recommended)",
        repo: "Xenova/whisper-base.en",
        approx_bytes: 78_000_000,
    },
    WhisperModelSpec {
        id: "small.en",
        label: "Whisper small.en (best accuracy, slower)",
        repo: "Xenova/whisper-small.en",
        approx_bytes: 245_000_000,
    },
];

/// Files Transformers.js reads for a quantized Whisper pipeline.
/// `required == false` files may be absent.
pub const WHISPER_FILES: &[(&str, bool)] = &[
    ("config.json", true),
    ("preprocessor_config.json", true),
    ("tokenizer.json", true),
    ("tokenizer_config.json", true),
    ("generation_config.json", false),
    ("onnx/encoder_model_quantized.onnx", true),
    ("onnx/decoder_model_merged_quantized.onnx", true),
];

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WhisperModelInfo {
    pub id: String,
    pub label: String,
    pub repo: String,
    pub approx_bytes: u64,
    pub present: bool,
    pub path: String,
    pub missing: Vec<String>,
}

pub fn spec_by_id(id: &str) -> Option<&'static WhisperModelSpec> {
    WHISPER_MODELS.iter().find(|m| m.id == id)
}

pub fn spec_by_repo(repo: &str) -> Option<&'static WhisperModelSpec> {
    WHISPER_MODELS.iter().find(|m| m.repo == repo)
}

/// True only for a known repo + a known file name (blocks path traversal).
pub fn whisper_file_allowed(repo: &str, file: &str) -> bool {
    spec_by_repo(repo).is_some() && WHISPER_FILES.iter().any(|(f, _)| *f == file)
}

pub fn whisper_url(repo: &str, file: &str) -> String {
    format!("https://huggingface.co/{repo}/resolve/main/{file}")
}

pub fn model_dir_in(root: &Path, repo: &str) -> PathBuf {
    root.join("whisper").join(repo)
}

pub fn model_dir(repo: &str) -> PathBuf {
    model_dir_in(&paths::stt_models_dir(), repo)
}

/// Required files that are missing or empty under `root`.
pub fn missing_files_in(root: &Path, repo: &str) -> Vec<String> {
    let dir = model_dir_in(root, repo);
    WHISPER_FILES
        .iter()
        .filter(|(_, required)| *required)
        .filter(|(f, _)| {
            std::fs::metadata(dir.join(f))
                .map(|m| !m.is_file() || m.len() == 0)
                .unwrap_or(true)
        })
        .map(|(f, _)| (*f).to_string())
        .collect()
}

pub fn list_whisper_models_in(root: &Path) -> Vec<WhisperModelInfo> {
    WHISPER_MODELS
        .iter()
        .map(|m| {
            let missing = missing_files_in(root, m.repo);
            WhisperModelInfo {
                id: m.id.to_string(),
                label: m.label.to_string(),
                repo: m.repo.to_string(),
                approx_bytes: m.approx_bytes,
                present: missing.is_empty(),
                path: model_dir_in(root, m.repo).display().to_string(),
                missing,
            }
        })
        .collect()
}

pub fn list_whisper_models() -> Vec<WhisperModelInfo> {
    list_whisper_models_in(&paths::stt_models_dir())
}

/// A saved web page (captive portal / 403 / 404) is never a model file.
pub fn looks_like_html(head: &[u8]) -> bool {
    let s: Vec<u8> = head
        .iter()
        .copied()
        .skip_while(|b| b.is_ascii_whitespace())
        .take(15)
        .map(|b| b.to_ascii_lowercase())
        .collect();
    s.starts_with(b"<!doctype") || s.starts_with(b"<html") || s.starts_with(b"<?xml")
}

pub fn read_whisper_file_in(root: &Path, repo: &str, file: &str) -> Result<Vec<u8>, String> {
    if !whisper_file_allowed(repo, file) {
        return Err(format!("Not a Whisper model file: {repo}/{file}"));
    }
    let path = model_dir_in(root, repo).join(file);
    std::fs::read(&path).map_err(|e| format!("Missing {}: {e}", path.display()))
}

pub fn read_whisper_file(repo: &str, file: &str) -> Result<Vec<u8>, String> {
    read_whisper_file_in(&paths::stt_models_dir(), repo, file)
}

fn offline_hint(model_id: &str, dir: &Path) -> String {
    format!(
        "Could not download the {model_id} voice model (no internet?). Voice dictation itself works fully offline once the model is installed: connect once and press Download again, or copy the model files into {} (see docs/qa/voice-offline-audit-2026-10-01.md).",
        dir.display()
    )
}

/// One-time, user-initiated download from huggingface.co into the local store.
pub fn download_whisper_model(app: &AppHandle, model_id: &str) -> Result<WhisperModelInfo, String> {
    let spec = spec_by_id(model_id).ok_or_else(|| format!("Unknown Whisper model: {model_id}"))?;
    let root = paths::stt_models_dir();
    let dir = model_dir_in(&root, spec.repo);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let total_files = WHISPER_FILES.len() as u64;
    for (i, (file, required)) in WHISPER_FILES.iter().enumerate() {
        let dest = dir.join(file);
        if std::fs::metadata(&dest)
            .map(|m| m.len() > 0)
            .unwrap_or(false)
        {
            continue;
        }
        if let Some(parent) = dest.parent() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let url = whisper_url(spec.repo, file);
        let partial = dest.with_extension("partial");
        let resp = match ureq::get(&url).call() {
            Ok(r) => r,
            Err(ureq::Error::Status(404, _)) if !*required => continue,
            Err(e) => {
                let _ = std::fs::remove_file(&partial);
                return Err(format!("{} ({e})", offline_hint(model_id, &dir)));
            }
        };
        let total = resp
            .header("Content-Length")
            .and_then(|v| v.parse::<u64>().ok())
            .unwrap_or(0);
        let mut reader = resp.into_reader();
        let mut out = std::fs::File::create(&partial).map_err(|e| e.to_string())?;
        let mut buf = [0u8; 64 * 1024];
        let mut received = 0u64;
        let mut first = true;
        loop {
            let n = std::io::Read::read(&mut reader, &mut buf)
                .map_err(|e| format!("{} ({e})", offline_hint(model_id, &dir)))?;
            if n == 0 {
                break;
            }
            if first {
                first = false;
                if looks_like_html(&buf[..n]) {
                    drop(out);
                    let _ = std::fs::remove_file(&partial);
                    return Err(format!(
                        "Got a web page instead of model data for {file} (captive portal or proxy?). {}",
                        offline_hint(model_id, &dir)
                    ));
                }
            }
            std::io::Write::write_all(&mut out, &buf[..n]).map_err(|e| e.to_string())?;
            received += n as u64;
            let _ = app.emit(
                "stt://download-progress",
                serde_json::json!({
                    "modelId": format!("whisper:{model_id}"),
                    "file": file,
                    "fileIndex": i as u64,
                    "fileCount": total_files,
                    "bytesReceived": received,
                    "bytesTotal": total,
                }),
            );
        }
        std::io::Write::flush(&mut out).map_err(|e| e.to_string())?;
        drop(out);
        std::fs::rename(&partial, &dest).map_err(|e| e.to_string())?;
    }
    list_whisper_models()
        .into_iter()
        .find(|m| m.id == model_id)
        .ok_or_else(|| "Download finished but status missing.".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(name: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!("dc-whisper-{}-{}", name, std::process::id()));
        let _ = std::fs::remove_dir_all(&p);
        std::fs::create_dir_all(&p).unwrap();
        p
    }

    fn install(root: &Path, repo: &str) {
        let dir = model_dir_in(root, repo);
        for (f, _) in WHISPER_FILES {
            let p = dir.join(f);
            std::fs::create_dir_all(p.parent().unwrap()).unwrap();
            std::fs::write(p, b"x").unwrap();
        }
    }

    #[test]
    fn only_known_repos_and_files_are_readable() {
        assert!(whisper_file_allowed(
            "Xenova/whisper-base.en",
            "config.json"
        ));
        assert!(whisper_file_allowed(
            "Xenova/whisper-tiny.en",
            "onnx/encoder_model_quantized.onnx"
        ));
        assert!(!whisper_file_allowed(
            "Xenova/whisper-base.en",
            "../../etc/passwd"
        ));
        assert!(!whisper_file_allowed(
            "Xenova/whisper-base.en",
            "/etc/passwd"
        ));
        assert!(!whisper_file_allowed("evil/whisper", "config.json"));
        assert!(!whisper_file_allowed(
            "Xenova/whisper-base.en",
            "onnx/other.onnx"
        ));
    }

    #[test]
    fn url_points_at_huggingface_main() {
        assert_eq!(
            whisper_url("Xenova/whisper-base.en", "config.json"),
            "https://huggingface.co/Xenova/whisper-base.en/resolve/main/config.json"
        );
    }

    #[test]
    fn status_reports_missing_then_present() {
        let root = tmp("status");
        let before = list_whisper_models_in(&root);
        assert_eq!(before.len(), 3);
        assert!(before.iter().all(|m| !m.present));
        assert!(before[1].missing.contains(&"config.json".to_string()));
        install(&root, "Xenova/whisper-base.en");
        let after = list_whisper_models_in(&root);
        let base = after.iter().find(|m| m.id == "base.en").unwrap();
        assert!(base.present && base.missing.is_empty());
        assert!(!after.iter().find(|m| m.id == "tiny.en").unwrap().present);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn empty_or_partial_files_do_not_count_as_installed() {
        let root = tmp("empty");
        install(&root, "Xenova/whisper-tiny.en");
        let p =
            model_dir_in(&root, "Xenova/whisper-tiny.en").join("onnx/encoder_model_quantized.onnx");
        std::fs::write(&p, b"").unwrap();
        let m = list_whisper_models_in(&root);
        let tiny = m.iter().find(|m| m.id == "tiny.en").unwrap();
        assert!(!tiny.present);
        assert_eq!(
            tiny.missing,
            vec!["onnx/encoder_model_quantized.onnx".to_string()]
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn optional_generation_config_is_not_required() {
        let root = tmp("optional");
        install(&root, "Xenova/whisper-base.en");
        std::fs::remove_file(
            model_dir_in(&root, "Xenova/whisper-base.en").join("generation_config.json"),
        )
        .unwrap();
        assert!(
            list_whisper_models_in(&root)
                .iter()
                .find(|m| m.id == "base.en")
                .unwrap()
                .present
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn read_returns_bytes_and_rejects_traversal() {
        let root = tmp("read");
        install(&root, "Xenova/whisper-base.en");
        assert_eq!(
            read_whisper_file_in(&root, "Xenova/whisper-base.en", "config.json").unwrap(),
            b"x"
        );
        assert!(read_whisper_file_in(&root, "Xenova/whisper-base.en", "../x").is_err());
        assert!(read_whisper_file_in(&root, "Xenova/whisper-small.en", "config.json").is_err());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn html_error_pages_are_detected() {
        assert!(looks_like_html(b"<!DOCTYPE html><html>"));
        assert!(looks_like_html(b"  \n<html lang=en>"));
        assert!(!looks_like_html(b"{\"model_type\":\"whisper\"}"));
        assert!(!looks_like_html(&[0x08, 0x07, 0x12, 0x00]));
    }

    #[test]
    fn offline_hint_names_the_folder_and_says_voice_is_offline() {
        let h = offline_hint(
            "base.en",
            Path::new("/data/models/stt/whisper/Xenova/whisper-base.en"),
        );
        assert!(h.contains("/data/models/stt/whisper/Xenova/whisper-base.en"));
        assert!(h.contains("offline"));
    }
}
