//! Background whole-project Bible sync state (SQLite V5). No manuscript text
//! crosses this boundary: rows carry hashes, counts and hashed sketches only.
use crate::state::DbState;
use dreamcatcher_db::{BibleScanChunk, BibleScanLedger};
use tauri::State;

fn map_err(err: dreamcatcher_db::DbError) -> String {
    err.to_string()
}

#[tauri::command]
pub fn bible_scan_load(
    state: State<'_, DbState>,
    project_id: String,
) -> Result<Vec<BibleScanChunk>, String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    db.load_scan_chunks(&project_id).map_err(map_err)
}

#[tauri::command]
pub fn bible_scan_upsert(
    state: State<'_, DbState>,
    rows: Vec<BibleScanChunk>,
) -> Result<(), String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    db.upsert_scan_chunks(&rows).map_err(map_err)
}

#[tauri::command]
pub fn bible_scan_prune(
    state: State<'_, DbState>,
    document_id: String,
    keep_hashes: Vec<String>,
) -> Result<usize, String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    db.prune_scan_chunks(&document_id, &keep_hashes)
        .map_err(map_err)
}

#[tauri::command]
pub fn bible_scan_clear_ai(state: State<'_, DbState>, project_id: String) -> Result<usize, String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    db.clear_scan_ai(&project_id).map_err(map_err)
}

#[tauri::command]
pub fn bible_scan_ledger_get(
    state: State<'_, DbState>,
    project_id: String,
    day: String,
) -> Result<BibleScanLedger, String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    db.get_scan_ledger(&project_id, &day).map_err(map_err)
}

#[tauri::command]
pub fn bible_scan_ledger_add(
    state: State<'_, DbState>,
    delta: BibleScanLedger,
) -> Result<BibleScanLedger, String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    db.add_scan_ledger(&delta).map_err(map_err)
}

#[tauri::command]
pub fn bible_scan_prefs_get(
    state: State<'_, DbState>,
    project_id: String,
) -> Result<Option<String>, String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    db.get_scan_prefs(&project_id).map_err(map_err)
}

#[tauri::command]
pub fn bible_scan_prefs_set(
    state: State<'_, DbState>,
    project_id: String,
    prefs_json: String,
) -> Result<(), String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    db.set_scan_prefs(&project_id, &prefs_json).map_err(map_err)
}
