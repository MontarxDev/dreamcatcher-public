//! Crash-recovery journal for unsaved manuscript text (frontend:
//! `src/lib/editJournal.ts`). One small JSON file per document under
//! `<app data>/journal/<project id>/<doc id>.json`, written atomically
//! (temp file + fsync + rename) so a crash never leaves a torn entry.
//! Local only; the contents are the user's own unsaved text.
//!
//! The commands run off the main thread (a write fsyncs — `F_FULLFSYNC` on
//! macOS — about once a second while typing; on the main thread that would
//! stall the UI, I2). One process-wide lock serialises journal filesystem
//! ops, and every write uses its own temp file, so overlapping writes or a
//! sibling's folder tidy-up can't fail, tear or reorder an entry.

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, MutexGuard};

/// Entries are one chapter body; refuse anything absurd.
const MAX_ENTRY_BYTES: usize = 32 * 1024 * 1024;

static JOURNAL_LOCK: Mutex<()> = Mutex::new(());
static TMP_SEQ: AtomicU64 = AtomicU64::new(0);

fn lock() -> MutexGuard<'static, ()> {
    JOURNAL_LOCK.lock().unwrap_or_else(|e| e.into_inner())
}

fn journal_root() -> PathBuf {
    crate::paths::app_data_dir().join("journal")
}

/// Ids become path segments: allow only `[A-Za-z0-9_-]` (UUIDs etc.).
fn safe_id(id: &str) -> Result<&str, String> {
    let ok = !id.is_empty()
        && id.len() <= 128
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');
    if ok {
        Ok(id)
    } else {
        Err("invalid journal id".into())
    }
}

fn write_entry(root: &Path, project_id: &str, doc_id: &str, contents: &str) -> Result<(), String> {
    if contents.len() > MAX_ENTRY_BYTES {
        return Err("journal entry too large".into());
    }
    let dir = root.join(safe_id(project_id)?);
    let doc = safe_id(doc_id)?;
    let _guard = lock();
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join(format!("{doc}.json"));
    let seq = TMP_SEQ.fetch_add(1, Ordering::Relaxed);
    let tmp = dir.join(format!("{doc}.json.{}.{seq}.tmp", std::process::id()));
    let written = (|| {
        let mut f = fs::File::create(&tmp)?;
        f.write_all(contents.as_bytes())?;
        f.sync_data()?;
        fs::rename(&tmp, &path)
    })();
    if let Err(e) = written {
        let _ = fs::remove_file(&tmp);
        return Err(e.to_string());
    }
    // Make the rename itself durable (best effort; not supported everywhere).
    #[cfg(unix)]
    if let Ok(d) = fs::File::open(&dir) {
        let _ = d.sync_all();
    }
    Ok(())
}

fn remove_entry(root: &Path, project_id: &str, doc_id: &str) -> Result<(), String> {
    let dir = root.join(safe_id(project_id)?);
    let _guard = lock();
    let path = dir.join(format!("{}.json", safe_id(doc_id)?));
    match fs::remove_file(&path) {
        Ok(()) => {}
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
        Err(e) => return Err(e.to_string()),
    }
    // Tidy up an empty project folder (ignore "not empty"/races).
    let _ = fs::remove_dir(&dir);
    Ok(())
}

fn list_entries(root: &Path, project_id: &str) -> Result<Vec<String>, String> {
    let dir = root.join(safe_id(project_id)?);
    let _guard = lock();
    let read = match fs::read_dir(&dir) {
        Ok(r) => r,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(e) => return Err(e.to_string()),
    };
    let mut out = Vec::new();
    for item in read.flatten() {
        let path = item.path();
        if path.extension().and_then(|x| x.to_str()) != Some("json") {
            continue; // skips *.json.tmp leftovers
        }
        let too_big = item
            .metadata()
            .map(|m| m.len() as usize > MAX_ENTRY_BYTES)
            .unwrap_or(true);
        if too_big {
            continue;
        }
        if let Ok(text) = fs::read_to_string(&path) {
            out.push(text);
        }
    }
    Ok(out)
}

/// Run blocking journal I/O on the blocking pool, never the main thread.
async fn blocking<T: Send + 'static>(
    f: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn journal_write(
    project_id: String,
    doc_id: String,
    contents: String,
) -> Result<(), String> {
    blocking(move || write_entry(&journal_root(), &project_id, &doc_id, &contents)).await
}

#[tauri::command]
pub async fn journal_remove(project_id: String, doc_id: String) -> Result<(), String> {
    blocking(move || remove_entry(&journal_root(), &project_id, &doc_id)).await
}

#[tauri::command]
pub async fn journal_list(project_id: String) -> Result<Vec<String>, String> {
    blocking(move || list_entries(&journal_root(), &project_id)).await
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_root(tag: &str) -> PathBuf {
        let root =
            std::env::temp_dir().join(format!("dc-journal-test-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        root
    }

    #[test]
    fn rejects_path_like_ids() {
        assert!(safe_id("../etc").is_err());
        assert!(safe_id("a/b").is_err());
        assert!(safe_id("").is_err());
        assert!(safe_id("3f2b-11aa_Z9").is_ok());
    }

    #[test]
    fn write_list_remove_roundtrip() {
        let root = temp_root("rt");
        write_entry(&root, "p1", "d1", "{\"v\":1}").unwrap();
        write_entry(&root, "p1", "d1", "{\"v\":2}").unwrap();
        write_entry(&root, "p1", "d2", "{\"v\":3}").unwrap();
        let mut got = list_entries(&root, "p1").unwrap();
        got.sort();
        assert_eq!(got, vec!["{\"v\":2}".to_string(), "{\"v\":3}".to_string()]);
        remove_entry(&root, "p1", "d1").unwrap();
        remove_entry(&root, "p1", "d1").unwrap(); // idempotent
        assert_eq!(
            list_entries(&root, "p1").unwrap(),
            vec!["{\"v\":3}".to_string()]
        );
        remove_entry(&root, "p1", "d2").unwrap();
        assert!(list_entries(&root, "p1").unwrap().is_empty());
        assert!(list_entries(&root, "nope").unwrap().is_empty());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn concurrent_writes_and_removes_never_fail_or_tear() {
        // I2: commands run off the main thread now, so writes for one doc and
        // a sibling's remove (which tidies the project folder) can overlap.
        let root = temp_root("conc");
        let mut handles = Vec::new();
        for t in 0..4 {
            let root = root.clone();
            handles.push(std::thread::spawn(move || {
                for i in 0..60 {
                    let body = format!("{{\"t\":{t},\"i\":{i}}}");
                    write_entry(&root, "p1", "same", &body).expect("write same");
                    write_entry(&root, "p1", &format!("d{t}"), &body).expect("write own");
                    remove_entry(&root, "p1", &format!("d{t}")).expect("remove own");
                }
            }));
        }
        for h in handles {
            h.join().unwrap();
        }
        let got = list_entries(&root, "p1").unwrap();
        assert_eq!(got.len(), 1, "only the shared doc remains: {got:?}");
        assert!(
            got[0].starts_with("{\"t\":") && got[0].ends_with('}'),
            "{}",
            got[0]
        );
        let leftovers: Vec<_> = fs::read_dir(root.join("p1"))
            .unwrap()
            .flatten()
            .filter(|e| e.file_name().to_string_lossy().ends_with(".tmp"))
            .collect();
        assert!(leftovers.is_empty());
        let _ = fs::remove_dir_all(&root);
    }
}
