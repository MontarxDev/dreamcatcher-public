use crate::backup::open_folder;
use crate::crash_log::{self, CrashNotice};
use crate::paths::{crash_log_path, logs_dir, session_path};

#[tauri::command]
pub fn crash_startup() -> Result<CrashNotice, String> {
    crash_log::begin_session(&session_path(), &crash_log_path())
}

#[tauri::command]
pub fn crash_log_append(message: String) -> Result<(), String> {
    let clipped = crash_log::scrub(&message);
    crash_log::append_log(&crash_log_path(), "frontend", &clipped)?;
    crash_log::note_error(&session_path(), &clipped)
}

#[tauri::command]
pub fn crash_mark_clean() -> Result<(), String> {
    crash_log::mark_clean(&session_path())
}

#[tauri::command]
pub fn crash_open_log_folder() -> Result<(), String> {
    open_folder(&logs_dir())
}
