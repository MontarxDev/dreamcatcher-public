//! System Tesseract for scanned PDF pages.
//!
//! The desktop app renders each page to PNG in the webview and sends the bytes
//! here. If `tesseract` is on PATH it is used. English, French, Spanish, and
//! German language data download once into the app data directory when the
//! program is present but that data file is not. Nothing is installed into
//! the system.

use std::fs;
use std::io::{Read, Write};
use std::path::PathBuf;
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

const TESSDATA_FAST: &str = "https://github.com/tesseract-ocr/tessdata_fast/raw/4.1.0";

/// Manuscript languages whose traineddata DreamCatcher may download once.
pub fn downloadable_tess_lang(language: &str) -> Option<&'static str> {
    match language {
        "eng" => Some("eng"),
        "fra" => Some("fra"),
        "spa" => Some("spa"),
        "deu" => Some("deu"),
        _ => None,
    }
}

pub fn tessdata_url(lang: &str) -> Option<String> {
    downloadable_tess_lang(lang).map(|code| format!("{TESSDATA_FAST}/{code}.traineddata"))
}

static CANCEL: AtomicBool = AtomicBool::new(false);

pub fn ocr_cancel() {
    CANCEL.store(true, Ordering::SeqCst);
}

fn tessdata_dir() -> PathBuf {
    crate::paths::app_data_dir().join("tessdata")
}

fn traineddata_path(lang: &str) -> PathBuf {
    tessdata_dir().join(format!("{lang}.traineddata"))
}

pub enum TesseractProbe {
    Ready,
    Missing,
    Failed(String),
}

pub fn probe_tesseract() -> TesseractProbe {
    match crate::host_command::host_command("tesseract")
        .arg("--version")
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .output()
    {
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => TesseractProbe::Missing,
        Err(err) => TesseractProbe::Failed(err.to_string()),
        Ok(out) if out.status.success() => TesseractProbe::Ready,
        Ok(out) => {
            let detail = String::from_utf8_lossy(&out.stderr);
            let detail = detail.trim();
            TesseractProbe::Failed(if detail.is_empty() {
                format!("exit status {}", out.status)
            } else {
                detail.to_string()
            })
        }
    }
}

pub fn tesseract_installed() -> bool {
    matches!(probe_tesseract(), TesseractProbe::Ready)
}

pub fn ocr_unavailable_message(probe: &TesseractProbe) -> Option<String> {
    match probe {
        TesseractProbe::Ready => None,
        TesseractProbe::Missing => Some(
            "OCR isn't available. Install the Tesseract program (tesseract) and try again.".into(),
        ),
        TesseractProbe::Failed(detail) => Some(format!(
            "Tesseract is installed but could not start ({detail})."
        )),
    }
}

fn ensure_traineddata(lang: &str) -> Result<PathBuf, String> {
    let code = downloadable_tess_lang(lang)
        .ok_or_else(|| "That OCR language isn't supported.".to_string())?;
    let path = traineddata_path(code);
    if path.is_file() && fs::metadata(&path).map(|m| m.len() > 1000).unwrap_or(false) {
        return Ok(path);
    }
    if let Some(message) = ocr_unavailable_message(&probe_tesseract()) {
        return Err(message);
    }
    let url = tessdata_url(code).ok_or_else(|| "That OCR language isn't supported.".to_string())?;
    fs::create_dir_all(tessdata_dir()).map_err(|e| e.to_string())?;
    let response = ureq::get(&url)
        .timeout(Duration::from_secs(60))
        .call()
        .map_err(|_| {
            "OCR language data isn't installed, and it couldn't be downloaded. Check the connection and try again.".to_string()
        })?;
    if response.status() != 200 {
        return Err(format!(
            "OCR language data couldn't be downloaded (HTTP {}).",
            response.status()
        ));
    }
    let mut bytes: Vec<u8> = Vec::new();
    response
        .into_reader()
        .read_to_end(&mut bytes)
        .map_err(|e| e.to_string())?;
    if bytes.len() < 1000 || &bytes[0..4] == b"<!DO" || bytes.starts_with(b"<htm") {
        return Err("OCR language data download did not return a traineddata file.".into());
    }
    let tmp = path.with_extension("download");
    {
        let mut file = fs::File::create(&tmp).map_err(|e| e.to_string())?;
        file.write_all(&bytes).map_err(|e| e.to_string())?;
    }
    fs::rename(&tmp, &path).map_err(|e| e.to_string())?;
    Ok(path)
}

