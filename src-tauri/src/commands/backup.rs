use crate::backup::{
    self, check_extra_dir, list_backups, load_backup, local_stamp, open_folder, parse_backup_text,
    preview_backup, restore_as_copy, take_backups, BackupList, BackupPreview, TakeOptions,
    TakeSummary,
};
use crate::crash_log;
use crate::paths::{backups_dir, session_path};
use crate::state::DbState;
use dreamcatcher_db::Project;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::State;

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

#[tauri::command]
pub fn backup_list() -> Result<BackupList, String> {
    Ok(list_backups(&backups_dir()))
}

#[tauri::command]
pub fn backup_take(
    state: State<'_, DbState>,
    force: bool,
    reason: String,
    interval_minutes: u32,
    keep_recent: u32,
    keep_daily_days: u32,
    extra_dir: String,
    include_binned: bool,
) -> Result<TakeSummary, String> {
    let root = backups_dir();
    let extra = match check_extra_dir(&extra_dir, &root) {
        Ok(path) => path,
        Err(e) => {
            // The primary backup still runs. The warning is attached below.
            let db = state.0.lock().map_err(|e| e.to_string())?;
            let mut summary = take_backups(
                &db,
                &root,
                &TakeOptions {
                    force,
                    reason,
                    interval_minutes,
                    keep_recent: keep_recent as usize,
                    keep_daily_days,
                    include_binned,
                    now_ms: now_ms(),
                    project_id: None,
                    extra_dir: None,
                    assets_root: None,
                },
            )?;
            summary.warnings.push(e);
            if let Some(at) = &summary.last_taken_at {
                let _ = crash_log::note_backup(&session_path(), at);
            }
            return Ok(summary);
        }
    };
    let db = state.0.lock().map_err(|e| e.to_string())?;
    let summary = take_backups(
        &db,
        &root,
        &TakeOptions {
            force,
            reason,
            interval_minutes,
            keep_recent: keep_recent as usize,
            keep_daily_days,
            include_binned,
            now_ms: now_ms(),
            project_id: None,
            extra_dir: extra,
            assets_root: None,
        },
    )?;
    if let Some(at) = &summary.last_taken_at {
        let _ = crash_log::note_backup(&session_path(), at);
    }
    Ok(summary)
}

#[tauri::command]
pub fn backup_preview(id: String) -> Result<BackupPreview, String> {
    preview_backup(&backups_dir(), &id)
}

#[tauri::command]
pub fn backup_restore_copy(state: State<'_, DbState>, id: String) -> Result<Project, String> {
    let file = load_backup(&backups_dir(), &id)?;
    let stamp = local_stamp(file.taken_at_ms);
    let db = state.0.lock().map_err(|e| e.to_string())?;
    let before = db.get_project(&file.project_id).ok();
    let restored = restore_as_copy(&db, &file, &stamp, &crate::paths::app_data_dir())?;
    if let Some(original) = before {
        let still = db.get_project(&original.id).map_err(|e| e.to_string())?;
        if still.name != original.name || still.id != original.id {
            return Err("Restore changed the current project.".into());
        }
    }
    if restored.id == file.project_id {
        return Err("Restore reused the current project.".into());
    }
    Ok(restored)
}

#[tauri::command]
pub fn backup_import_text(state: State<'_, DbState>, text: String) -> Result<Project, String> {
    let file = parse_backup_text(&text)?;
    let stamp = local_stamp(now_ms());
    let db = state.0.lock().map_err(|e| e.to_string())?;
    restore_as_copy(&db, &file, &stamp, &crate::paths::app_data_dir())
}

#[tauri::command]
pub fn backup_open_folder() -> Result<(), String> {
    open_folder(&backups_dir())
}

#[tauri::command]
pub fn backup_pick_directory() -> Result<Option<String>, String> {
    backup::pick_directory()
}
