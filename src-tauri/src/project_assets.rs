//! Files kept beside a project: generated pictures, uploads, and anything else
//! under that project's folder. Secrets, models, logs, and the crash journal
//! live elsewhere and are not project assets.

use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;

const MAX_FILE_BYTES: u64 = 16 * 1024 * 1024;
const MAX_FILES: usize = 400;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ProjectAsset {
    pub path: String,
    pub data_base64: String,
}

pub struct CollectedAssets {
    pub assets: Vec<ProjectAsset>,
    pub notes: Vec<String>,
}

fn path_ok(path: &str) -> bool {
    if path.is_empty() || path.starts_with('/') || path.contains('\\') || path.contains('\0') {
        return false;
    }
    path.split('/').all(|part| {
        !part.is_empty()
            && part != "."
            && part != ".."
            && part
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
    })
}

pub fn collect_project_assets(
    data_root: &Path,
    project_id: &str,
) -> Result<CollectedAssets, String> {
    let dir = crate::paths::project_storage_dir(data_root, project_id);
    let mut collected = CollectedAssets {
        assets: Vec::new(),
        notes: Vec::new(),
    };
    if !dir.is_dir() {
        return Ok(collected);
    }
    walk(&dir, &dir, &mut collected)?;
    collected.assets.sort_by(|a, b| a.path.cmp(&b.path));
    collected.notes.sort();
    if collected.assets.len() > MAX_FILES {
        return Err(format!(
            "This project has too many files to back up ({}).",
            collected.assets.len()
        ));
    }
    Ok(collected)
}

fn walk(root: &Path, dir: &Path, out: &mut CollectedAssets) -> Result<(), String> {
    let rd = fs::read_dir(dir).map_err(|e| e.to_string())?;
    for ent in rd {
        let ent = ent.map_err(|e| e.to_string())?;
        let path = ent.path();
        let ft = ent.file_type().map_err(|e| e.to_string())?;
        if ft.is_symlink() {
            continue;
        }
        if ft.is_dir() {
            walk(root, &path, out)?;
            continue;
        }
        if !ft.is_file() {
            continue;
        }
        let rel = path
            .strip_prefix(root)
            .map_err(|e| e.to_string())?
            .to_string_lossy()
            .replace('\\', "/");
        if !path_ok(&rel) {
            return Err("A project file has an unsafe name.".into());
        }
        let len = fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
        if len > MAX_FILE_BYTES {
            out.notes.push(format!(
                "Left out of the backup because it is too large: {rel}"
            ));
            continue;
        }
        let bytes = fs::read(&path).map_err(|e| e.to_string())?;
        out.assets.push(ProjectAsset {
            path: rel,
            data_base64: STANDARD.encode(bytes),
        });
    }
    Ok(())
}

pub fn validate_assets(assets: &[ProjectAsset]) -> Result<(), String> {
    if assets.len() > MAX_FILES {
        return Err("Backup has too many project files.".into());
    }
    for asset in assets {
        if !path_ok(&asset.path) {
            return Err("Backup contains an unsafe file path.".into());
        }
        let bytes = STANDARD
            .decode(asset.data_base64.trim())
            .map_err(|_| format!("A backed-up file is unreadable ({}).", asset.path))?;
        if bytes.len() as u64 > MAX_FILE_BYTES {
            return Err(format!("A backed-up file is too large ({}).", asset.path));
        }
    }
    Ok(())
}

/// Write assets into a project folder. A file that already exists with different
/// bytes is left alone and the restore stops.
pub fn restore_project_assets(
    data_root: &Path,
    project_id: &str,
    assets: &[ProjectAsset],
) -> Result<(), String> {
    validate_assets(assets)?;
    let dir = crate::paths::project_storage_dir(data_root, project_id);
    for asset in assets {
        let bytes = STANDARD
            .decode(asset.data_base64.trim())
            .map_err(|_| format!("A backed-up file is unreadable ({}).", asset.path))?;
        let bytes = retarget_image_index(&asset.path, &bytes, project_id)?;
        let dest = dir.join(&asset.path);
        if !dest.starts_with(&dir) {
            return Err("Backup contains an unsafe file path.".into());
        }
        if dest.is_file() {
            let existing = fs::read(&dest).map_err(|e| e.to_string())?;
            if existing != bytes {
                return Err(format!("Restore would overwrite {}.", asset.path));
            }
            continue;
        }
        if let Some(parent) = dest.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        fs::write(&dest, bytes).map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn retarget_image_index(path: &str, bytes: &[u8], project_id: &str) -> Result<Vec<u8>, String> {
    if path != "images/index.json" {
        return Ok(bytes.to_vec());
    }
    let mut value: serde_json::Value = serde_json::from_slice(bytes)
        .map_err(|_| "The picture index in this backup is unreadable.".to_string())?;
    let Some(obj) = value.as_object_mut() else {
        return Err("The picture index in this backup is unreadable.".into());
    };
    obj.insert(
        "projectId".into(),
        serde_json::Value::String(project_id.to_string()),
    );
    if let Some(images) = obj.get_mut("images").and_then(|v| v.as_array_mut()) {
        for image in images {
            if let Some(img) = image.as_object_mut() {
                img.insert(
                    "projectId".into(),
                    serde_json::Value::String(project_id.to_string()),
                );
            }
        }
    }
    serde_json::to_vec_pretty(&value).map_err(|e| e.to_string())
}
