//! Local project snapshots. A backup is a JSON file under the app data
//! folder, written by temp-file + fsync + rename so a crash mid-write leaves
//! the previous file intact. Restore always creates a new project.
//!
//! The snapshot includes chapters, the Story Bible, and files stored with the
//! project (generated pictures and any other files in that project folder).

use chrono::{DateTime, Local, Utc};
use dreamcatcher_db::{Database, Document, Project, StoryBibleRecord};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::fs::{self, File};
use std::io::{Cursor, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

const FORMAT: &str = "dreamcatcher-backup";
const VERSION: u32 = 1;
/// Text plus pictures. A gallery of generated images does not fit in a text-sized cap.
const MAX_BACKUP_BYTES: u64 = 256 * 1024 * 1024;
static TMP_SEQ: AtomicU64 = AtomicU64::new(0);

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BackupFile {
    pub format: String,
    pub version: u32,
    pub project_id: String,
    pub project_name: String,
    pub taken_at: String,
    pub taken_at_ms: i64,
    pub day: String,
    pub word_count: i64,
    pub chapter_count: i64,
    pub content_hash: String,
    pub reason: String,
    pub project: Project,
    #[serde(default)]
    pub documents: Vec<Document>,
    #[serde(default)]
    pub story_bible: Option<StoryBibleRecord>,
    /// Pictures and other files from the project folder. Empty on older backups.
    #[serde(default)]
    pub assets: Vec<crate::project_assets::ProjectAsset>,
    /// Files left out, such as one that is too large. Not a failure of the text.
    #[serde(default)]
    pub asset_notes: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SnapshotEntry {
    pub id: String,
    pub taken_at_ms: i64,
    pub day: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ListedBackup {
    pub id: String,
    pub project_id: String,
    pub project_name: String,
    pub taken_at: String,
    pub taken_at_ms: i64,
    pub word_count: i64,
    pub chapter_count: i64,
    pub bytes: u64,
    pub day: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupList {
    pub items: Vec<ListedBackup>,
    pub total_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PreviewChapter {
    pub title: String,
    pub word_count: i64,
    pub body: String,
    pub in_bin: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupPreview {
    pub id: String,
    pub project_name: String,
    pub taken_at: String,
    pub word_count: i64,
    pub chapter_count: i64,
    pub chapters: Vec<PreviewChapter>,
}

#[derive(Debug, Clone)]
pub struct TakeOptions {
    pub force: bool,
    pub reason: String,
    pub interval_minutes: u32,
    pub keep_recent: usize,
    pub keep_daily_days: u32,
    pub include_binned: bool,
    pub now_ms: i64,
    pub project_id: Option<String>,
    pub extra_dir: Option<PathBuf>,
    /// Folder that contains `projects/<id>/`. None uses the app data directory.
    pub assets_root: Option<PathBuf>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TakeSummary {
    pub written: u32,
    pub skipped: u32,
    pub warnings: Vec<String>,
    pub last_taken_at: Option<String>,
    pub total_bytes: u64,
}

pub fn restored_project_name(name: &str, stamp: &str) -> String {
    let base = name.trim();
    let base = if base.is_empty() { "Project" } else { base };
    format!("{base} (restored {stamp})")
}

pub fn local_stamp(ms: i64) -> String {
    let dt = DateTime::<Utc>::from_timestamp_millis(ms).unwrap_or_else(Utc::now);
    dt.with_timezone(&Local)
        .format("%Y-%m-%d %H:%M")
        .to_string()
}

pub fn local_day(ms: i64) -> String {
    let dt = DateTime::<Utc>::from_timestamp_millis(ms).unwrap_or_else(Utc::now);
    dt.with_timezone(&Local).format("%Y-%m-%d").to_string()
}

/// Whether a changed project should be snapshotted now.
///
/// An unchanged project is never backed up again. The first snapshot of a
/// changed project is due immediately; after that the interval applies unless
/// `force` (close, or a risky action).
pub fn backup_due(
    now_ms: i64,
    last_taken_ms: Option<i64>,
    interval_ms: i64,
    content_changed: bool,
    force: bool,
) -> bool {
    if !content_changed {
        return false;
    }
    if force || last_taken_ms.is_none() {
        return true;
    }
    now_ms.saturating_sub(last_taken_ms.unwrap_or(0)) >= interval_ms.max(1)
}

pub fn clamp_policy(
    interval_min: u32,
    keep_recent: u32,
    keep_daily_days: u32,
) -> (u32, usize, u32) {
    (
        interval_min.clamp(1, 24 * 60),
        keep_recent.clamp(1, 100) as usize,
        keep_daily_days.clamp(0, 90),
    )
}

/// Keep the newest `keep_recent` snapshots, plus the newest snapshot on each
/// calendar day in the `keep_daily_days` window ending on `today` (inclusive).
pub fn retention_keep(
    entries: &[SnapshotEntry],
    today: &str,
    keep_recent: usize,
    keep_daily_days: u32,
) -> HashSet<String> {
    let mut ordered: Vec<&SnapshotEntry> = entries.iter().collect();
    ordered.sort_by(|a, b| b.taken_at_ms.cmp(&a.taken_at_ms).then(a.id.cmp(&b.id)));
    let mut keep = HashSet::new();
    for entry in ordered.iter().take(keep_recent) {
        keep.insert(entry.id.clone());
    }
    if keep_daily_days == 0 {
        return keep;
    }
    let allowed = allowed_days(today, keep_daily_days);
    for day in allowed {
        if let Some(best) = ordered.iter().find(|e| e.day == day) {
            keep.insert(best.id.clone());
        }
    }
    keep
}

pub fn shift_day(day: &str, delta: i32) -> Option<String> {
    let (y, m, d) = parse_day(day)?;
    let ord = days_from_civil(y, m, d) + delta as i64;
    let (y, m, d) = civil_from_days(ord)?;
    Some(format!("{y:04}-{m:02}-{d:02}"))
}

fn allowed_days(today: &str, n: u32) -> Vec<String> {
    (0..n)
        .filter_map(|i| shift_day(today, -(i as i32)))
        .collect()
}

fn parse_day(day: &str) -> Option<(i32, u32, u32)> {
    let mut parts = day.split('-');
    let y: i32 = parts.next()?.parse().ok()?;
    let m: u32 = parts.next()?.parse().ok()?;
    let d: u32 = parts.next()?.parse().ok()?;
    if parts.next().is_some() || !(1..=12).contains(&m) || !(1..=31).contains(&d) {
        return None;
    }
    Some((y, m, d))
}

/// Howard Hinnant's civil-from-days, days since 1970-01-01.
fn days_from_civil(mut y: i32, m: u32, d: u32) -> i64 {
    y -= i32::from(m <= 2);
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = (y - era * 400) as u64;
    let mp = if m > 2 { m - 3 } else { m + 9 };
    let doy = (153 * mp as u64 + 2) / 5 + d as u64 - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era as i64 * 146097 + doe as i64 - 719468
}

fn civil_from_days(z: i64) -> Option<(i32, u32, u32)> {
    let z = z + 719468;
    let era = if z >= 0 { z } else { z - 146096 } / 146097;
    let doe = (z - era * 146097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let y = yoe as i32 + era as i32 * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = if m <= 2 { y + 1 } else { y };
    Some((y, m as u32, d as u32))
}

pub fn clean_reason(reason: &str) -> String {
    let s: String = reason
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-')
        .take(32)
        .collect();
    if s.is_empty() {
        "manual".into()
    } else {
        s
    }
}

fn safe_id(id: &str) -> Result<&str, String> {
    let ok = !id.is_empty()
        && id.len() <= 128
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');
    if ok {
        Ok(id)
    } else {
        Err("invalid project id".into())
    }
}

fn count_words(text: &str) -> i64 {
    let mut n = 0i64;
    let mut in_tag = false;
    let mut in_word = false;
    for c in text.chars() {
        if c == '<' {
            in_tag = true;
            in_word = false;
            continue;
        }
        if c == '>' {
            in_tag = false;
            continue;
        }
        if in_tag {
            continue;
        }
        if c.is_whitespace() {
            in_word = false;
        } else if !in_word {
            in_word = true;
            n += 1;
        }
    }
    n
}

fn content_hash(
    name: &str,
    docs: &[Document],
    bible: &Option<StoryBibleRecord>,
    assets: &[crate::project_assets::ProjectAsset],
    notes: &[String],
) -> String {
    let mut lines: Vec<String> = docs
        .iter()
        .map(|d| {
            format!(
                "{}\u{1f}{}\u{1f}{}\u{1f}{}\u{1f}{}\u{1f}{}\u{1f}{}\u{1f}{}",
                d.id,
                d.parent_id.as_deref().unwrap_or(""),
                d.title,
                d.kind,
                d.body,
                d.sort_order,
                d.deleted_at.as_deref().unwrap_or(""),
                d.exclude_from_ai as u8
            )
        })
        .collect();
    lines.sort();
    let mut hasher = Sha256::new();
    hasher.update(name.as_bytes());
    hasher.update(b"\n");
    for line in &lines {
        hasher.update(line.as_bytes());
        hasher.update(b"\n");
    }
    if let Some(bible) = bible {
        hasher.update([bible.enabled as u8]);
        hasher.update(bible.data_json.as_bytes());
    }
    let mut assets = assets.to_vec();
    assets.sort_by(|a, b| a.path.cmp(&b.path));
    for asset in &assets {
        hasher.update(asset.path.as_bytes());
        hasher.update(b"\n");
        hasher.update(asset.data_base64.as_bytes());
        hasher.update(b"\n");
    }
    for note in notes {
        hasher.update(note.as_bytes());
        hasher.update(b"\n");
    }
    hex::encode(hasher.finalize())
}

pub fn snapshot_project(
    db: &Database,
    project_id: &str,
    reason: &str,
    now_ms: i64,
    assets_root: &Path,
) -> Result<BackupFile, String> {
    let project = db.get_project(project_id).map_err(|e| e.to_string())?;
    let documents = db
        .list_all_documents(project_id)
        .map_err(|e| e.to_string())?;
    let story_bible = db.peek_story_bible(project_id).map_err(|e| e.to_string())?;
    let live: Vec<&Document> = documents
        .iter()
        .filter(|d| d.kind == "document" && d.deleted_at.is_none())
        .collect();
    let word_count = live.iter().map(|d| count_words(&d.body)).sum();
    let chapter_count = live.len() as i64;
    let collected = crate::project_assets::collect_project_assets(assets_root, project_id)?;
    let hash = content_hash(
        &project.name,
        &documents,
        &story_bible,
        &collected.assets,
        &collected.notes,
    );
    let taken_at = DateTime::<Utc>::from_timestamp_millis(now_ms)
        .unwrap_or_else(Utc::now)
        .to_rfc3339();
    Ok(BackupFile {
        format: FORMAT.into(),
        version: VERSION,
        project_id: project.id.clone(),
        project_name: project.name.clone(),
        taken_at,
        taken_at_ms: now_ms,
        day: local_day(now_ms),
        word_count,
        chapter_count,
        content_hash: hash,
        reason: clean_reason(reason),
        project,
        documents,
        story_bible,
        assets: collected.assets,
        asset_notes: collected.notes,
    })
}

pub fn write_bytes_atomic(dir: &Path, file_name: &str, bytes: &[u8]) -> Result<PathBuf, String> {
    if bytes.len() as u64 > MAX_BACKUP_BYTES {
        return Err("backup is too large".into());
    }
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let seq = TMP_SEQ.fetch_add(1, Ordering::Relaxed);
    let tmp = dir.join(format!(".{file_name}.{}.{seq}.partial", std::process::id()));
    let final_path = dir.join(file_name);
    let written = (|| -> std::io::Result<()> {
        let mut f = File::create(&tmp)?;
        f.write_all(bytes)?;
        f.sync_all()?;
        Ok(())
    })();
    if let Err(e) = written {
        let _ = fs::remove_file(&tmp);
        return Err(e.to_string());
    }
    if let Err(e) = fs::rename(&tmp, &final_path) {
        let _ = fs::remove_file(&tmp);
        return Err(e.to_string());
    }
    #[cfg(unix)]
    if let Ok(dir_file) = File::open(dir) {
        let _ = dir_file.sync_all();
    }
    Ok(final_path)
}

/// Leave a partial file and do not rename. Used to prove a crash mid-write
/// cannot replace the previous backup.
#[cfg(test)]
pub fn write_partial_only(dir: &Path, file_name: &str, bytes: &[u8]) -> Result<PathBuf, String> {
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let seq = TMP_SEQ.fetch_add(1, Ordering::Relaxed);
    let tmp = dir.join(format!(".{file_name}.{}.{seq}.partial", std::process::id()));
    let mut f = File::create(&tmp).map_err(|e| e.to_string())?;
    f.write_all(bytes).map_err(|e| e.to_string())?;
    f.sync_all().map_err(|e| e.to_string())?;
    Ok(tmp)
}

pub fn discard_partials(dir: &Path) {
    let Ok(rd) = fs::read_dir(dir) else {
        return;
    };
    for ent in rd.flatten() {
        let path = ent.path();
        if path.is_dir() {
            discard_partials(&path);
            continue;
        }
        let name = ent.file_name();
        let name = name.to_string_lossy();
        if name.contains(".partial") {
            let _ = fs::remove_file(&path);
        }
    }
}

fn quarantine_corrupt(path: &Path) {
    let name = path
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "backup.dcbackup".into());
    let dest = path.with_file_name(format!("{name}.bad"));
    let _ = fs::rename(path, dest);
}

pub fn read_backup(path: &Path) -> Option<BackupFile> {
    let meta = fs::metadata(path).ok()?;
    if meta.len() == 0 || meta.len() > MAX_BACKUP_BYTES {
        return None;
    }
    let bytes = fs::read(path).ok()?;
    let text = if path
        .file_name()
        .and_then(|n| n.to_str())
        .is_some_and(|n| n.ends_with(".zip"))
        || bytes.starts_with(b"PK")
    {
        unzip_backup_json(&bytes)?
    } else {
        String::from_utf8(bytes).ok()?
    };
    let file: BackupFile = serde_json::from_str(&text).ok()?;
    if file.format != FORMAT || file.version != VERSION || file.project_id.is_empty() {
        return None;
    }
    Some(file)
}

fn file_name_ok(name: &str) -> bool {
    if name.contains(".partial") || name.contains('/') || name.contains('\\') {
        return false;
    }
    name.ends_with(".dcbackup")
        || (name.starts_with("DreamCatcher-backup-") && name.ends_with(".zip"))
}

fn backup_zip_name(file: &BackupFile) -> String {
    let dt = DateTime::<Utc>::from_timestamp_millis(file.taken_at_ms).unwrap_or_else(Utc::now);
    let stamp = dt.with_timezone(&Local).format("%Y-%m-%d-%H%M%S");
    format!("DreamCatcher-backup-{stamp}-{}.zip", file.taken_at_ms)
}

fn zip_backup_json(json: &[u8]) -> Result<Vec<u8>, String> {
    let mut cursor = Cursor::new(Vec::new());
    let mut zip = zip::ZipWriter::new(&mut cursor);
    let opts = zip::write::SimpleFileOptions::default()
        .compression_method(zip::CompressionMethod::Stored);
    zip.start_file("backup.json", opts)
        .map_err(|e| e.to_string())?;
    zip.write_all(json).map_err(|e| e.to_string())?;
    zip.finish().map_err(|e| e.to_string())?;
    Ok(cursor.into_inner())
}

fn unzip_backup_json(bytes: &[u8]) -> Option<String> {
    let mut archive = zip::ZipArchive::new(Cursor::new(bytes)).ok()?;
    let mut file = archive.by_name("backup.json").ok()?;
    let mut text = String::new();
    file.read_to_string(&mut text).ok()?;
    Some(text)
}

struct OnDisk {
    file_name: String,
    bytes: u64,
    backup: BackupFile,
}

fn read_project_dir(dir: &Path) -> Vec<OnDisk> {
    let Ok(rd) = fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for ent in rd.flatten() {
        let path = ent.path();
        if !path.is_file() {
            continue;
        }
        let name = ent.file_name().to_string_lossy().to_string();
        if name.ends_with(".bad") || name.contains(".partial") {
            continue;
        }
        if !file_name_ok(&name) {
            continue;
        }
        match read_backup(&path) {
            Some(backup) => {
                let bytes = fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
                out.push(OnDisk {
                    file_name: name,
                    bytes,
                    backup,
                });
            }
            None => quarantine_corrupt(&path),
        }
    }
    out
}

pub fn list_backups(root: &Path) -> BackupList {
    discard_partials(root);
    let mut items = Vec::new();
    let Ok(rd) = fs::read_dir(root) else {
        return BackupList {
            items,
            total_bytes: 0,
        };
    };
    for ent in rd.flatten() {
        if !ent.path().is_dir() {
            continue;
        }
        for row in read_project_dir(&ent.path()) {
            items.push(ListedBackup {
                id: format!("{}/{}", ent.file_name().to_string_lossy(), row.file_name),
                project_id: row.backup.project_id,
                project_name: row.backup.project_name,
                taken_at: row.backup.taken_at,
                taken_at_ms: row.backup.taken_at_ms,
                word_count: row.backup.word_count,
                chapter_count: row.backup.chapter_count,
                bytes: row.bytes,
                day: row.backup.day,
            });
        }
    }
    items.sort_by(|a, b| b.taken_at_ms.cmp(&a.taken_at_ms).then(a.id.cmp(&b.id)));
    let total_bytes = items.iter().map(|i| i.bytes).sum();
    BackupList { items, total_bytes }
}

fn apply_retention(dir: &Path, keep_recent: usize, keep_daily_days: u32, today: &str) {
    let rows = read_project_dir(dir);
    let entries: Vec<SnapshotEntry> = rows
        .iter()
        .map(|r| SnapshotEntry {
            id: r.file_name.clone(),
            taken_at_ms: r.backup.taken_at_ms,
            day: r.backup.day.clone(),
        })
        .collect();
    let keep = retention_keep(&entries, today, keep_recent, keep_daily_days);
    for row in rows {
        if !keep.contains(&row.file_name) {
            let _ = fs::remove_file(dir.join(&row.file_name));
        }
    }
}

pub fn resolve_backup_path(root: &Path, id: &str) -> Result<PathBuf, String> {
    if id.contains("..") || id.contains('\\') || id.starts_with('/') {
        return Err("invalid backup".into());
    }
    let mut parts = id.split('/');
    let project = parts.next().ok_or_else(|| "invalid backup".to_string())?;
    let file = parts.next().ok_or_else(|| "invalid backup".to_string())?;
    if parts.next().is_some() || !file_name_ok(file) {
        return Err("invalid backup".into());
    }
    let _ = safe_id(project)?;
    let path = root.join(project).join(file);
    if !path.is_file() {
        return Err("Backup file is missing.".into());
    }
    Ok(path)
}

pub fn load_backup(root: &Path, id: &str) -> Result<BackupFile, String> {
    let path = resolve_backup_path(root, id)?;
    read_backup(&path).ok_or_else(|| "This backup file is unreadable.".into())
}

pub fn preview_backup(root: &Path, id: &str) -> Result<BackupPreview, String> {
    let file = load_backup(root, id)?;
    let chapters = file
        .documents
        .iter()
        .filter(|d| d.kind == "document")
        .map(|d| PreviewChapter {
            title: d.title.clone(),
            word_count: count_words(&d.body),
            body: d.body.clone(),
            in_bin: d.deleted_at.is_some(),
        })
        .collect();
    Ok(BackupPreview {
        id: id.to_string(),
        project_name: file.project_name,
        taken_at: file.taken_at,
        word_count: file.word_count,
        chapter_count: file.chapter_count,
        chapters,
    })
}

pub fn check_extra_dir(extra: &str, primary: &Path) -> Result<Option<PathBuf>, String> {
    let trimmed = extra.trim();
    if trimmed.is_empty() {
        return Ok(None);
    }
    let path = PathBuf::from(trimmed);
    if !path.is_absolute() {
        return Err("The extra backup folder must be a full path.".into());
    }
    if !path.is_dir() {
        return Err("The extra backup folder is not a folder.".into());
    }
    let _ = fs::create_dir_all(primary);
    if let (Ok(extra_c), Ok(primary_c)) = (path.canonicalize(), primary.canonicalize()) {
        if extra_c == primary_c
            || primary_c.starts_with(&extra_c)
            || extra_c.starts_with(&primary_c)
        {
            return Err("Choose a folder outside DreamCatcher's own backup folder.".into());
        }
    }
    Ok(Some(path))
}

fn write_snapshot(dir: &Path, file: &BackupFile) -> Result<(PathBuf, String, u64), String> {
    let json = serde_json::to_vec_pretty(file).map_err(|e| e.to_string())?;
    let bytes = zip_backup_json(&json)?;
    let name = backup_zip_name(file);
    // Hash may contain only hex, taken_at_ms is digits. Safe file name.
    let path = write_bytes_atomic(dir, &name, &bytes)?;
    let len = fs::metadata(&path)
        .map(|m| m.len())
        .unwrap_or(bytes.len() as u64);
    Ok((path, name, len))
}

pub fn take_backups(db: &Database, root: &Path, opts: &TakeOptions) -> Result<TakeSummary, String> {
    fs::create_dir_all(root).map_err(|e| e.to_string())?;
    discard_partials(root);
    let (interval_min, keep_recent, keep_daily) = clamp_policy(
        opts.interval_minutes,
        opts.keep_recent as u32,
        opts.keep_daily_days,
    );
    let interval_ms = interval_min as i64 * 60_000;
    let today = local_day(opts.now_ms);
    let mut projects = db.list_projects().map_err(|e| e.to_string())?;
    if opts.include_binned {
        projects.extend(db.list_deleted_projects().map_err(|e| e.to_string())?);
    }
    if let Some(id) = &opts.project_id {
        projects.retain(|p| &p.id == id);
    }
    let mut summary = TakeSummary {
        written: 0,
        skipped: 0,
        warnings: Vec::new(),
        last_taken_at: None,
        total_bytes: 0,
    };
    for project in projects {
        let assets_root = opts
            .assets_root
            .clone()
            .unwrap_or_else(crate::paths::app_data_dir);
        let snap = match snapshot_project(db, &project.id, &opts.reason, opts.now_ms, &assets_root)
        {
            Ok(s) => s,
            Err(e) => {
                summary.warnings.push(e);
                continue;
            }
        };
        let project_dir = root.join(safe_id(&project.id)?);
        let existing = read_project_dir(&project_dir);
        let latest = existing.iter().max_by_key(|r| r.backup.taken_at_ms);
        let changed = latest
            .map(|r| r.backup.content_hash != snap.content_hash)
            .unwrap_or(true);
        let last_ms = latest.map(|r| r.backup.taken_at_ms);
        if !backup_due(opts.now_ms, last_ms, interval_ms, changed, opts.force) {
            summary.skipped += 1;
            continue;
        }
        let (path, file_name, _len) = match write_snapshot(&project_dir, &snap) {
            Ok(w) => w,
            Err(e) => {
                summary.warnings.push(e);
                continue;
            }
        };
        apply_retention(&project_dir, keep_recent, keep_daily, &today);
        if let Some(extra) = &opts.extra_dir {
            let extra_dir = extra
                .join("DreamCatcher-backups")
                .join(safe_id(&project.id)?);
            let copied = fs::create_dir_all(&extra_dir)
                .and_then(|_| fs::copy(&path, extra_dir.join(&file_name)));
            if let Err(e) = copied {
                summary.warnings.push(format!("Extra backup folder: {e}"));
            } else {
                apply_retention(&extra_dir, keep_recent, keep_daily, &today);
            }
        }
        summary.written += 1;
        summary.warnings.extend(snap.asset_notes.iter().cloned());
        summary.last_taken_at = Some(snap.taken_at);
    }
    summary.total_bytes = list_backups(root).total_bytes;
    Ok(summary)
}

pub fn parse_backup_text(text: &str) -> Result<BackupFile, String> {
    if text.len() as u64 > MAX_BACKUP_BYTES {
        return Err("That backup file is too large.".into());
    }
    let file: BackupFile =
        serde_json::from_str(text).map_err(|_| "This is not a DreamCatcher backup.".to_string())?;
    if file.format != FORMAT || file.version != VERSION {
        return Err("This is not a DreamCatcher backup.".into());
    }
    validate_backup(&file)?;
    Ok(file)
}

fn validate_backup(file: &BackupFile) -> Result<(), String> {
    if file.project_name.chars().count() > 300 {
        return Err("Backup project name is too long.".into());
    }
    if file.documents.len() > 10_000 {
        return Err("Backup has too many chapters.".into());
    }
    for doc in &file.documents {
        if doc.kind != "folder" && doc.kind != "document" {
            return Err("Backup has an unknown chapter kind.".into());
        }
    }
    if let Some(bible) = &file.story_bible {
        serde_json::from_str::<serde_json::Value>(&bible.data_json)
            .map_err(|_| "Backup story bible is unreadable.".to_string())?;
    }
    crate::project_assets::validate_assets(&file.assets)?;
    Ok(())
}

pub fn restore_as_copy(
    db: &Database,
    file: &BackupFile,
    stamp: &str,
    assets_root: &Path,
) -> Result<Project, String> {
    validate_backup(file)?;
    let name = restored_project_name(&file.project_name, stamp);
    let created = db.create_project(&name).map_err(|e| e.to_string())?;
    if let Err(err) =
        crate::project_assets::restore_project_assets(assets_root, &created.id, &file.assets)
    {
        // The copy was never shown. Hide it. Leave every other project untouched.
        let _ = db.delete_project(&created.id);
        let _ = fs::remove_dir_all(crate::paths::project_storage_dir(assets_root, &created.id));
        return Err(err);
    }
    // create_project inserts an empty chapter. Drop it so the copy matches the backup.
    let placeholders = db.list_documents(&created.id).map_err(|e| e.to_string())?;
    for doc in placeholders {
        db.delete_document(&doc.id).map_err(|e| e.to_string())?;
        db.purge_document(&doc.id).map_err(|e| e.to_string())?;
    }
    insert_documents(db, &created.id, &file.documents)?;
    if let Some(bible) = &file.story_bible {
        db.save_story_bible(&created.id, bible.enabled, &bible.data_json)
            .map_err(|e| e.to_string())?;
    }
    db.get_project(&created.id).map_err(|e| e.to_string())
}

fn insert_documents(db: &Database, project_id: &str, docs: &[Document]) -> Result<(), String> {
    let mut order: Vec<usize> = (0..docs.len()).collect();
    order.sort_by_key(|&i| docs[i].sort_order);
    let mut map: HashMap<String, String> = HashMap::new();
    let mut remaining = order;
    let mut spins = 0;
    while !remaining.is_empty() && spins <= docs.len() + 1 {
        spins += 1;
        let mut deferred = Vec::new();
        let mut progress = false;
        for idx in remaining {
            let doc = &docs[idx];
            let parent = match &doc.parent_id {
                None => None,
                Some(pid) => {
                    if let Some(mapped) = map.get(pid) {
                        Some(mapped.clone())
                    } else if docs.iter().any(|d| &d.id == pid) {
                        deferred.push(idx);
                        continue;
                    } else {
                        None
                    }
                }
            };
            let created = db
                .create_document(project_id, &doc.title, &doc.kind, parent.as_deref())
                .map_err(|e| e.to_string())?;
            if doc.kind == "document" && !doc.body.is_empty() {
                db.update_document_body(&created.id, &doc.body)
                    .map_err(|e| e.to_string())?;
            }
            if doc.exclude_from_ai {
                db.set_document_exclude_from_ai(&created.id, true)
                    .map_err(|e| e.to_string())?;
            }
            map.insert(doc.id.clone(), created.id);
            progress = true;
        }
        if !progress {
            for idx in deferred {
                let doc = &docs[idx];
                let created = db
                    .create_document(project_id, &doc.title, &doc.kind, None)
                    .map_err(|e| e.to_string())?;
                if doc.kind == "document" && !doc.body.is_empty() {
                    db.update_document_body(&created.id, &doc.body)
                        .map_err(|e| e.to_string())?;
                }
                map.insert(doc.id.clone(), created.id);
            }
            break;
        }
        remaining = deferred;
    }
    Ok(())
}

pub fn open_folder(path: &Path) -> Result<(), String> {
    if !path.exists() {
        fs::create_dir_all(path).map_err(|e| e.to_string())?;
    }
    crate::host_command::host_command("xdg-open")
        .arg(path)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .spawn()
        .map_err(|e| format!("Couldn't open the folder ({e})"))?;
    Ok(())
}

pub fn pick_directory() -> Result<Option<String>, String> {
    let candidates: &[(&str, &[&str])] = &[
        (
            "zenity",
            &[
                "--file-selection",
                "--directory",
                "--title=Choose a backup folder",
            ],
        ),
        (
            "kdialog",
            &[
                "--getexistingdirectory",
                ".",
                "--title",
                "Choose a backup folder",
            ],
        ),
    ];
    for (cmd, args) in candidates {
        let output = match crate::host_command::host_command(cmd).args(*args).output() {
            Ok(o) => o,
            Err(_) => continue,
        };
        if output.status.success() {
            let s = String::from_utf8_lossy(&output.stdout).trim().to_string();
            if s.is_empty() {
                return Ok(None);
            }
            return Ok(Some(s));
        }
        if output.status.code() == Some(1) {
            return Ok(None);
        }
    }
    Err("No folder picker found. Type the folder path instead.".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(label: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "dc-backup-{label}-{}-{}",
            std::process::id(),
            TMP_SEQ.fetch_add(1, Ordering::Relaxed)
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn restored_name_uses_the_stamp() {
        assert_eq!(
            restored_project_name("Novel", "2026-10-18 08:10"),
            "Novel (restored 2026-10-18 08:10)"
        );
        assert_eq!(
            restored_project_name("  ", "2026-10-18 08:10"),
            "Project (restored 2026-10-18 08:10)"
        );
    }

    #[test]
    fn day_shift_matches_the_calendar() {
        assert_eq!(shift_day("2026-10-18", -13).as_deref(), Some("2026-10-05"));
        assert_eq!(shift_day("2026-03-01", -1).as_deref(), Some("2026-02-28"));
    }

    #[test]
    fn schedule_waits_for_the_interval_and_skips_unchanged_work() {
        let ten_min = 10 * 60_000;
        let t0 = 1_700_000_000_000;
        assert!(backup_due(t0, None, ten_min, true, false));
        assert!(!backup_due(t0 + 9 * 60_000, Some(t0), ten_min, true, false));
        assert!(backup_due(t0 + ten_min, Some(t0), ten_min, true, false));
        assert!(backup_due(t0 + 60_000, Some(t0), ten_min, true, true));
        assert!(!backup_due(t0 + ten_min, Some(t0), ten_min, false, false));
        assert!(!backup_due(t0 + ten_min, Some(t0), ten_min, false, true));
    }

    #[test]
    fn retention_keeps_the_last_20_plus_one_per_day_for_14_days() {
        let today = "2026-10-18";
        let mut entries = Vec::new();
        for i in 0..25 {
            entries.push(SnapshotEntry {
                id: format!("today-{i}"),
                taken_at_ms: 1_000_000 + i,
                day: today.into(),
            });
        }
        // One snapshot on each of the previous 20 days. Newest of a day is the
        // only one; ids sort with the day.
        for age in 1..=20 {
            let day = shift_day(today, -age).unwrap();
            entries.push(SnapshotEntry {
                id: format!("day-{day}"),
                taken_at_ms: 1_000 - age as i64,
                day,
            });
        }
        let keep = retention_keep(&entries, today, 20, 14);
        assert_eq!(keep.len(), 33);
        assert!(keep.contains("today-24"));
        assert!(keep.contains("today-5"));
        assert!(!keep.contains("today-4"));
        assert!(keep.contains("day-2026-10-05"));
        assert!(keep.contains("day-2026-10-17"));
        assert!(!keep.contains("day-2026-10-04"));
        assert!(!keep.contains("day-2026-09-28"));
    }

    #[test]
    fn atomic_write_and_corrupt_file_do_not_replace_the_last_good_backup() {
        let dir = temp_dir("atomic");
        let project_dir = dir.join("p");
        let good = br#"{"format":"dreamcatcher-backup","version":1,"projectId":"p","projectName":"Novel","takenAt":"2026-10-18T08:10:00Z","takenAtMs":100,"day":"2026-10-18","wordCount":2,"chapterCount":1,"contentHash":"abc","reason":"manual","project":{"id":"p","name":"Novel","createdAt":"t","updatedAt":"t","wordCount":2,"thumbnailPath":null},"documents":[],"storyBible":null}"#;
        let path = write_bytes_atomic(&project_dir, "100.abc.dcbackup", good).unwrap();
        let before = fs::read(&path).unwrap();
        let partial =
            write_partial_only(&project_dir, "200.def.dcbackup", b"{not finished").unwrap();
        assert!(partial
            .file_name()
            .unwrap()
            .to_string_lossy()
            .contains(".partial"));
        assert_eq!(fs::read(&path).unwrap(), before);
        assert!(read_backup(&path).is_some());
        discard_partials(&dir);
        assert!(!partial.exists());
        assert!(read_backup(&path).is_some());

        let corrupt = project_dir.join("300.badhash.dcbackup");
        fs::write(&corrupt, b"{truncated").unwrap();
        let listed = list_backups(&dir);
        assert_eq!(listed.items.len(), 1);
        assert_eq!(listed.items[0].project_name, "Novel");
        assert!(!corrupt.exists());
        assert!(project_dir.join("300.badhash.dcbackup.bad").exists());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn an_older_dcbackup_file_still_loads_beside_a_zip() {
        let dir = temp_dir("legacy");
        let db = Database::open(dir.join("t.db")).unwrap();
        let project = db.create_project("Novel").unwrap();
        let root = dir.join("backups");
        take_backups(
            &db,
            &root,
            &TakeOptions {
                force: true,
                reason: "manual".into(),
                interval_minutes: 10,
                keep_recent: 20,
                keep_daily_days: 14,
                include_binned: false,
                now_ms: 1_700_000_000_000,
                project_id: Some(project.id.clone()),
                extra_dir: None,
                assets_root: Some(dir.join("assets")),
            },
        )
        .unwrap();
        let listed = list_backups(&root);
        let zip_path = resolve_backup_path(&root, &listed.items[0].id).unwrap();
        let json = unzip_backup_json(&fs::read(&zip_path).unwrap()).unwrap();
        let project_dir = root.join(safe_id(&project.id).unwrap());
        fs::write(project_dir.join("100.legacy.dcbackup"), json).unwrap();
        let legacy_id = format!("{}/100.legacy.dcbackup", safe_id(&project.id).unwrap());
        let old = load_backup(&root, &legacy_id).unwrap();
        assert_eq!(old.project_name, "Novel");
        assert_eq!(list_backups(&root).items.len(), 2);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn restore_as_copy_leaves_the_current_project_alone() {
        let dir = temp_dir("restore");
        let db = Database::open(dir.join("t.db")).unwrap();
        let project = db.create_project("Novel").unwrap();
        let folder = db
            .create_document(&project.id, "Part", "folder", None)
            .unwrap();
        let one = db
            .create_document(&project.id, "One", "document", Some(&folder.id))
            .unwrap();
        db.update_document_body(&one.id, "<p>Once upon a time</p>")
            .unwrap();
        let two = db
            .create_document(&project.id, "Two", "document", Some(&folder.id))
            .unwrap();
        db.update_document_body(&two.id, "<p>The end.</p>").unwrap();
        db.save_story_bible(&project.id, true, r#"{"characters":[]}"#)
            .unwrap();

        let now_ms = 1_760_000_000_000;
        let assets = dir.join("assets");
        let snap = snapshot_project(&db, &project.id, "manual", now_ms, &assets).unwrap();
        // create_project also inserts an empty "Untitled" chapter.
        assert_eq!(snap.chapter_count, 3);
        assert_eq!(snap.word_count, 6);
        let root = dir.join("backups");
        take_backups(
            &db,
            &root,
            &TakeOptions {
                force: true,
                reason: "manual".into(),
                interval_minutes: 10,
                keep_recent: 20,
                keep_daily_days: 14,
                include_binned: false,
                now_ms,
                project_id: Some(project.id.clone()),
                extra_dir: None,
                assets_root: Some(assets.clone()),
            },
        )
        .unwrap();
        let listed = list_backups(&root);
        assert_eq!(listed.items.len(), 1);
        assert!(listed.items[0].id.contains("/DreamCatcher-backup-"));
        assert!(listed.items[0].id.ends_with(".zip"));
        assert!(listed.total_bytes > 0);

        let three = db
            .create_document(&project.id, "Three", "document", None)
            .unwrap();
        db.update_document_body(&three.id, "<p>Later.</p>").unwrap();

        let loaded = load_backup(&root, &listed.items[0].id).unwrap();
        let copy = restore_as_copy(&db, &loaded, "2026-10-18 08:10", &assets).unwrap();
        assert_ne!(copy.id, project.id);
        assert_eq!(copy.name, "Novel (restored 2026-10-18 08:10)");

        let original = db.get_project(&project.id).unwrap();
        assert_eq!(original.name, "Novel");
        let original_docs = db.list_documents(&project.id).unwrap();
        assert_eq!(
            original_docs
                .iter()
                .filter(|d| d.kind == "document")
                .count(),
            4
        );
        let one_now = db.get_document(&one.id).unwrap();
        assert_eq!(one_now.body, "<p>Once upon a time</p>");

        let copy_docs = db.list_documents(&copy.id).unwrap();
        let chapters: Vec<_> = copy_docs.iter().filter(|d| d.kind == "document").collect();
        assert_eq!(chapters.len(), 3);
        assert!(chapters.iter().any(|d| d.body == "<p>Once upon a time</p>"));
        assert!(chapters.iter().any(|d| d.body == "<p>The end.</p>"));
        assert!(chapters.iter().all(|d| d.id != one.id && d.id != two.id));
        let folder_copy = copy_docs.iter().find(|d| d.kind == "folder").unwrap();
        assert!(chapters
            .iter()
            .filter(|d| !d.body.is_empty())
            .all(|d| { d.parent_id.as_deref() == Some(folder_copy.id.as_str()) }));
        let bible = db.peek_story_bible(&copy.id).unwrap().unwrap();
        assert!(bible.data_json.contains("characters"));
        let original_bible = db.peek_story_bible(&project.id).unwrap().unwrap();
        assert_eq!(original_bible.project_id, project.id);

        let again = take_backups(
            &db,
            &root,
            &TakeOptions {
                force: true,
                reason: "close".into(),
                interval_minutes: 10,
                keep_recent: 20,
                keep_daily_days: 14,
                include_binned: false,
                now_ms,
                project_id: Some(project.id.clone()),
                extra_dir: None,
                assets_root: Some(assets),
            },
        )
        .unwrap();
        // Same millisecond and, after the extra chapter, a new hash — written.
        assert_eq!(again.written, 1);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn identical_content_is_not_written_twice_even_when_forced() {
        let dir = temp_dir("dedupe");
        let db = Database::open(dir.join("t.db")).unwrap();
        let project = db.create_project("Novel").unwrap();
        let root = dir.join("backups");
        let opts = TakeOptions {
            force: true,
            reason: "close".into(),
            interval_minutes: 10,
            keep_recent: 20,
            keep_daily_days: 14,
            include_binned: false,
            now_ms: 50,
            project_id: None,
            extra_dir: None,
            assets_root: None,
        };
        let first = take_backups(&db, &root, &opts).unwrap();
        assert_eq!(first.written, 1);
        let second = take_backups(&db, &root, &opts).unwrap();
        assert_eq!(second.written, 0);
        assert_eq!(second.skipped, 1);
        assert_eq!(list_backups(&root).items.len(), 1);
        let _ = project;
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn backup_round_trip_keeps_pictures_and_does_not_overwrite_the_original() {
        let dir = temp_dir("pictures");
        let db = Database::open(dir.join("t.db")).unwrap();
        let project = db.create_project("Novel").unwrap();
        let data = dir.join("data");
        let storage = crate::paths::project_storage_dir(&data, &project.id);
        let images = storage.join("images");
        fs::create_dir_all(&images).unwrap();
        let png: &[u8] = b"\x89PNG\r\n\x1a\nfake-picture";
        fs::write(images.join("img-harbor.png"), png).unwrap();
        let index = format!(
            r#"{{"projectId":"{}","images":[{{"id":"img-harbor","projectId":"{}","title":"Harbor","source":"visualize","createdAt":"2026-10-18T08:10:00Z","mime":"image/png","ext":"png"}}]}}"#,
            project.id, project.id
        );
        fs::write(images.join("index.json"), &index).unwrap();
        fs::create_dir_all(storage.join("notes")).unwrap();
        fs::write(storage.join("notes/scratch.txt"), b"keep me").unwrap();

        let now_ms = 1_760_000_000_000;
        let snap = snapshot_project(&db, &project.id, "manual", now_ms, &data).unwrap();
        assert!(snap
            .assets
            .iter()
            .any(|a| a.path == "images/img-harbor.png"));
        assert!(snap.assets.iter().any(|a| a.path == "images/index.json"));
        assert!(snap.assets.iter().any(|a| a.path == "notes/scratch.txt"));

        take_backups(
            &db,
            &dir.join("backups"),
            &TakeOptions {
                force: true,
                reason: "manual".into(),
                interval_minutes: 10,
                keep_recent: 20,
                keep_daily_days: 14,
                include_binned: false,
                now_ms,
                project_id: Some(project.id.clone()),
                extra_dir: None,
                assets_root: Some(data.clone()),
            },
        )
        .unwrap();
        let listed = list_backups(&dir.join("backups"));
        let loaded = load_backup(&dir.join("backups"), &listed.items[0].id).unwrap();
        assert!(loaded
            .assets
            .iter()
            .any(|a| a.path == "images/img-harbor.png"));

        fs::write(images.join("img-harbor.png"), b"changed-later").unwrap();
        let copy = restore_as_copy(&db, &loaded, "2026-10-18 08:10", &data).unwrap();
        assert_ne!(copy.id, project.id);
        let copy_dir = crate::paths::project_storage_dir(&data, &copy.id);
        assert_eq!(
            fs::read(copy_dir.join("images/img-harbor.png")).unwrap(),
            png
        );
        assert_eq!(
            fs::read(copy_dir.join("notes/scratch.txt")).unwrap(),
            b"keep me"
        );
        let restored_index = fs::read_to_string(copy_dir.join("images/index.json")).unwrap();
        assert!(restored_index.contains(&copy.id));
        assert!(!restored_index.contains(&project.id));
        assert_eq!(
            fs::read(images.join("img-harbor.png")).unwrap(),
            b"changed-later"
        );
        assert_eq!(db.get_project(&project.id).unwrap().name, "Novel");

        fs::write(copy_dir.join("images/img-harbor.png"), b"user-edit").unwrap();
        let err = crate::project_assets::restore_project_assets(&data, &copy.id, &loaded.assets)
            .unwrap_err();
        assert!(err.contains("overwrite"));
        assert_eq!(
            fs::read(copy_dir.join("images/img-harbor.png")).unwrap(),
            b"user-edit"
        );

        let before = db.list_projects().unwrap().len();
        let mut evil = loaded.clone();
        evil.assets.push(crate::project_assets::ProjectAsset {
            path: "../secrets.json".into(),
            data_base64: String::new(),
        });
        let rejected = restore_as_copy(&db, &evil, "2026-10-18 08:11", &data).unwrap_err();
        assert!(rejected.contains("unsafe"));
        assert_eq!(db.list_projects().unwrap().len(), before);
        assert_eq!(
            fs::read(images.join("img-harbor.png")).unwrap(),
            b"changed-later"
        );
        let _ = fs::remove_dir_all(&dir);
    }
}
