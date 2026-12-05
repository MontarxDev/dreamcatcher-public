//! Manuscript database encryption.
//!
//! The SQLCipher key lives in the Secret Service (account `manuscript-db`).
//! A plaintext database is copied to `dreamcatcher.db.pre-sqlcipher` before it
//! is migrated. That backup is kept.
//!
//! If the keyring is unavailable, an existing plaintext database stays
//! plaintext and the app still opens. The tradeoff is that the file is
//! readable by anyone who can read the user's files.
//!
//! If the database is already encrypted and the keyring is unavailable, the
//! encrypted file is left untouched. The app opens a separate copy of the
//! pre-migration backup (`dreamcatcher.db.recovery`) so the writer is not
//! locked out. Edits in that recovery copy are not merged back when the
//! keyring returns.

use dreamcatcher_db::{export_plaintext_to_encrypted, sqlite_file_is_plaintext, Database};
use keyring::Entry;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

const SERVICE: &str = "com.dreamcatcher.desktop";
const ACCOUNT: &str = "manuscript-db";

#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DbAtRestStatus {
    pub mode: String,
    pub message: String,
}

static STATUS: Mutex<DbAtRestStatus> = Mutex::new(DbAtRestStatus {
    mode: String::new(),
    message: String::new(),
});

pub fn current_status() -> DbAtRestStatus {
    STATUS.lock().unwrap_or_else(|e| e.into_inner()).clone()
}

const PLAINTEXT_BACKUP_SENTENCE: &str = "A plaintext backup from before encryption is kept at ";

/// Drop a stale "kept at …" sentence, then add it back only while the file exists.
/// Plaintext and recovery notes never grow that sentence.
pub fn message_for_plaintext_backup(mode: &str, message: &str, path: Option<&str>) -> String {
    let base = strip_plaintext_backup_sentence(message);
    if mode == "encrypted" {
        if let Some(path) = path.map(str::trim).filter(|p| !p.is_empty()) {
            let sep = if base.is_empty() { "" } else { " " };
            return format!("{base}{sep}{PLAINTEXT_BACKUP_SENTENCE}{path}.");
        }
    }
    base
}

fn strip_plaintext_backup_sentence(message: &str) -> String {
    let Some(idx) = message.find(PLAINTEXT_BACKUP_SENTENCE) else {
        return message.trim().to_string();
    };
    let before = message[..idx].trim_end();
    let rest = &message[idx + PLAINTEXT_BACKUP_SENTENCE.len()..];
    // Paths contain dots (`dreamcatcher.db.pre-sqlcipher`). The sentence ends
    // at a period that finishes the sentence, not a dot inside the path.
    let after = sentence_end(rest)
        .map(|dot| rest[dot + 1..].trim_start())
        .unwrap_or("");
    match (before.is_empty(), after.is_empty()) {
        (true, true) => String::new(),
        (false, true) => before.to_string(),
        (true, false) => after.to_string(),
        (false, false) => format!("{before} {after}"),
    }
}

fn sentence_end(rest: &str) -> Option<usize> {
    rest.char_indices().find_map(|(i, ch)| {
        if ch != '.' {
            return None;
        }
        let after = &rest[i + '.'.len_utf8()..];
        if after.is_empty() || after.starts_with(char::is_whitespace) {
            Some(i)
        } else {
            None
        }
    })
}

fn status_from(status: DbAtRestStatus, db_path: &Path) -> DbAtRestStatus {
    let backup = plaintext_backup_path(db_path);
    let message = message_for_plaintext_backup(&status.mode, &status.message, backup.as_deref());
    DbAtRestStatus {
        mode: status.mode,
        message,
    }
}

/// Status for Settings. The backup sentence is computed from the file on disk.
pub fn status_for_path(db_path: &Path) -> DbAtRestStatus {
    status_from(current_status(), db_path)
}

fn set_status(status: DbAtRestStatus) {
    *STATUS.lock().unwrap_or_else(|e| e.into_inner()) = status;
}

