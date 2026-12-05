//! Import safety (tester round, item 17): DreamCatcher never writes to the
//! file you imported. It can pick the file with the desktop's own picker (so
//! it knows which folder it came from) and save a separate numbered working
//! copy ("<name> — DreamCatcher V1.md", V2, …) next to it or in a folder you
//! choose. Files are created with `create_new`, so an existing file is never
//! overwritten.
use std::fs::{self, OpenOptions};
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};

const IMPORT_EXTENSIONS: &[&str] = &["zip", "json", "txt", "md", "markdown", "docx", "pdf", "rtf", "odt"];
const MAX_IMPORT_BYTES: u64 = 200 * 1024 * 1024;
const MAX_VERSIONS: u32 = 999;

fn allowed_import(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| IMPORT_EXTENSIONS.contains(&e.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

/// File-name-safe stem (keeps letters incl. accents, digits, spaces, - _ .).
pub fn safe_stem(stem: &str) -> String {
    let cleaned: String = stem
        .chars()
        .map(|c| {
            if c.is_alphanumeric() || " -_.()'".contains(c) {
                c
            } else {
                '_'
            }
        })
        .collect();
    let trimmed = cleaned.trim().trim_matches('.').trim();
    let short: String = trimmed.chars().take(80).collect();
    if short.is_empty() {
        "Manuscript".into()
    } else {
        short
    }
}

pub fn working_copy_name(stem: &str, version: u32) -> String {
    format!("{} — DreamCatcher V{}.md", safe_stem(stem), version)
}

/// Write the next free V-number in `dir`; never replaces an existing file.
pub fn write_next_version(dir: &Path, stem: &str, contents: &[u8]) -> Result<PathBuf, String> {
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    for v in 1..=MAX_VERSIONS {
        let path = dir.join(working_copy_name(stem, v));
        match OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(mut f) => {
                f.write_all(contents).map_err(|e| e.to_string())?;
                return Ok(path);
            }
            Err(e) if e.kind() == ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e.to_string()),
        }
    }
    Err("Too many working copies in this folder".into())
}

/// Desktop file picker (zenity / kdialog). `Ok(None)` = cancelled;
/// `Err` = no picker installed (the app falls back to its own file chooser).
#[tauri::command]
pub fn pick_manuscript_file() -> Result<Option<String>, String> {
    let pattern = "*.zip *.json *.txt *.md *.markdown *.docx *.pdf *.rtf *.odt";
    let zen_filter = format!("--file-filter=Projects and manuscripts | {pattern}");
    let candidates: Vec<(&str, Vec<String>)> = vec![
        (
            "zenity",
            vec![
                "--file-selection".into(),
                "--title=Import a project or manuscript".into(),
                zen_filter,
            ],
        ),
        (
            "kdialog",
            vec!["--getopenfilename".into(), ".".into(), pattern.into()],
        ),
    ];
    for (cmd, args) in candidates {
        let output = match crate::host_command::host_command(cmd).args(&args).output() {
            Ok(o) => o,
            Err(_) => continue,
        };
        if output.status.success() {
            let s = String::from_utf8_lossy(&output.stdout).trim().to_string();
            return Ok(if s.is_empty() { None } else { Some(s) });
        }
        if output.status.code() == Some(1) {
            return Ok(None);
        }
    }
    Err("no-picker".into())
}

/// Read a picked project archive or manuscript (read-only; allowed types only).
#[tauri::command]
pub fn read_manuscript_file(path: String) -> Result<Vec<u8>, String> {
    let p = PathBuf::from(&path);
    if !allowed_import(&p) {
        return Err("Not a supported import file".into());
    }
    let meta = fs::metadata(&p).map_err(|e| e.to_string())?;
    if meta.len() > MAX_IMPORT_BYTES {
        return Err("File is too large to import".into());
    }
    fs::read(&p).map_err(|e| e.to_string())
}

/// Save a numbered working copy. `dir` = None → DreamCatcher's exports folder.
#[tauri::command]
pub fn write_working_copy(
    dir: Option<String>,
    stem: String,
    contents: String,
) -> Result<String, String> {
    let target = match dir.filter(|d| !d.trim().is_empty()) {
        Some(d) => PathBuf::from(d),
        None => {
            crate::paths::ensure_app_dirs().map_err(|e| e.to_string())?;
            crate::paths::app_data_dir().join("exports")
        }
    };
    let path = write_next_version(&target, &stem, contents.as_bytes())?;
    Ok(path.to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_are_numbered_and_safe() {
        assert_eq!(
            working_copy_name("Harvest King", 1),
            "Harvest King — DreamCatcher V1.md"
        );
        assert_eq!(working_copy_name("a/b\\c", 2), "a_b_c — DreamCatcher V2.md");
        assert_eq!(
            working_copy_name("  ", 1),
            "Manuscript — DreamCatcher V1.md"
        );
    }

    #[test]
    fn never_overwrites_the_original_or_an_earlier_copy() {
        let dir = std::env::temp_dir().join(format!("dc-wc-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let original = dir.join("Harvest.docx");
        fs::write(&original, b"ORIGINAL").unwrap();
        let v1 = write_next_version(&dir, "Harvest", b"one").unwrap();
        let v2 = write_next_version(&dir, "Harvest", b"two").unwrap();
        assert!(v1.ends_with("Harvest — DreamCatcher V1.md"));
        assert!(v2.ends_with("Harvest — DreamCatcher V2.md"));
        assert_eq!(fs::read(&original).unwrap(), b"ORIGINAL");
        assert_eq!(fs::read(&v1).unwrap(), b"one");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn only_supported_import_types_can_be_read() {
        assert!(allowed_import(Path::new("/x/Book.DOCX")));
        assert!(allowed_import(Path::new("/x/Novel.zip")));
        assert!(allowed_import(Path::new("/x/Novel.json")));
        assert!(!allowed_import(Path::new("/home/me/.ssh/id_rsa")));
        assert!(read_manuscript_file("/etc/passwd".into()).is_err());
    }
}
