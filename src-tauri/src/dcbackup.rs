//! `.dcbackup` paths from a double-click or a second AppImage launch.
//!
//! The first process records launch arguments. A later process is handed
//! to the already-running app, which emits `dcbackup-open`. The page
//! confirms, then reads the file. Nothing is restored until that confirm.

use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

const MAX_BACKUP_BYTES: u64 = 256 * 1024 * 1024;

static PENDING: Mutex<Vec<String>> = Mutex::new(Vec::new());

/// Absolute `.dcbackup` paths. Flags, relative paths, and other files are ignored.
pub fn dcbackup_paths(args: &[String]) -> Vec<String> {
    let mut out = Vec::new();
    for arg in args {
        if let Some(path) = normalize_dcbackup_arg(arg) {
            if !out.iter().any(|seen| seen == &path) {
                out.push(path);
            }
        }
    }
    out
}

pub fn note_launch_args() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let found = dcbackup_paths(&args);
    if found.is_empty() {
        return;
    }
    if let Ok(mut pending) = PENDING.lock() {
        for path in found {
            if !pending.iter().any(|seen| seen == &path) {
                pending.push(path);
            }
        }
    }
}

#[tauri::command]
pub fn take_pending_dcbackup() -> Vec<String> {
    PENDING
        .lock()
        .map(|mut pending| std::mem::take(&mut *pending))
        .unwrap_or_default()
}

#[tauri::command]
pub fn read_dcbackup_file(path: String) -> Result<String, String> {
    let raw = PathBuf::from(path.trim());
    if !raw.is_absolute() {
        return Err("Open a backup from its file path.".into());
    }
    let canon = fs::canonicalize(&raw).map_err(|_| "That backup file could not be opened.".to_string())?;
    let name = canon
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("");
    if !name.ends_with(".dcbackup") {
        return Err("That file is not a DreamCatcher backup.".into());
    }
    let meta = fs::metadata(&canon).map_err(|e| e.to_string())?;
    if !meta.is_file() || meta.len() == 0 || meta.len() > MAX_BACKUP_BYTES {
        return Err("That backup file could not be opened.".into());
    }
    fs::read_to_string(&canon).map_err(|e| e.to_string())
}

fn normalize_dcbackup_arg(arg: &str) -> Option<String> {
    let raw = arg.trim();
    if raw.is_empty() || raw.starts_with('-') {
        return None;
    }
    let path = if raw.starts_with("file:") {
        file_url_to_path(raw)?
    } else {
        raw.to_string()
    };
    let buf = PathBuf::from(&path);
    if !buf.is_absolute() {
        return None;
    }
    let name = buf.file_name()?.to_str()?;
    if !name.ends_with(".dcbackup") {
        return None;
    }
    Some(path)
}

fn file_url_to_path(raw: &str) -> Option<String> {
    let rest = raw.strip_prefix("file://")?;
    let rest = rest.split(['?', '#']).next().unwrap_or(rest);
    let path = rest.strip_prefix("localhost").unwrap_or(rest);
    if !path.starts_with('/') {
        return None;
    }
    Some(percent_decode(path))
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(hex) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                if let Ok(value) = u8::from_str_radix(hex, 16) {
                    out.push(value);
                    i += 3;
                    continue;
                }
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_absolute_dcbackup_paths_and_file_urls() {
        let args = vec![
            "dreamcatcher".into(),
            "--flag".into(),
            "/home/writer/Novel.dcbackup".into(),
            "notes.txt".into(),
            "file:///home/writer/My%20Draft.dcbackup".into(),
            "file://localhost/tmp/other.dcbackup".into(),
            "/tmp/not-a-backup.json".into(),
        ];
        assert_eq!(
            dcbackup_paths(&args),
            vec![
                "/home/writer/Novel.dcbackup".to_string(),
                "/home/writer/My Draft.dcbackup".to_string(),
                "/tmp/other.dcbackup".to_string(),
            ]
        );
    }

    #[test]
    fn read_refuses_a_non_backup_path() {
        let err = read_dcbackup_file("/etc/passwd".into()).unwrap_err();
        assert!(err.contains("not a DreamCatcher backup") || err.contains("could not be opened"));
    }
}
