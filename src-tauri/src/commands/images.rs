use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectImageMeta {
    pub id: String,
    pub project_id: String,
    pub title: String,
    pub source: String,
    pub created_at: String,
    pub prompt: Option<String>,
    pub parent_id: Option<String>,
    pub mime: String,
    pub ext: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub deleted_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectImageIndex {
    pub project_id: String,
    pub images: Vec<ProjectImageMeta>,
}

fn project_images_dir(project_id: &str) -> PathBuf {
    crate::paths::project_storage_dir(&crate::paths::app_data_dir(), project_id).join("images")
}

fn index_path(project_id: &str) -> PathBuf {
    project_images_dir(project_id).join("index.json")
}

fn image_path(project_id: &str, image_id: &str, ext: &str) -> PathBuf {
    project_images_dir(project_id).join(format!("{}.{}", sanitize_id(image_id), sanitize_ext(ext)))
}

fn sanitize_id(id: &str) -> String {
    crate::paths::sanitize_project_id(id)
}

fn sanitize_ext(ext: &str) -> String {
    let e = ext.trim().trim_start_matches('.').to_lowercase();
    if e.is_empty() {
        "png".into()
    } else {
        e.chars().filter(|c| c.is_ascii_alphanumeric()).collect()
    }
}

fn ensure_project_images_dir(project_id: &str) -> Result<PathBuf, String> {
    crate::paths::ensure_app_dirs().map_err(|e| e.to_string())?;
    let dir = project_images_dir(project_id);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn read_index(project_id: &str) -> Result<ProjectImageIndex, String> {
    let path = index_path(project_id);
    if !path.exists() {
        return Ok(ProjectImageIndex {
            project_id: project_id.to_string(),
            images: vec![],
        });
    }
    let text = fs::read_to_string(&path).map_err(|e| e.to_string())?;
    serde_json::from_str(&text).map_err(|e| e.to_string())
}

fn write_index(index: &ProjectImageIndex) -> Result<(), String> {
    ensure_project_images_dir(&index.project_id)?;
    let path = index_path(&index.project_id);
    let text = serde_json::to_string_pretty(index).map_err(|e| e.to_string())?;
    fs::write(&path, text).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn list_project_images(project_id: String) -> Result<ProjectImageIndex, String> {
    read_index(&project_id)
}

#[tauri::command]
pub fn save_project_image(
    project_id: String,
    image_id: String,
    title: String,
    source: String,
    mime: String,
    ext: String,
    base64_data: String,
    prompt: Option<String>,
    parent_id: Option<String>,
) -> Result<ProjectImageMeta, String> {
    ensure_project_images_dir(&project_id)?;
    let bytes = STANDARD
        .decode(base64_data.trim())
        .map_err(|e| format!("invalid base64: {e}"))?;
    let path = image_path(&project_id, &image_id, &ext);
    fs::write(&path, bytes).map_err(|e| e.to_string())?;

    let meta = ProjectImageMeta {
        id: image_id,
        project_id: project_id.clone(),
        title,
        source,
        created_at: chrono::Utc::now().to_rfc3339(),
        prompt,
        parent_id,
        mime,
        ext: sanitize_ext(&ext),
        deleted_at: None,
    };

    let mut index = read_index(&project_id)?;
    index.images.retain(|i| i.id != meta.id);
    index.images.insert(0, meta.clone());
    write_index(&index)?;
    Ok(meta)
}

#[tauri::command]
pub fn read_project_image_data_url(project_id: String, image_id: String) -> Result<String, String> {
    let index = read_index(&project_id)?;
    let meta = index
        .images
        .iter()
        .find(|i| i.id == image_id)
        .ok_or_else(|| "image not found".to_string())?;
    let path = image_path(&project_id, &image_id, &meta.ext);
    let bytes = fs::read(&path).map_err(|e| e.to_string())?;
    let b64 = STANDARD.encode(bytes);
    Ok(format!("data:{};base64,{}", meta.mime, b64))
}

/// Soft-delete: keep file, mark deletedAt for Recycling Bin.
#[tauri::command]
pub fn delete_project_image(project_id: String, image_id: String) -> Result<(), String> {
    let mut index = read_index(&project_id)?;
    let Some(meta) = index.images.iter_mut().find(|i| i.id == image_id) else {
        return Err("image not found".into());
    };
    if meta.deleted_at.is_some() {
        return Ok(());
    }
    meta.deleted_at = Some(chrono::Utc::now().to_rfc3339());
    write_index(&index)?;
    Ok(())
}

#[tauri::command]
pub fn restore_project_image(project_id: String, image_id: String) -> Result<(), String> {
    let mut index = read_index(&project_id)?;
    let Some(meta) = index.images.iter_mut().find(|i| i.id == image_id) else {
        return Err("image not found".into());
    };
    meta.deleted_at = None;
    write_index(&index)?;
    Ok(())
}

#[tauri::command]
pub fn purge_project_image(project_id: String, image_id: String) -> Result<(), String> {
    let mut index = read_index(&project_id)?;
    let meta = index.images.iter().find(|i| i.id == image_id).cloned();
    // Never-delete rule: only an image already in the Recycling Bin can be removed for good.
    if let Some(m) = &meta {
        if m.deleted_at.is_none() {
            return Err("image is not in the Recycling Bin".into());
        }
    }
    index.images.retain(|i| i.id != image_id);
    write_index(&index)?;
    if let Some(m) = meta {
        let path = image_path(&project_id, &image_id, &m.ext);
        let _ = fs::remove_file(path);
    }
    Ok(())
}

#[tauri::command]
pub fn update_project_image_meta(
    project_id: String,
    image_id: String,
    title: Option<String>,
) -> Result<ProjectImageMeta, String> {
    let mut index = read_index(&project_id)?;
    let Some(meta) = index.images.iter_mut().find(|i| i.id == image_id) else {
        return Err("image not found".into());
    };
    if let Some(t) = title {
        meta.title = t;
    }
    let out = meta.clone();
    write_index(&index)?;
    Ok(out)
}
