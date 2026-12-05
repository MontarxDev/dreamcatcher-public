use crate::state::DbState;
use dreamcatcher_db::{Document, Project, StoryBibleRecord};
use serde::Serialize;
use tauri::State;

#[tauri::command]
pub fn db_at_rest_status() -> crate::db_crypto::DbAtRestStatus {
    crate::db_crypto::status_for_path(&crate::paths::database_path())
}

#[tauri::command]
pub fn db_plaintext_backup() -> Option<String> {
    crate::db_crypto::plaintext_backup_path(&crate::paths::database_path())
}

#[tauri::command]
pub fn db_delete_plaintext_backup() -> Result<(), String> {
    crate::db_crypto::delete_plaintext_backup(&crate::paths::database_path())
}

fn map_err(err: dreamcatcher_db::DbError) -> String {
    err.to_string()
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OllamaHealthDto {
    pub ok: bool,
    pub base_url: String,
    pub error: Option<String>,
}

/// True when URL host is loopback (SSRF guard for ollama_health).
/// Avoids pulling in the `url` crate — simple parse is enough for this check.
fn is_loopback_ollama_base(base: &str) -> bool {
    let lower = base.trim().to_ascii_lowercase();
    let rest = if let Some(r) = lower.strip_prefix("https://") {
        r
    } else if let Some(r) = lower.strip_prefix("http://") {
        r
    } else {
        return false;
    };
    // Reject userinfo (http://user:pass@host)
    if rest.contains('@') {
        return false;
    }
    let hostport = rest.split('/').next().unwrap_or("");
    let host = if hostport.starts_with('[') {
        // [::1]:11434
        hostport
            .split(']')
            .next()
            .unwrap_or("")
            .trim_start_matches('[')
    } else {
        hostport.split(':').next().unwrap_or("")
    };
    matches!(host, "127.0.0.1" | "localhost" | "::1" | "0.0.0.0")
}

/// Lightweight TCP/HTTP reachability check for Ollama (Phase 5).
/// Base URL is restricted to loopback to prevent SSRF via IPC.
#[tauri::command]
pub fn ollama_health(base_url: Option<String>) -> OllamaHealthDto {
    let base = base_url.unwrap_or_else(|| "http://127.0.0.1:11434".into());
    if !is_loopback_ollama_base(&base) {
        return OllamaHealthDto {
            ok: false,
            base_url: base,
            error: Some(
                "Ollama URL must be http(s)://127.0.0.1 or localhost (loopback only).".into(),
            ),
        };
    }
    let url = format!("{}/api/tags", base.trim_end_matches('/'));
    match ureq::get(&url)
        .timeout(std::time::Duration::from_secs(2))
        .call()
    {
        Ok(resp) if (200..300).contains(&resp.status()) => OllamaHealthDto {
            ok: true,
            base_url: base,
            error: None,
        },
        Ok(resp) => OllamaHealthDto {
            ok: false,
            base_url: base,
            error: Some(format!("HTTP {}", resp.status())),
        },
        Err(err) => OllamaHealthDto {
            ok: false,
            base_url: base,
            error: Some(err.to_string()),
        },
    }
}

#[tauri::command]
pub fn list_projects(state: State<'_, DbState>) -> Result<Vec<Project>, String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    db.list_projects().map_err(map_err)
}

#[tauri::command]
pub fn get_project(state: State<'_, DbState>, id: String) -> Result<Project, String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    db.get_project(&id).map_err(map_err)
}

#[tauri::command]
pub fn create_project(state: State<'_, DbState>, name: String) -> Result<Project, String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    db.create_project(&name).map_err(map_err)
}

#[tauri::command]
pub fn rename_project(
    state: State<'_, DbState>,
    id: String,
    name: String,
) -> Result<Project, String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    db.rename_project(&id, &name).map_err(map_err)
}

#[tauri::command]
pub fn delete_project(state: State<'_, DbState>, id: String) -> Result<(), String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    db.delete_project(&id).map_err(map_err)
}

