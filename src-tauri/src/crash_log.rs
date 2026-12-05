//! Local crash log. Frontend errors, unhandled rejections, and Rust panics
//! are appended here. The file stays small, stays on disk, and is scrubbed
//! so manuscript text, prompts, and secrets are not written.

use serde::{Deserialize, Serialize};
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};

pub const CRASH_LOG_MAX_BYTES: u64 = 64 * 1024;
const REDACTED: &str = "[redacted]";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SessionFile {
    pub clean: bool,
    #[serde(default)]
    pub started_at: String,
    #[serde(default)]
    pub last_backup_at: Option<String>,
    #[serde(default)]
    pub last_error: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CrashNotice {
    pub unexpected: bool,
    pub last_backup_at: Option<String>,
    pub last_error: Option<String>,
}

pub fn scrub(input: &str) -> String {
    let clipped = clip_chars(input, 4_000);
    let mut out = String::new();
    for (i, line) in clipped.split('\n').enumerate() {
        if i > 0 {
            out.push('\n');
        }
        out.push_str(&scrub_line(line));
    }
    clip_chars(&out, 500)
}

fn scrub_line(line: &str) -> String {
    if !is_frame(line) && is_prose(line) {
        return REDACTED.to_string();
    }
    let mut text = redact_json_fields(line);
    text = redact_prefixed_tokens(&text);
    text = redact_assignments(&text);
    redact_long_quotes(&text)
}

fn is_frame(line: &str) -> bool {
    let t = line.trim_start();
    t.starts_with("at ")
        || line.contains(".ts:")
        || line.contains(".tsx:")
        || line.contains(".rs:")
        || line.contains(".js:")
}

fn is_prose(line: &str) -> bool {
    let trimmed = line.trim();
    let chars = trimmed.chars().count();
    let letters = trimmed.chars().filter(|c| c.is_alphabetic()).count();
    chars > 80 && trimmed.contains(' ') && letters > 40
}

fn redact_json_fields(line: &str) -> String {
    const KEYS: &[&str] = &[
        "body",
        "prompt",
        "content",
        "text",
        "manuscript",
        "datajson",
        "data_json",
        "secret",
        "apikey",
        "api_key",
        "authorization",
        "password",
        "token",
        "messages",
    ];
    let chars: Vec<char> = line.chars().collect();
    let mut out = String::new();
    let mut i = 0;
    while i < chars.len() {
        if chars[i] == '"' {
            if let Some((key, after_key)) = read_json_key(&chars, i) {
                let key_l = key.to_ascii_lowercase();
                if KEYS.contains(&key_l.as_str()) {
                    if let Some((value_end, _value)) = read_json_string_value(&chars, after_key) {
                        out.push('"');
                        out.push_str(&key);
                        out.push_str("\": \"");
                        out.push_str(REDACTED);
                        out.push('"');
                        i = value_end;
                        continue;
                    }
                }
            }
        }
        out.push(chars[i]);
        i += 1;
    }
    out
}

fn read_json_key(chars: &[char], start: usize) -> Option<(String, usize)> {
    if chars.get(start) != Some(&'"') {
        return None;
    }
    let mut i = start + 1;
    let mut key = String::new();
    while i < chars.len() {
        if chars[i] == '"' {
            let mut j = i + 1;
            while j < chars.len() && chars[j].is_whitespace() {
                j += 1;
            }
            if chars.get(j) == Some(&':') {
                return Some((key, j + 1));
            }
            return None;
        }
        key.push(chars[i]);
        i += 1;
        if key.len() > 40 {
            return None;
        }
    }
    None
}

fn read_json_string_value(chars: &[char], start: usize) -> Option<(usize, String)> {
    let mut i = start;
    while i < chars.len() && chars[i].is_whitespace() {
        i += 1;
    }
    if chars.get(i) != Some(&'"') {
        return None;
    }
    i += 1;
    let mut value = String::new();
    while i < chars.len() {
        if chars[i] == '\\' {
            value.push('\\');
            i += 1;
            if i < chars.len() {
                value.push(chars[i]);
                i += 1;
            }
            continue;
        }
        if chars[i] == '"' {
            return Some((i + 1, value));
        }
        value.push(chars[i]);
        i += 1;
    }
    None
}

fn redact_prefixed_tokens(line: &str) -> String {
    let prefixes = ["sk-", "xai-", "gsk_", "AIza", "github_pat_"];
    let chars: Vec<char> = line.chars().collect();
    let mut out = String::new();
    let mut i = 0;
    while i < chars.len() {
        let rest: String = chars[i..].iter().collect();
        let mut matched = false;
        for prefix in prefixes {
            if rest.starts_with(prefix) {
                out.push_str(REDACTED);
                i += prefix.chars().count();
                while i < chars.len() && is_token_char(chars[i]) {
                    i += 1;
                }
                matched = true;
                break;
            }
        }
        if matched {
            continue;
        }
        if rest.len() >= 7 && rest[..7].eq_ignore_ascii_case("bearer ") {
            out.push_str("Bearer ");
            out.push_str(REDACTED);
            i += 7;
            while i < chars.len() && !chars[i].is_whitespace() {
                i += 1;
            }
            continue;
        }
        out.push(chars[i]);
        i += 1;
    }
    out
}

fn is_token_char(c: char) -> bool {
    c.is_ascii_alphanumeric() || c == '_' || c == '-' || c == '.'
}

fn redact_assignments(line: &str) -> String {
    const KEYS: &[&str] = &[
        "api_key",
        "apikey",
        "token",
        "secret",
        "password",
        "authorization",
    ];
    let chars: Vec<char> = line.chars().collect();
    // Keys are ASCII, so a lowercase copy stays aligned with `chars`.
    let lower_c: Vec<char> = chars
        .iter()
        .collect::<String>()
        .to_ascii_lowercase()
        .chars()
        .collect();
    let mut out = String::new();
    let mut i = 0;
    while i < chars.len() {
        let mut hit: Option<usize> = None;
        for key in KEYS {
            let key_c: Vec<char> = key.chars().collect();
            if lower_c.len() >= i + key_c.len() && lower_c[i..i + key_c.len()] == key_c[..] {
                let boundary_ok = i == 0
                    || !lower_c[i - 1].is_ascii_alphanumeric();
                if boundary_ok {
                    hit = Some(key_c.len());
                    break;
                }
            }
        }
        if let Some(key_len) = hit {
            let mut j = i + key_len;
            while j < chars.len() && chars[j].is_whitespace() {
                j += 1;
            }
            if chars.get(j) == Some(&'=') || chars.get(j) == Some(&':') {
                j += 1;
                while j < chars.len() && chars[j].is_whitespace() {
                    j += 1;
                }
                let value_start = j;
                while j < chars.len() && !chars[j].is_whitespace() && chars[j] != ',' && chars[j] != '}'
                {
                    j += 1;
                }
                if j > value_start {
                    for c in &chars[i..i + key_len] {
                        out.push(*c);
                    }
                    out.push('=');
                    out.push_str(REDACTED);
                    i = j;
                    continue;
                }
            }
        }
        out.push(chars[i]);
        i += 1;
    }
    out
}

fn redact_long_quotes(line: &str) -> String {
    let chars: Vec<char> = line.chars().collect();
    let mut out = String::new();
    let mut i = 0;
    while i < chars.len() {
        if chars[i] == '"' || chars[i] == '\'' {
            let quote = chars[i];
            let mut j = i + 1;
            let mut value = String::new();
            let mut closed = false;
            while j < chars.len() {
                if chars[j] == quote {
                    closed = true;
                    break;
                }
                value.push(chars[j]);
                j += 1;
            }
            if closed && value.chars().count() > 40 {
                out.push(quote);
                out.push_str(REDACTED);
                out.push(quote);
                i = j + 1;
                continue;
            }
        }
        out.push(chars[i]);
        i += 1;
    }
    out
}

fn clip_chars(input: &str, max: usize) -> String {
    let count = input.chars().count();
    if count <= max {
        return input.to_string();
    }
    let mut s: String = input.chars().take(max).collect();
    s.push('…');
    s
}

pub fn append_log(path: &Path, kind: &str, message: &str) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let kind = if kind == "panic" { "panic" } else { "frontend" };
    let scrubbed = scrub(message).replace('\n', " | ");
    let ts = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let mut file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)
        .map_err(|e| e.to_string())?;
    writeln!(file, "[{ts}] {kind}: {scrubbed}").map_err(|e| e.to_string())?;
    drop(file);
    trim_log(path, CRASH_LOG_MAX_BYTES)
}

