use std::fs;
use std::path::PathBuf;

fn exports_dir() -> PathBuf {
    crate::paths::app_data_dir().join("exports")
}

const EXPORT_EXTENSIONS: &[&str] = &[".zip", ".docx", ".pdf", ".md", ".txt", ".epub"];

/// Keep a manuscript or project-archive export name. Unknown extensions become `.zip`.
pub fn export_filename(filename: &str) -> String {
    let safe: String = filename
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect();
    let lower = safe.to_lowercase();
    if let Some(ext) = EXPORT_EXTENSIONS.iter().find(|ext| lower.ends_with(*ext)) {
        if safe.len() > ext.len() {
            return safe;
        }
    }
    format!("{safe}.zip")
}

/// Write an export under XDG exports/. Never touches secrets.json.
#[tauri::command]
pub fn write_export_file(filename: String, contents: Vec<u8>) -> Result<String, String> {
    crate::paths::ensure_app_dirs().map_err(|e| e.to_string())?;
    let name = export_filename(&filename);
    let path = exports_dir().join(&name);
    fs::write(&path, contents).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn manuscript_extensions_are_kept_and_zip_is_the_default() {
        assert_eq!(export_filename("Night_Book.docx"), "Night_Book.docx");
        assert_eq!(export_filename("Night Book.pdf"), "Night_Book.pdf");
        assert_eq!(export_filename("notes.md"), "notes.md");
        assert_eq!(export_filename("notes.txt"), "notes.txt");
        assert_eq!(export_filename("book.epub"), "book.epub");
        assert_eq!(export_filename("archive.zip"), "archive.zip");
        assert_eq!(export_filename("archive"), "archive.zip");
        assert_eq!(export_filename("nope.exe"), "nope.exe.zip");
        assert_eq!(export_filename("a.zip"), "a.zip");
    }
}