#[tauri::command]
pub fn restore_project(state: State<'_, DbState>, id: String) -> Result<Project, String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    db.restore_project(&id).map_err(map_err)
}

#[tauri::command]
pub fn purge_project(state: State<'_, DbState>, id: String) -> Result<(), String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    db.purge_project(&id).map_err(map_err)
}

#[tauri::command]
pub fn list_deleted_projects(state: State<'_, DbState>) -> Result<Vec<Project>, String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    db.list_deleted_projects().map_err(map_err)
}

#[tauri::command]
pub fn list_documents(
    state: State<'_, DbState>,
    project_id: String,
) -> Result<Vec<Document>, String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    db.list_documents(&project_id).map_err(map_err)
}

#[tauri::command]
pub fn get_document(state: State<'_, DbState>, id: String) -> Result<Document, String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    db.get_document(&id).map_err(map_err)
}

#[tauri::command]
pub fn create_document(
    state: State<'_, DbState>,
    project_id: String,
    title: String,
    kind: String,
    parent_id: Option<String>,
) -> Result<Document, String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    db.create_document(&project_id, &title, &kind, parent_id.as_deref())
        .map_err(map_err)
}

#[tauri::command]
pub fn rename_document(
    state: State<'_, DbState>,
    id: String,
    title: String,
) -> Result<Document, String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    db.rename_document(&id, &title).map_err(map_err)
}

#[tauri::command]
pub fn set_document_exclude_from_ai(
    state: State<'_, DbState>,
    id: String,
    exclude_from_ai: bool,
) -> Result<Document, String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    db.set_document_exclude_from_ai(&id, exclude_from_ai)
        .map_err(map_err)
}

#[tauri::command]
pub fn delete_document(state: State<'_, DbState>, id: String) -> Result<(), String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    db.delete_document(&id).map_err(map_err)
}

#[tauri::command]
pub fn restore_document(state: State<'_, DbState>, id: String) -> Result<Document, String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    db.restore_document(&id).map_err(map_err)
}

#[tauri::command]
pub fn purge_document(state: State<'_, DbState>, id: String) -> Result<(), String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    db.purge_document(&id).map_err(map_err)
}

#[tauri::command]
pub fn list_deleted_documents(
    state: State<'_, DbState>,
    project_id: Option<String>,
) -> Result<Vec<Document>, String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    db.list_deleted_documents(project_id.as_deref())
        .map_err(map_err)
}

#[tauri::command]
pub fn update_document_body(
    state: State<'_, DbState>,
    id: String,
    body: String,
) -> Result<Document, String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    db.update_document_body(&id, &body).map_err(map_err)
}

#[tauri::command]
pub fn reorder_documents(
    state: State<'_, DbState>,
    project_id: String,
    ordered_ids: Vec<String>,
) -> Result<Vec<Document>, String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    db.reorder_documents(&project_id, &ordered_ids)
        .map_err(map_err)
}

#[tauri::command]
pub fn move_document(
    state: State<'_, DbState>,
    id: String,
    new_parent_id: Option<String>,
    sort_order: i64,
) -> Result<Document, String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    db.move_document(&id, new_parent_id.as_deref(), sort_order)
        .map_err(map_err)
}

#[tauri::command]
pub fn get_app_data_dir() -> Result<String, String> {
    crate::paths::ensure_app_dirs().map_err(|e| e.to_string())?;
    Ok(crate::paths::app_data_dir().display().to_string())
}

#[tauri::command]
pub fn get_story_bible(
    state: State<'_, DbState>,
    project_id: String,
) -> Result<StoryBibleRecord, String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    db.get_story_bible(&project_id).map_err(map_err)
}

#[tauri::command]
pub fn save_story_bible(
    state: State<'_, DbState>,
    project_id: String,
    enabled: bool,
    data_json: String,
) -> Result<StoryBibleRecord, String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    db.save_story_bible(&project_id, enabled, &data_json)
        .map_err(map_err)
}