fn trim_log(path: &Path, max_bytes: u64) -> Result<(), String> {
    let meta = match fs::metadata(path) {
        Ok(m) => m,
        Err(_) => return Ok(()),
    };
    if meta.len() <= max_bytes {
        return Ok(());
    }
    let text = fs::read_to_string(path).map_err(|e| e.to_string())?;
    let keep = (max_bytes as usize) / 2;
    let mut start = text.len().saturating_sub(keep);
    while start < text.len() && !text.is_char_boundary(start) {
        start += 1;
    }
    let trimmed = text[start..].to_string();
    let body = trimmed
        .find('\n')
        .map(|i| trimmed[i + 1..].to_string())
        .unwrap_or(trimmed);
    fs::write(path, body).map_err(|e| e.to_string())
}

pub fn last_error_line(path: &Path) -> Option<String> {
    let text = fs::read_to_string(path).ok()?;
    text.lines()
        .rev()
        .find(|l| !l.trim().is_empty())
        .map(|s| s.to_string())
}

fn read_session(path: &Path) -> Option<SessionFile> {
    let text = fs::read_to_string(path).ok()?;
    serde_json::from_str(&text).ok()
}

fn write_session(path: &Path, session: &SessionFile) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let text = serde_json::to_string(session).map_err(|e| e.to_string())?;
    crate::backup::write_bytes_atomic(
        path.parent().unwrap_or_else(|| Path::new(".")),
        path.file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("session.json"),
        text.as_bytes(),
    )
    .map(|_| ())
}