pub trait DbKeyStore {
    fn get(&self) -> Result<Option<String>, ()>;
    fn set(&self, value: &str) -> Result<(), ()>;
}

pub struct KeyringStore;

impl DbKeyStore for KeyringStore {
    fn get(&self) -> Result<Option<String>, ()> {
        let entry = Entry::new(SERVICE, ACCOUNT).map_err(|_| ())?;
        match entry.get_password() {
            Ok(value) if !value.is_empty() => Ok(Some(value)),
            Ok(_) => Ok(None),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(_) => Err(()),
        }
    }

    fn set(&self, value: &str) -> Result<(), ()> {
        let entry = Entry::new(SERVICE, ACCOUNT).map_err(|_| ())?;
        entry.set_password(value).map_err(|_| ())
    }
}

fn sibling(path: &Path, suffix: &str) -> PathBuf {
    let mut name = path
        .file_name()
        .map(|n| n.to_os_string())
        .unwrap_or_default();
    name.push(suffix);
    path.with_file_name(name)
}

fn backup_path(path: &Path) -> PathBuf {
    sibling(path, ".pre-sqlcipher")
}

fn recovery_path(path: &Path) -> PathBuf {
    sibling(path, ".recovery")
}

fn random_key() -> Result<String, String> {
    let mut buf = [0u8; 32];
    let mut file = fs::File::open("/dev/urandom").map_err(|e| e.to_string())?;
    file.read_exact(&mut buf).map_err(|e| e.to_string())?;
    Ok(buf.iter().map(|b| format!("{b:02x}")).collect())
}

fn project_count(db: &Database) -> Result<usize, String> {
    db.list_projects()
        .map(|rows| rows.len())
        .map_err(|e| e.to_string())
}

fn remove_wal(path: &Path) {
    let mut wal = path.as_os_str().to_os_string();
    wal.push("-wal");
    let mut shm = path.as_os_str().to_os_string();
    shm.push("-shm");
    let _ = fs::remove_file(PathBuf::from(wal));
    let _ = fs::remove_file(PathBuf::from(shm));
}

fn restrict_owner_read(path: &Path) {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(path, fs::Permissions::from_mode(0o600));
    }
}

pub fn note_plaintext_backup(db_path: &Path) {
    let backup = backup_path(db_path);
    if backup.is_file() {
        restrict_owner_read(&backup);
    }
}

pub fn plaintext_backup_path(db_path: &Path) -> Option<String> {
    note_plaintext_backup(db_path);
    let backup = backup_path(db_path);
    backup.is_file().then(|| backup.display().to_string())
}

pub fn delete_plaintext_backup(db_path: &Path) -> Result<(), String> {
    let backup = backup_path(db_path);
    if backup == db_path {
        return Err("Refusing to delete the manuscript database.".into());
    }
    let name = backup.file_name().and_then(|n| n.to_str()).unwrap_or("");
    if !name.ends_with(".pre-sqlcipher") {
        return Err("Refusing to delete that file.".into());
    }
    if !backup.is_file() {
        return Err("No pre-encryption copy was found.".into());
    }
    fs::remove_file(&backup).map_err(|e| e.to_string())
}

fn migrate_file(path: &Path, key: &str) -> Result<(), String> {
    let backup = backup_path(path);
    if !backup.exists() {
        fs::copy(path, &backup).map_err(|e| format!("Could not back up the database before encryption: {e}"))?;
        restrict_owner_read(&backup);
    } else {
        restrict_owner_read(&backup);
    }
    if !sqlite_file_is_plaintext(&backup) {
        return Err("The pre-encryption backup is not a plaintext database. The live file was left as it was.".into());
    }
    let temp = sibling(path, ".encrypting");
    let _ = fs::remove_file(&temp);
    export_plaintext_to_encrypted(path, &temp, key).map_err(|e| e.to_string())?;
    let before = project_count(&Database::open(path).map_err(|e| e.to_string())?)?;
    let after = project_count(&Database::open_with_key(&temp, Some(key)).map_err(|e| e.to_string())?)?;
    if before != after {
        let _ = fs::remove_file(&temp);
        return Err("Encrypted database did not match the plaintext one. The original was kept.".into());
    }
    fs::rename(&temp, path).map_err(|e| e.to_string())?;
    remove_wal(path);
    Ok(())
}