pub fn ocr_png(png: &[u8], language: &str) -> Result<String, String> {
    if let Some(message) = ocr_unavailable_message(&probe_tesseract()) {
        return Err(message);
    }
    let lang = if language.trim().is_empty() {
        "eng"
    } else {
        language.trim()
    };
    if !lang.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') {
        return Err("That OCR language isn't supported.".into());
    }
    CANCEL.store(false, Ordering::SeqCst);
    let dir = std::env::temp_dir().join(format!("dc-ocr-{}", std::process::id()));
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let image = dir.join("page.png");
    fs::write(&image, png).map_err(|e| e.to_string())?;
    let mut command = crate::host_command::host_command("tesseract");
    command
        .arg(&image)
        .arg("stdout")
        .arg("-l")
        .arg(lang)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    if downloadable_tess_lang(lang).is_some() {
        if let Ok(data) = ensure_traineddata(lang) {
            if let Some(parent) = data.parent() {
                command.arg("--tessdata-dir").arg(parent);
            }
        }
    }
    let mut child = command.spawn().map_err(|e| {
        if e.kind() == std::io::ErrorKind::NotFound {
            "OCR isn't available. Install the Tesseract program (tesseract) and try again."
                .to_string()
        } else {
            e.to_string()
        }
    })?;
    loop {
        if CANCEL.load(Ordering::SeqCst) {
            let _ = child.kill();
            let _ = fs::remove_file(&image);
            return Err("OCR cancelled".into());
        }
        match child.try_wait() {
            Ok(Some(status)) => {
                let mut stdout = String::new();
                if let Some(mut pipe) = child.stdout.take() {
                    let _ = pipe.read_to_string(&mut stdout);
                }
                let _ = fs::remove_file(&image);
                if !status.success() {
                    return Err("Tesseract could not read that page.".into());
                }
                return Ok(stdout);
            }
            Ok(None) => std::thread::sleep(Duration::from_millis(30)),
            Err(err) => return Err(err.to_string()),
        }
    }
}

pub fn ocr_available() -> bool {
    tesseract_installed()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    #[test]
    fn a_start_failure_is_not_reported_as_not_installed() {
        let msg = ocr_unavailable_message(&TesseractProbe::Failed(
            "libssl.so.3: cannot open shared object file".into(),
        ))
        .unwrap();
        assert!(msg.contains("could not start"));
        assert!(msg.contains("libssl.so.3"));
        assert!(!msg.contains("Install the Tesseract"));
    }

    #[test]
    fn unavailable_message_is_honest_when_tesseract_is_missing() {
        if tesseract_installed() {
            return;
        }
        let err = ocr_png(&[0x89, 0x50, 0x4e, 0x47], "eng").unwrap_err();
        assert!(err.contains("OCR isn't available"));
        assert!(err.contains("tesseract"));
        assert!(!err.to_lowercase().contains("success"));
    }

    #[test]
    fn rejects_a_language_code_that_is_not_a_name() {
        if !tesseract_installed() {
            return;
        }
        let err = ocr_png(b"not-a-png", "eng;rm").unwrap_err();
        assert!(err.contains("isn't supported"));
    }

    #[test]
    fn traineddata_paths_stay_inside_app_data() {
        for lang in ["eng", "fra", "spa", "deu"] {
            let path = traineddata_path(lang);
            assert!(path.ends_with(Path::new(&format!("tessdata/{lang}.traineddata"))));
            let url = tessdata_url(lang).unwrap();
            assert_eq!(
                url,
                format!(
                    "https://github.com/tesseract-ocr/tessdata_fast/raw/4.1.0/{lang}.traineddata"
                )
            );
            assert!(!url.contains(".."));
        }
        assert!(downloadable_tess_lang("eng;rm").is_none());
        assert!(downloadable_tess_lang("../eng").is_none());
        assert!(tessdata_url("ita").is_none());
    }
}