pub fn begin_session(session_path: &Path, log_path: &Path) -> Result<CrashNotice, String> {
    let previous = read_session(session_path);
    let unexpected = previous.as_ref().is_some_and(|s| !s.clean);
    let last_error = previous
        .as_ref()
        .and_then(|s| s.last_error.clone())
        .or_else(|| last_error_line(log_path));
    let notice = CrashNotice {
        unexpected,
        last_backup_at: previous.as_ref().and_then(|s| s.last_backup_at.clone()),
        last_error: if unexpected { last_error } else { None },
    };
    let next = SessionFile {
        clean: false,
        started_at: chrono::Utc::now().to_rfc3339(),
        last_backup_at: notice.last_backup_at.clone(),
        last_error: None,
    };
    write_session(session_path, &next)?;
    Ok(notice)
}

pub fn note_backup(session_path: &Path, taken_at: &str) -> Result<(), String> {
    let mut session = read_session(session_path).unwrap_or(SessionFile {
        clean: false,
        started_at: String::new(),
        last_backup_at: None,
        last_error: None,
    });
    session.last_backup_at = Some(taken_at.to_string());
    write_session(session_path, &session)
}

pub fn note_error(session_path: &Path, message: &str) -> Result<(), String> {
    let mut session = read_session(session_path).unwrap_or(SessionFile {
        clean: false,
        started_at: String::new(),
        last_backup_at: None,
        last_error: None,
    });
    session.last_error = Some(scrub(message).replace('\n', " | "));
    write_session(session_path, &session)
}