fn open_recovery(path: &Path) -> Result<Database, String> {
    let backup = backup_path(path);
    if !backup.is_file() || !sqlite_file_is_plaintext(&backup) {
        return Err(
            "The manuscript database is encrypted and the system keyring isn't available. \
             No pre-encryption backup was found, so DreamCatcher left the encrypted file untouched and did not open it."
                .into(),
        );
    }
    let recovery = recovery_path(path);
    if !recovery.exists() {
        fs::copy(&backup, &recovery).map_err(|e| e.to_string())?;
    }
    Database::open(&recovery).map_err(|e| e.to_string())
}

pub fn open_app_database(path: &Path, keys: &impl DbKeyStore) -> Result<Database, String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    note_plaintext_backup(path);
    let exists = path.is_file() && fs::metadata(path).map(|m| m.len() > 0).unwrap_or(false);
    if !exists {
        return match keys.get() {
            Ok(Some(key)) => match Database::open_with_key(path, Some(&key)) {
                Ok(db) => {
                    set_status(DbAtRestStatus {
                        mode: "encrypted".into(),
                        message: "The manuscript database is encrypted. The key is in the system keyring.".into(),
                    });
                    Ok(db)
                }
                Err(e) => Err(e.to_string()),
            },
            Ok(None) => match keys.set(&random_key()?) {
                Ok(()) => {
                    let key = keys.get().ok().flatten().ok_or_else(|| "The new database key could not be read back.".to_string())?;
                    let db = Database::open_with_key(path, Some(&key)).map_err(|e| e.to_string())?;
                    set_status(DbAtRestStatus {
                        mode: "encrypted".into(),
                        message: "The manuscript database is encrypted. The key is in the system keyring.".into(),
                    });
                    Ok(db)
                }
                Err(()) => {
                    let db = Database::open(path).map_err(|e| e.to_string())?;
                    set_status(DbAtRestStatus {
                        mode: "plaintext".into(),
                        message: "The system keyring isn't available, so the manuscript database is not encrypted. DreamCatcher still opens. The file is readable to anything that can read your files.".into(),
                    });
                    Ok(db)
                }
            },
            Err(()) => {
                let db = Database::open(path).map_err(|e| e.to_string())?;
                set_status(DbAtRestStatus {
                    mode: "plaintext".into(),
                    message: "The system keyring isn't available, so the manuscript database is not encrypted. DreamCatcher still opens. The file is readable to anything that can read your files.".into(),
                });
                Ok(db)
            }
        };
    }

    if sqlite_file_is_plaintext(path) {
        return match keys.get() {
            Ok(Some(key)) => migrate_then_open(path, &key),
            Ok(None) => match keys.set(&random_key()?) {
                Ok(()) => {
                    let key = keys.get().ok().flatten().ok_or_else(|| "The new database key could not be read back.".to_string())?;
                    migrate_then_open(path, &key)
                }
                Err(()) => open_plaintext(path),
            },
            Err(()) => open_plaintext(path),
        };
    }

    match keys.get() {
        Ok(Some(key)) => match Database::open_with_key(path, Some(&key)) {
            Ok(db) => {
                let recovery = recovery_path(path);
                let extra = if recovery.is_file() {
                    format!(
                        " A recovery copy from when the keyring was unavailable is at {}. It was not merged.",
                        recovery.display()
                    )
                } else {
                    String::new()
                };
                set_status(DbAtRestStatus {
                    mode: "encrypted".into(),
                    message: format!(
                        "The manuscript database is encrypted. The key is in the system keyring.{extra}"
                    ),
                });
                Ok(db)
            }
            Err(e) => {
                let db = open_recovery(path)?;
                set_status(DbAtRestStatus {
                    mode: "recovery".into(),
                    message: format!(
                        "The encrypted database could not be opened ({e}). DreamCatcher opened a copy of the pre-encryption backup and left the encrypted file untouched. Work done after encryption is not in this copy."
                    ),
                });
                Ok(db)
            }
        },
        Ok(None) | Err(()) => {
            let db = open_recovery(path)?;
            set_status(DbAtRestStatus {
                mode: "recovery".into(),
                message: format!(
                    "The system keyring isn't available, so DreamCatcher opened a copy of the pre-encryption backup at {}. The encrypted database was left untouched. Work done after encryption is not in this copy. Restart after the keyring is available to use the encrypted database.",
                    recovery_path(path).display()
                ),
            });
            Ok(db)
        }
    }
}

