use std::path::{Path, PathBuf};

/// Folder for one project's on-disk files (pictures and any other saved assets).
pub fn project_storage_dir(data_root: &Path, project_id: &str) -> PathBuf {
    data_root
        .join("projects")
        .join(sanitize_project_id(project_id))
}

pub fn sanitize_project_id(id: &str) -> String {
    id.chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect()
}

/// XDG data directory: ~/.local/share/DreamCatcher
pub fn app_data_dir() -> PathBuf {
    dirs::data_dir()
        .unwrap_or_else(|| PathBuf::from(".").join(".local").join("share"))
        .join("DreamCatcher")
}

pub fn database_path() -> PathBuf {
    app_data_dir().join("dreamcatcher.db")
}

pub fn cache_dir() -> PathBuf {
    dirs::cache_dir()
        .unwrap_or_else(|| PathBuf::from(".").join(".cache"))
        .join("DreamCatcher")
}

pub fn stt_models_dir() -> PathBuf {
    app_data_dir().join("models").join("stt")
}

pub fn stt_lib_dir() -> PathBuf {
    app_data_dir().join("models").join("stt").join("lib")
}

pub fn stt_debug_wav_path() -> PathBuf {
    cache_dir().join("stt").join("last.wav")
}

pub fn stt_sessions_dir() -> PathBuf {
    cache_dir().join("stt").join("sessions")
}

pub fn logs_dir() -> PathBuf {
    app_data_dir().join("logs")
}

pub fn backups_dir() -> PathBuf {
    app_data_dir().join("backups")
}

pub fn crash_log_path() -> PathBuf {
    logs_dir().join("crash.log")
}

pub fn session_path() -> PathBuf {
    logs_dir().join("session.json")
}

pub fn deps_install_log_path() -> PathBuf {
    logs_dir().join("deps-install.log")
}

pub fn analyze_story_log_path() -> PathBuf {
    logs_dir().join("analyze-story.log")
}

/// Cache for Ollama tarball download + elevated helper script.
pub fn ollama_install_cache_dir() -> PathBuf {
    cache_dir().join("ollama-install")
}

/// Setup log: ~/.local/share/DreamCatcher/logs/ollama-setup.log
pub fn ollama_setup_log_path() -> PathBuf {
    logs_dir().join("ollama-setup.log")
}

const LOG_MAX_BYTES: u64 = 256 * 1024;

/// Append timestamped lines to deps-install.log; keep file under ~256 KB.
pub fn append_deps_install_log(lines: &[String]) -> Result<(), String> {
    append_log_file(&deps_install_log_path(), lines)
}

/// Append timestamped lines to analyze-story.log; keep file under ~256 KB.
pub fn append_analyze_story_log(lines: &[String]) -> Result<(), String> {
    append_log_file(&analyze_story_log_path(), lines)
}

/// Append timestamped lines to ollama-setup.log; keep file under ~256 KB.
pub fn append_ollama_setup_log(lines: &[String]) -> Result<(), String> {
    append_log_file(&ollama_setup_log_path(), lines)
}

fn append_log_file(path: &std::path::Path, lines: &[String]) -> Result<(), String> {
    use std::io::Write;
    std::fs::create_dir_all(logs_dir()).map_err(|e| e.to_string())?;
    let ts = chrono_like_timestamp();
    let mut file = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)
        .map_err(|e| e.to_string())?;
    for line in lines {
        writeln!(file, "[{ts}] {line}").map_err(|e| e.to_string())?;
    }
    drop(file);
    trim_log_file(path, LOG_MAX_BYTES)?;
    Ok(())
}

fn chrono_like_timestamp() -> String {
    use std::time::{SystemTime, UNIX_EPOCH};
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    format!("unix:{secs}")
}

fn trim_log_file(path: &std::path::Path, max_bytes: u64) -> Result<(), String> {
    let meta = match std::fs::metadata(path) {
        Ok(m) => m,
        Err(_) => return Ok(()),
    };
    if meta.len() <= max_bytes {
        return Ok(());
    }
    let text = std::fs::read_to_string(path).map_err(|e| e.to_string())?;
    let keep = (max_bytes as usize) / 2;
    let trimmed = if text.len() > keep {
        text[text.len() - keep..].to_string()
    } else {
        text
    };
    // Start at a line boundary when possible
    let body = trimmed
        .find('\n')
        .map(|i| trimmed[i + 1..].to_string())
        .unwrap_or(trimmed);
    std::fs::write(path, body).map_err(|e| e.to_string())
}

pub fn ensure_app_dirs() -> std::io::Result<()> {
    let root = app_data_dir();
    std::fs::create_dir_all(root.join("exports"))?;
    std::fs::create_dir_all(root.join("thumbnails"))?;
    std::fs::create_dir_all(root.join("projects"))?;
    std::fs::create_dir_all(logs_dir())?;
    std::fs::create_dir_all(backups_dir())?;
    std::fs::create_dir_all(stt_models_dir())?;
    std::fs::create_dir_all(stt_lib_dir())?;
    std::fs::create_dir_all(cache_dir().join("stt"))?;
    std::fs::create_dir_all(stt_sessions_dir())?;
    std::fs::create_dir_all(ollama_install_cache_dir())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn database_path_ends_with_dreamcatcher_db() {
        let path = database_path();
        assert!(
            path.ends_with("DreamCatcher/dreamcatcher.db")
                || path.ends_with("DreamCatcher\\dreamcatcher.db")
        );
    }

    #[test]
    fn deps_log_path_under_logs() {
        let path = deps_install_log_path();
        assert!(
            path.ends_with("DreamCatcher/logs/deps-install.log")
                || path.ends_with("DreamCatcher\\logs\\deps-install.log")
        );
    }

    #[test]
    fn analyze_log_path_under_logs() {
        let path = analyze_story_log_path();
        assert!(
            path.ends_with("DreamCatcher/logs/analyze-story.log")
                || path.ends_with("DreamCatcher\\logs\\analyze-story.log")
        );
    }

    #[test]
    fn ollama_setup_log_path_under_logs() {
        let path = ollama_setup_log_path();
        assert!(
            path.ends_with("DreamCatcher/logs/ollama-setup.log")
                || path.ends_with("DreamCatcher\\logs\\ollama-setup.log")
        );
    }

    #[test]
    fn ollama_install_cache_under_cache() {
        let path = ollama_install_cache_dir();
        assert!(
            path.ends_with("DreamCatcher/ollama-install")
                || path.ends_with("DreamCatcher\\ollama-install")
        );
    }
}