pub fn mark_clean(session_path: &Path) -> Result<(), String> {
    let mut session = read_session(session_path).unwrap_or(SessionFile {
        clean: true,
        started_at: String::new(),
        last_backup_at: None,
        last_error: None,
    });
    session.clean = true;
    write_session(session_path, &session)
}

pub fn install_panic_hook() {
    let default_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        static GUARD: AtomicBool = AtomicBool::new(false);
        if !GUARD.swap(true, Ordering::SeqCst) {
            let msg = format!("{info}");
            let log = crate::paths::crash_log_path();
            let session = crate::paths::session_path();
            let _ = append_log(&log, "panic", &msg);
            let _ = note_error(&session, &msg);
            GUARD.store(false, Ordering::SeqCst);
        }
        default_hook(info);
    }));
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_path(label: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "dc-crash-{label}-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn scrub_removes_secrets_prompts_and_manuscript_but_keeps_the_stack() {
        let raw = r#"save failed sk-LIVEKEY1234567890 bearer abc.def.ghi
api_key=supersecretvalue
"prompt": "Write the next scene where Mara crosses the frozen lake before dawn and does not look back."
Once upon a time there was a writer who kept a very long paragraph in the log by accident and it must not survive the scrubber.
at persist (projectStore.ts:638:5)"#;
        let out = scrub(raw);
        assert!(!out.contains("sk-LIVE"), "{out}");
        assert!(!out.contains("abc.def"), "{out}");
        assert!(!out.contains("supersecret"), "{out}");
        assert!(!out.contains("Mara"), "{out}");
        assert!(!out.contains("Once upon"), "{out}");
        assert!(!out.contains("frozen lake"), "{out}");
        assert!(out.contains("projectStore.ts:638:5"), "{out}");
        assert!(out.contains(REDACTED), "{out}");
    }

    #[test]
    fn scrub_keeps_a_short_save_error() {
        let out = scrub("disk full");
        assert_eq!(out, "disk full");
    }

    #[test]
    fn crash_log_stays_under_the_cap_and_session_error_is_scrubbed() {
        let dir = temp_path("cap");
        let log = dir.join("crash.log");
        let session = dir.join("session.json");
        let line = "x".repeat(400);
        for _ in 0..400 {
            append_log(&log, "frontend", &line).unwrap();
        }
        let len = fs::metadata(&log).unwrap().len();
        assert!(len <= CRASH_LOG_MAX_BYTES, "log grew to {len}");

        let prose = format!(
            "prompt sk-SECRETKEY999999 chapter: {}",
            "Mara walked the long road past the old mill and into the valley where the river bends. ".repeat(4)
        );
        note_error(&session, &prose).unwrap();
        let stored = read_session(&session).unwrap();
        let err = stored.last_error.unwrap();
        assert!(!err.contains("sk-SECRET"), "{err}");
        assert!(!err.contains("Mara"), "{err}");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn unexpected_close_remembers_the_backup_time_and_a_clean_exit_does_not() {
        let dir = temp_path("session");
        let session = dir.join("session.json");
        let log = dir.join("crash.log");
        write_session(
            &session,
            &SessionFile {
                clean: false,
                started_at: "t".into(),
                last_backup_at: Some("2026-10-18T08:10:00Z".into()),
                last_error: Some("disk full".into()),
            },
        )
        .unwrap();
        let notice = begin_session(&session, &log).unwrap();
        assert!(notice.unexpected);
        assert_eq!(
            notice.last_backup_at.as_deref(),
            Some("2026-10-18T08:10:00Z")
        );
        assert_eq!(notice.last_error.as_deref(), Some("disk full"));
        mark_clean(&session).unwrap();
        let again = begin_session(&session, &log).unwrap();
        assert!(!again.unexpected);
        let _ = fs::remove_dir_all(&dir);
    }
}