fn open_plaintext(path: &Path) -> Result<Database, String> {
    let db = Database::open(path).map_err(|e| e.to_string())?;
    set_status(DbAtRestStatus {
        mode: "plaintext".into(),
        message: "The system keyring isn't available, so the manuscript database is not encrypted. DreamCatcher still opens. The file is readable to anything that can read your files.".into(),
    });
    Ok(db)
}

fn migrate_then_open(path: &Path, key: &str) -> Result<Database, String> {
    match migrate_file(path, key) {
        Ok(()) => {
            let db = Database::open_with_key(path, Some(key)).map_err(|e| e.to_string())?;
            set_status(DbAtRestStatus {
                mode: "encrypted".into(),
                message: "The manuscript database is encrypted. The key is in the system keyring.".into(),
            });
            Ok(db)
        }
        Err(err) => {
            if sqlite_file_is_plaintext(path) {
                let db = Database::open(path).map_err(|e| e.to_string())?;
                set_status(DbAtRestStatus {
                    mode: "plaintext".into(),
                    message: format!(
                        "Encryption did not finish ({err}). The original database is still in use and was not replaced."
                    ),
                });
                Ok(db)
            } else {
                Err(err)
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    struct MemStore {
        key: Mutex<Option<String>>,
        fail: bool,
    }

    impl DbKeyStore for MemStore {
        fn get(&self) -> Result<Option<String>, ()> {
            if self.fail {
                return Err(());
            }
            Ok(self.key.lock().unwrap().clone())
        }
        fn set(&self, value: &str) -> Result<(), ()> {
            if self.fail {
                return Err(());
            }
            *self.key.lock().unwrap() = Some(value.to_string());
            Ok(())
        }
    }

    fn temp_db() -> (PathBuf, PathBuf) {
        static N: AtomicU64 = AtomicU64::new(0);
        let dir = std::env::temp_dir().join(format!(
            "dc-db-crypto-{}-{}",
            std::process::id(),
            N.fetch_add(1, Ordering::Relaxed)
        ));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("dreamcatcher.db");
        (dir, path)
    }

    #[test]
    fn plaintext_is_migrated_and_the_backup_still_opens() {
        let (_dir, path) = temp_db(); // dir kept until process exit
        {
            let db = Database::open(&path).unwrap();
            db.create_project("Kept").unwrap();
        }
        let store = MemStore {
            key: Mutex::new(None),
            fail: false,
        };
        let db = open_app_database(&path, &store).unwrap();
        assert_eq!(db.list_projects().unwrap()[0].name, "Kept");
        assert_eq!(current_status().mode, "encrypted");
        assert!(!sqlite_file_is_plaintext(&path));
        let backup = backup_path(&path);
        assert!(sqlite_file_is_plaintext(&backup));
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(fs::metadata(&backup).unwrap().permissions().mode() & 0o777, 0o600);
        }
        assert_eq!(
            Database::open(&backup).unwrap().list_projects().unwrap()[0].name,
            "Kept"
        );
        std::fs::copy(&backup, &path).unwrap();
        assert_eq!(
            Database::open(&path).unwrap().list_projects().unwrap()[0].name,
            "Kept"
        );
    }

    #[test]
    fn an_existing_pre_encryption_copy_is_private_and_deleting_it_leaves_the_database() {
        let (_dir, path) = temp_db();
        fs::write(&path, b"live-db").unwrap();
        let backup = backup_path(&path);
        fs::write(&backup, b"plain").unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&backup, fs::Permissions::from_mode(0o644)).unwrap();
        }
        note_plaintext_backup(&path);
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(fs::metadata(&backup).unwrap().permissions().mode() & 0o777, 0o600);
        }
        delete_plaintext_backup(&path).unwrap();
        assert!(!backup.exists());
        assert_eq!(fs::read(&path).unwrap(), b"live-db");
    }

    #[test]
    fn missing_keyring_leaves_plaintext_usable() {
        let (_dir, path) = temp_db(); // dir kept until process exit
        {
            let db = Database::open(&path).unwrap();
            db.create_project("Open").unwrap();
        }
        let store = MemStore {
            key: Mutex::new(None),
            fail: true,
        };
        let db = open_app_database(&path, &store).unwrap();
        assert_eq!(current_status().mode, "plaintext");
        assert!(sqlite_file_is_plaintext(&path));
        assert_eq!(db.list_projects().unwrap()[0].name, "Open");
    }

    #[test]
    fn encrypted_db_without_a_key_opens_the_backup_copy() {
        let (_dir, path) = temp_db(); // dir kept until process exit
        {
            let db = Database::open(&path).unwrap();
            db.create_project("Original").unwrap();
        }
        let store = MemStore {
            key: Mutex::new(None),
            fail: false,
        };
        open_app_database(&path, &store).unwrap();
        let encrypted = fs::read(&path).unwrap();
        let locked = MemStore {
            key: Mutex::new(None),
            fail: true,
        };
        let db = open_app_database(&path, &locked).unwrap();
        assert_eq!(current_status().mode, "recovery");
        assert_eq!(db.list_projects().unwrap()[0].name, "Original");
        assert_eq!(fs::read(&path).unwrap(), encrypted);
        assert!(current_status().message.contains("left untouched"));
    }

    #[test]
    fn plaintext_backup_sentence_follows_whether_the_file_exists() {
        let base = "The manuscript database is encrypted. The key is in the system keyring.";
        let path = "/home/writer/.local/share/dreamcatcher/dreamcatcher.db.pre-sqlcipher";
        let with_file = message_for_plaintext_backup("encrypted", base, Some(path));
        assert_eq!(with_file.matches(path).count(), 1);
        assert!(with_file.contains(PLAINTEXT_BACKUP_SENTENCE));
        assert!(with_file.starts_with(base));

        let stale = format!("{base} {PLAINTEXT_BACKUP_SENTENCE}{path}.");
        assert_eq!(message_for_plaintext_backup("encrypted", &stale, None), base);
        assert_eq!(
            message_for_plaintext_backup("encrypted", &stale, Some(path)).matches(path).count(),
            1
        );
        assert_eq!(message_for_plaintext_backup("plaintext", base, Some(path)), base);
        assert_eq!(message_for_plaintext_backup("recovery", base, Some(path)), base);
    }

    #[test]
    fn status_drops_the_backup_sentence_after_the_copy_is_deleted() {
        let (_dir, path) = temp_db();
        {
            let db = Database::open(&path).unwrap();
            db.create_project("Kept").unwrap();
        }
        let store = MemStore {
            key: Mutex::new(None),
            fail: false,
        };
        open_app_database(&path, &store).unwrap();
        let cached = DbAtRestStatus {
            mode: "encrypted".into(),
            message: "The manuscript database is encrypted. The key is in the system keyring.".into(),
        };
        let shown = status_from(cached.clone(), &path);
        assert_eq!(shown.mode, "encrypted");
        assert_eq!(shown.message.matches("pre-sqlcipher").count(), 1);
        delete_plaintext_backup(&path).unwrap();
        let after = status_from(cached, &path);
        assert!(!after.message.contains("pre-sqlcipher"));
        assert!(after.message.contains("The manuscript database is encrypted."));
    }
}
