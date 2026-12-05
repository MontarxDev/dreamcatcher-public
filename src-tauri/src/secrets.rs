//! API key storage.
//!
//! Keys are stored in the OS Secret Service (libsecret / GNOME Keyring on Linux Mint) via the
//! `keyring` crate, under service `com.dreamcatcher.desktop` with the provider id as the
//! account name. Keys are never written to SQLite or exports.
//!
//! If the Secret Service is unavailable, new keys stay in process memory for this session.
//! They are not written to `secrets.json`. The writer can set a passphrase; the same keys are
//! then stored in `secrets.enc` (AES-256-GCM, key from PBKDF2-HMAC-SHA256). A forgotten
//! passphrase cannot be recovered.
//!
//! An older plaintext `secrets.json` is copied to `secrets.json.pre-encrypt-backup` (mode 0600)
//! and removed as the live file. That backup is shredded after a passphrase file is written
//! and checked. Until then it is the reversible copy of the old keys.

use aes_gcm::aead::{Aead, KeyInit};
use aes_gcm::{Aes256Gcm, Nonce};
use keyring::Entry;
use pbkdf2::pbkdf2_hmac;
use serde::{Deserialize, Serialize};
use sha2::Sha256;
use std::collections::{BTreeSet, HashMap};
use std::fs;
use std::io::{Read, Write};
use std::os::unix::fs::OpenOptionsExt;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{LazyLock, Mutex};

const SERVICE_NAME: &str = "com.dreamcatcher.desktop";

/// Set once we've already logged a Secret Service fallback this process, so headless/CI runs
/// (which hit this on every call) don't spam stderr — one clear line is enough to explain why
/// `secrets.json` exists.
static FALLBACK_LOGGED: AtomicBool = AtomicBool::new(false);

/// Log once that the keyring is down. New keys stay in memory; nothing is written in plaintext.
fn log_fallback_once(e: &keyring::Error) {
    if !FALLBACK_LOGGED.swap(true, Ordering::SeqCst) {
        eprintln!(
            "[secrets] Secret Service unavailable ({e}); keys stay in memory for this session and are not written to secrets.json"
        );
    }
}

struct SessionKeys {
    keys: HashMap<String, String>,
    /// Legacy plaintext has already been copied into memory for this process.
    loaded_legacy: bool,
}

static SESSION: LazyLock<Mutex<SessionKeys>> = LazyLock::new(|| {
    Mutex::new(SessionKeys {
        keys: HashMap::new(),
        loaded_legacy: false,
    })
});
static PASSPHRASE: Mutex<Option<String>> = Mutex::new(None);

fn session_lock() -> std::sync::MutexGuard<'static, SessionKeys> {
    SESSION.lock().unwrap_or_else(|e| e.into_inner())
}

fn reset_session() {
    let mut session = session_lock();
    session.keys.clear();
    session.loaded_legacy = false;
    *PASSPHRASE.lock().unwrap_or_else(|e| e.into_inner()) = None;
}

/// Provider ids the keyring is enumerated for (there's no portable "list all credentials for a
/// service" API, so `list_providers_with_keys` checks these explicitly in addition to whatever
/// is left in the file fallback).
const KNOWN_PROVIDERS: &[&str] = &["grok", "openai", "anthropic", "gemini", "custom"];

#[derive(Debug, Default, Serialize, Deserialize)]
struct SecretsFile {
    keys: HashMap<String, String>,
}

/// Directory the plaintext fallback lives in. Overridable via `DREAMCATCHER_SECRETS_DIR` for
/// test isolation — production code never sets this env var.
fn secrets_dir() -> PathBuf {
    if let Ok(dir) = std::env::var("DREAMCATCHER_SECRETS_DIR") {
        return PathBuf::from(dir);
    }
    crate::paths::app_data_dir()
}

pub fn secrets_path() -> PathBuf {
    secrets_dir().join("secrets.json")
}

fn migrated_path() -> PathBuf {
    secrets_dir().join("secrets.json.migrated")
}

fn encrypted_path() -> PathBuf {
    secrets_dir().join("secrets.enc")
}

fn legacy_backup_path() -> PathBuf {
    secrets_dir().join("secrets.json.pre-encrypt-backup")
}

fn random_bytes(len: usize) -> Result<Vec<u8>, String> {
    let mut buf = vec![0u8; len];
    let mut file = fs::File::open("/dev/urandom").map_err(|e| e.to_string())?;
    file.read_exact(&mut buf).map_err(|e| e.to_string())?;
    Ok(buf)
}

fn derive_passphrase_key(passphrase: &str, salt: &[u8]) -> [u8; 32] {
    let mut key = [0u8; 32];
    pbkdf2_hmac::<Sha256>(passphrase.as_bytes(), salt, 100_000, &mut key);
    key
}

/// `DCSE` + version + salt + nonce + ciphertext. Wrong passphrase returns an error.
pub fn seal_secret_bytes(plaintext: &[u8], passphrase: &str) -> Result<Vec<u8>, String> {
    if passphrase.len() < 8 {
        return Err("Passphrase must be at least 8 characters.".into());
    }
    let salt = random_bytes(16)?;
    let nonce_bytes = random_bytes(12)?;
    let key = derive_passphrase_key(passphrase, &salt);
    let cipher = Aes256Gcm::new_from_slice(&key).map_err(|_| "Could not start encryption.".to_string())?;
    let ciphertext = cipher
        .encrypt(Nonce::from_slice(&nonce_bytes), plaintext)
        .map_err(|_| "Could not encrypt keys.".to_string())?;
    let mut out = Vec::with_capacity(4 + 1 + 16 + 12 + ciphertext.len());
    out.extend_from_slice(b"DCSE");
    out.push(1);
    out.extend_from_slice(&salt);
    out.extend_from_slice(&nonce_bytes);
    out.extend_from_slice(&ciphertext);
    Ok(out)
}

pub fn open_secret_bytes(blob: &[u8], passphrase: &str) -> Result<Vec<u8>, String> {
    if blob.len() < 4 + 1 + 16 + 12 + 16 || &blob[0..4] != b"DCSE" || blob[4] != 1 {
        return Err("The encrypted key file is not a DreamCatcher secrets file.".into());
    }
    let salt = &blob[5..21];
    let nonce = &blob[21..33];
    let ciphertext = &blob[33..];
    let key = derive_passphrase_key(passphrase, salt);
    let cipher = Aes256Gcm::new_from_slice(&key).map_err(|_| "Could not start decryption.".to_string())?;
    cipher
        .decrypt(Nonce::from_slice(nonce), ciphertext)
        .map_err(|_| "That passphrase did not unlock the saved keys.".to_string())
}

fn write_encrypted_file(data: &SecretsFile, passphrase: &str) -> Result<(), String> {
    let json = serde_json::to_vec(data).map_err(|e| e.to_string())?;
    let sealed = seal_secret_bytes(&json, passphrase)?;
    let path = encrypted_path();
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let mut file = fs::OpenOptions::new()
        .write(true)
        .create(true)
        .truncate(true)
        .mode(0o600)
        .open(&path)
        .map_err(|e| e.to_string())?;
    file.write_all(&sealed).map_err(|e| e.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&path, fs::Permissions::from_mode(0o600));
    }
    let opened = fs::read(&path).map_err(|e| e.to_string())?;
    let plain = open_secret_bytes(&opened, passphrase)?;
    if plain != json {
        return Err("Encrypted key file could not be read back. Plaintext was left in place.".into());
    }
    Ok(())
}

fn read_encrypted_file(passphrase: &str) -> Result<SecretsFile, String> {
    let path = encrypted_path();
    if !path.exists() {
        return Ok(SecretsFile::default());
    }
    let blob = fs::read(&path).map_err(|e| e.to_string())?;
    let plain = open_secret_bytes(&blob, passphrase)?;
    serde_json::from_slice(&plain).map_err(|e| e.to_string())
}

fn copy_mode_0600(from: &Path, to: &Path) -> Result<(), String> {
    let bytes = fs::read(from).map_err(|e| e.to_string())?;
    if let Some(parent) = to.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let mut file = fs::OpenOptions::new()
        .write(true)
        .create(true)
        .truncate(true)
        .mode(0o600)
        .open(to)
        .map_err(|e| e.to_string())?;
    file.write_all(&bytes).map_err(|e| e.to_string())
}

/// Copy a legacy plaintext file aside, load it into memory, and remove the live file.
fn promote_legacy_to_session() {
    let mut session = session_lock();
    if session.loaded_legacy {
        return;
    }
    let live = secrets_path();
    let backup = legacy_backup_path();
    let source = if live.exists() {
        if !backup.exists() {
            let _ = copy_mode_0600(&live, &backup);
        }
        Some(live.clone())
    } else if backup.exists() {
        Some(backup.clone())
    } else {
        None
    };
    if let Some(path) = source {
        if let Ok(text) = fs::read_to_string(&path) {
            if let Ok(data) = serde_json::from_str::<SecretsFile>(&text) {
                for (provider, value) in data.keys {
                    if !value.is_empty() && !session.keys.contains_key(&provider) {
                        session.keys.insert(provider, value);
                    }
                }
            }
        }
        if path == live {
            drop(session);
            secure_delete(&live);
            session_lock().loaded_legacy = true;
            return;
        }
    }
    session.loaded_legacy = true;
}

fn persist_encrypted_if_unlocked() -> Result<(), String> {
    let passphrase = PASSPHRASE.lock().unwrap_or_else(|e| e.into_inner()).clone();
    let Some(passphrase) = passphrase else {
        return Ok(());
    };
    let session = session_lock();
    let data = SecretsFile {
        keys: session.keys.clone(),
    };
    drop(session);
    write_encrypted_file(&data, &passphrase)?;
    secure_delete(&secrets_path());
    secure_delete(&legacy_backup_path());
    secure_delete(&migrated_path());
    Ok(())
}

#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageStatus {
    pub mode: String,
    pub message: String,
}

pub fn storage_status() -> StorageStatus {
    match keyring_get("grok") {
        Ok(_) => StorageStatus {
            mode: "keyring".into(),
            message: "API keys are stored in the system keyring and are not written to a file."
                .into(),
        },
        Err(e) if is_backend_unavailable(&e) => {
            let unlocked = PASSPHRASE.lock().unwrap_or_else(|err| err.into_inner()).is_some();
            if unlocked {
                StorageStatus {
                    mode: "encrypted".into(),
                    message: "The system keyring isn't available. API keys are in an encrypted file on this computer. They stay unlocked for this session.".into(),
                }
            } else if encrypted_path().exists() {
                StorageStatus {
                    mode: "locked".into(),
                    message: "The system keyring isn't available. Saved API keys are in an encrypted file. Enter the passphrase to unlock them for this session. They are not stored in plaintext.".into(),
                }
            } else {
                let backup = if legacy_backup_path().exists() {
                    " A plaintext backup from an older version is still on disk until you set a passphrase."
                } else {
                    ""
                };
                StorageStatus {
                    mode: "session".into(),
                    message: format!(
                        "The system keyring isn't available. API keys stay in memory for this session only and are not written in plaintext.{backup} Set a passphrase to save them in an encrypted file."
                    ),
                }
            }
        }
        Err(_) => StorageStatus {
            mode: "keyring".into(),
            message: "API keys are stored in the system keyring and are not written to a file."
                .into(),
        },
    }
}

pub fn set_fallback_passphrase(passphrase: &str) -> Result<(), String> {
    promote_legacy_to_session();
    let session = session_lock();
    let data = SecretsFile {
        keys: session.keys.clone(),
    };
    drop(session);
    write_encrypted_file(&data, passphrase)?;
    let check = read_encrypted_file(passphrase)?;
    if check.keys != data.keys {
        return Err("Encrypted key file did not match. The passphrase was not saved.".into());
    }
    *PASSPHRASE.lock().unwrap_or_else(|e| e.into_inner()) = Some(passphrase.to_string());
    secure_delete(&secrets_path());
    secure_delete(&legacy_backup_path());
    secure_delete(&migrated_path());
    Ok(())
}

pub fn unlock_fallback(passphrase: &str) -> Result<(), String> {
    let data = read_encrypted_file(passphrase)?;
    let mut session = session_lock();
    for (provider, value) in data.keys {
        if !value.is_empty() {
            session.keys.insert(provider, value);
        }
    }
    session.loaded_legacy = true;
    drop(session);
    *PASSPHRASE.lock().unwrap_or_else(|e| e.into_inner()) = Some(passphrase.to_string());
    Ok(())
}

fn load_file() -> Result<SecretsFile, String> {
    let path = secrets_path();
    if !path.exists() {
        return Ok(SecretsFile::default());
    }
    let mut file = fs::File::open(&path).map_err(|e| e.to_string())?;
    let mut buf = String::new();
    file.read_to_string(&mut buf).map_err(|e| e.to_string())?;
    if buf.trim().is_empty() {
        return Ok(SecretsFile::default());
    }
    serde_json::from_str(&buf).map_err(|e| e.to_string())
}

fn save_file(data: &SecretsFile) -> Result<(), String> {
    let path = secrets_path();
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let json = serde_json::to_string_pretty(data).map_err(|e| e.to_string())?;
    let mut file = fs::OpenOptions::new()
        .write(true)
        .create(true)
        .truncate(true)
        .mode(0o600)
        .open(&path)
        .map_err(|e| e.to_string())?;
    file.write_all(json.as_bytes()).map_err(|e| e.to_string())?;
    // Reinforce permissions on platforms that ignore OpenOptionsExt::mode on create.
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&path, fs::Permissions::from_mode(0o600));
    }
    Ok(())
}

fn remove_from_file(provider: &str) -> Result<(), String> {
    let mut data = load_file()?;
    if data.keys.remove(provider).is_some() {
        save_file(&data)?;
    }
    Ok(())
}

fn keyring_entry(provider: &str) -> Result<Entry, keyring::Error> {
    Entry::new(SERVICE_NAME, provider)
}

/// `Ok(None)` = no credential stored for this provider. `Err` = backend unavailable
/// (Secret Service missing/unreachable) — caller should fall back to the file.
fn keyring_get(provider: &str) -> Result<Option<String>, keyring::Error> {
    let entry = keyring_entry(provider)?;
    match entry.get_password() {
        Ok(pw) => Ok(Some(pw)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e),
    }
}

fn keyring_set(provider: &str, value: &str) -> Result<(), keyring::Error> {
    let entry = keyring_entry(provider)?;
    entry.set_password(value)
}

/// Best-effort delete; treats "wasn't there" as success.
fn keyring_delete(provider: &str) -> Result<(), keyring::Error> {
    let entry = keyring_entry(provider)?;
    match entry.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e),
    }
}

/// Anything other than "no such credential" means the backend itself isn't usable right now.
fn is_backend_unavailable(e: &keyring::Error) -> bool {
    !matches!(e, keyring::Error::NoEntry)
}

fn keyring_has_any(providers: impl Iterator<Item = String>) -> Result<bool, keyring::Error> {
    for provider in providers {
        match keyring_get(&provider) {
            Ok(Some(v)) if !v.is_empty() => return Ok(true),
            Ok(_) => continue,
            Err(e) => return Err(e),
        }
    }
    Ok(false)
}

/// Overwrite file contents with zeros (best-effort), fsync, then unlink.
/// Used so migrated plaintext API keys are not left recoverable beside the live store (SEC-002).
fn secure_delete(path: &Path) {
    if !path.exists() {
        return;
    }
    if let Ok(meta) = fs::metadata(path) {
        let len = meta.len() as usize;
        if let Ok(mut file) = fs::OpenOptions::new().write(true).open(path) {
            let zeros = vec![0u8; len.max(1)];
            let _ = file.write_all(&zeros);
            let _ = file.sync_all();
        }
    }
    let _ = fs::remove_file(path);
}

/// If an older build left `secrets.json.migrated` and the keyring already has
/// keys, shred the leftover plaintext backup (SEC-002).
fn wipe_migrated_backup_if_keyring_ready() {
    let dest = migrated_path();
    if !dest.exists() {
        return;
    }
    match keyring_has_any(KNOWN_PROVIDERS.iter().map(|s| (*s).to_string())) {
        Ok(true) => secure_delete(&dest),
        Ok(false) => {
            // Keyring empty — backup might be the only copy after a partial upgrade.
            // Leave it; a later successful migrate/set_key path will wipe it.
        }
        Err(_) => {
            // Secret Service down — do not delete the only recoverable copy.
        }
    }
}

/// Copy plaintext `secrets.json` keys into the keyring, then securely delete the
/// plaintext file so it stops being a source of truth (and is not left as
/// `secrets.json.migrated`). No-op if there's nothing to migrate, the keyring
/// already has data for these providers (don't clobber), or the backend is
/// unavailable (stay on the file fallback and try again on a future call).
fn migrate_if_needed() {
    wipe_migrated_backup_if_keyring_ready();

    let path = secrets_path();
    if !path.exists() {
        return;
    }
    let data = match load_file() {
        Ok(d) => d,
        Err(_) => return,
    };
    if data.keys.values().all(|v| v.is_empty()) {
        secure_delete(&path);
        return;
    }

    match keyring_has_any(data.keys.keys().cloned()) {
        Ok(true) => {
            // Keyring already holds data for these providers — don't overwrite it.
            // Plaintext file is redundant and dangerous; shred it (SEC-002).
            secure_delete(&path);
            secure_delete(&migrated_path());
        }
        Ok(false) => {
            let mut all_ok = true;
            for (provider, value) in data.keys.iter() {
                if value.is_empty() {
                    continue;
                }
                if keyring_set(provider, value).is_err() {
                    all_ok = false;
                }
            }
            if all_ok {
                secure_delete(&path);
                secure_delete(&migrated_path());
            }
        }
        Err(e) => {
            // Backend unavailable — load any old plaintext into memory and stop using the live file.
            log_fallback_once(&e);
            promote_legacy_to_session();
        }
    }
}

pub fn set_key(provider: &str, value: &str) -> Result<(), String> {
    let provider = provider.trim();
    if provider.is_empty() {
        return Err("Provider id required".into());
    }
    migrate_if_needed();
    let trimmed = value.trim();

    if trimmed.is_empty() {
        let _ = keyring_delete(provider);
        session_lock().keys.remove(provider);
        let _ = remove_from_file(provider);
        return persist_encrypted_if_unlocked();
    }

    match keyring_set(provider, trimmed) {
        Ok(()) => {
            // Avoid keeping two sources of truth once the keyring write succeeds.
            let _ = remove_from_file(provider);
            Ok(())
        }
        Err(e) if is_backend_unavailable(&e) => {
            log_fallback_once(&e);
            promote_legacy_to_session();
            session_lock().keys.insert(provider.to_string(), trimmed.to_string());
            persist_encrypted_if_unlocked()
        }
        Err(e) => Err(e.to_string()),
    }
}

/// Rust-internal accessor for the AI proxy — never exposed over Tauri IPC.
pub fn get_key(provider: &str) -> Result<Option<String>, String> {
    migrate_if_needed();
    match keyring_get(provider) {
        // Empty keyring entries must not shadow a plaintext secrets.json value
        // (otherwise has_key stays false while a Grok key is on disk).
        Ok(Some(v)) if !v.is_empty() => Ok(Some(v)),
        Ok(Some(_)) | Ok(None) => {
            if let Some(value) = session_lock().keys.get(provider).filter(|k| !k.is_empty()) {
                return Ok(Some(value.clone()));
            }
            Ok(load_file()?
                .keys
                .get(provider)
                .cloned()
                .filter(|k| !k.is_empty()))
        }
        Err(e) if is_backend_unavailable(&e) => {
            log_fallback_once(&e);
            promote_legacy_to_session();
            Ok(session_lock()
                .keys
                .get(provider)
                .cloned()
                .filter(|k| !k.is_empty()))
        }
        Err(e) => Err(e.to_string()),
    }
}

pub fn has_key(provider: &str) -> Result<bool, String> {
    Ok(get_key(provider)?.map(|k| !k.is_empty()).unwrap_or(false))
}

pub fn clear_all() -> Result<(), String> {
    let mut providers: BTreeSet<String> = KNOWN_PROVIDERS.iter().map(|s| s.to_string()).collect();
    if let Ok(data) = load_file() {
        providers.extend(data.keys.into_keys());
    }
    providers.extend(session_lock().keys.keys().cloned());
    for provider in providers {
        let _ = keyring_delete(&provider);
    }
    // Shred files before dropping memory so a reload cannot resurrect the backup.
    secure_delete(&secrets_path());
    secure_delete(&migrated_path());
    secure_delete(&encrypted_path());
    secure_delete(&legacy_backup_path());
    reset_session();
    Ok(())
}

pub fn list_providers_with_keys() -> Result<Vec<String>, String> {
    migrate_if_needed();
    let mut ids: BTreeSet<String> = BTreeSet::new();

    for provider in KNOWN_PROVIDERS {
        if let Ok(Some(v)) = keyring_get(provider) {
            if !v.is_empty() {
                ids.insert(provider.to_string());
            }
        }
    }

    promote_legacy_to_session();
    let session = session_lock();
    for (k, v) in &session.keys {
        if !v.is_empty() {
            ids.insert(k.clone());
        }
    }
    drop(session);

    // A still-present legacy file (keyring path before promotion) is included too.
    if let Ok(data) = load_file() {
        for (k, v) in data.keys {
            if !v.is_empty() {
                ids.insert(k);
            }
        }
    }

    Ok(ids.into_iter().collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::sync::Mutex;

    static LOCK: Mutex<()> = Mutex::new(());
    static COUNTER: AtomicU64 = AtomicU64::new(0);

    /// Point `secrets_dir()` at a fresh temp directory for the duration of the closure, then
    /// restore the previous env state. Callers must hold `LOCK` since env vars are process-wide.
    fn with_temp_secrets_dir<T>(f: impl FnOnce() -> T) -> T {
        let n = COUNTER.fetch_add(1, Ordering::SeqCst);
        let dir = std::env::temp_dir().join(format!(
            "dreamcatcher-secrets-test-{}-{}",
            std::process::id(),
            n
        ));
        fs::create_dir_all(&dir).unwrap();
        reset_session();
        let prev = std::env::var("DREAMCATCHER_SECRETS_DIR").ok();
        std::env::set_var("DREAMCATCHER_SECRETS_DIR", &dir);
        let result = f();
        match prev {
            Some(v) => std::env::set_var("DREAMCATCHER_SECRETS_DIR", v),
            None => std::env::remove_var("DREAMCATCHER_SECRETS_DIR"),
        }
        let _ = fs::remove_dir_all(&dir);
        result
    }

    #[test]
    fn set_get_clear_roundtrip() {
        let _g = LOCK.lock().unwrap();
        with_temp_secrets_dir(|| {
            let id = format!("test_{}", std::process::id());
            set_key(&id, "secret-value").unwrap();
            assert_eq!(get_key(&id).unwrap().as_deref(), Some("secret-value"));
            assert!(has_key(&id).unwrap());
            set_key(&id, "").unwrap();
            assert!(!has_key(&id).unwrap());
        });
    }

    #[test]
    fn clear_all_removes_everything() {
        let _g = LOCK.lock().unwrap();
        with_temp_secrets_dir(|| {
            set_key("grok", "grok-secret").unwrap();
            set_key("openai", "openai-secret").unwrap();
            assert!(has_key("grok").unwrap());
            assert!(has_key("openai").unwrap());

            clear_all().unwrap();

            assert!(!has_key("grok").unwrap());
            assert!(!has_key("openai").unwrap());
            assert!(list_providers_with_keys().unwrap().is_empty());
        });
    }

    #[test]
    fn list_providers_with_keys_reports_only_populated_providers() {
        let _g = LOCK.lock().unwrap();
        with_temp_secrets_dir(|| {
            assert!(list_providers_with_keys().unwrap().is_empty());
            set_key("anthropic", "anthropic-secret").unwrap();
            set_key("gemini", "gemini-secret").unwrap();
            let providers = list_providers_with_keys().unwrap();
            assert_eq!(
                providers,
                vec!["anthropic".to_string(), "gemini".to_string()]
            );
        });
    }

    /// Legacy plaintext `secrets.json` should still be readable via `get_key`, and after the
    /// call either (a) the backend accepted the migration and securely deleted the plaintext
    /// (no `.migrated` leftover), or (b) the backend is unavailable (typical in headless CI)
    /// and the plaintext file remains as the working fallback. The key must never be lost,
    /// and a successful migrate must not leave `secrets.json.migrated` (SEC-002).
    #[test]
    fn migration_preserves_legacy_file_keys() {
        let _g = LOCK.lock().unwrap();
        with_temp_secrets_dir(|| {
            let mut legacy = SecretsFile::default();
            legacy
                .keys
                .insert("grok".to_string(), "legacy-grok-value".to_string());
            save_file(&legacy).unwrap();
            let path = secrets_path();
            assert!(path.exists());

            let value = get_key("grok").unwrap();
            assert_eq!(value.as_deref(), Some("legacy-grok-value"));

            let migrated = migrated_path().exists();
            let file_still_present = secrets_path().exists();
            // Successful keyring migrate: no live file and no .migrated backup.
            // File fallback: live secrets.json remains; still no new .migrated.
            assert!(
                !migrated,
                "SEC-002: must not leave secrets.json.migrated after migrate/get"
            );
            if file_still_present {
                // Fallback path — key still readable from file.
                assert_eq!(
                    get_key("grok").unwrap().as_deref(),
                    Some("legacy-grok-value")
                );
            } else {
                // Migrated to keyring — key still readable from keyring.
                assert_eq!(
                    get_key("grok").unwrap().as_deref(),
                    Some("legacy-grok-value")
                );
            }
        });
    }

    #[test]
    fn secure_delete_removes_file_and_legacy_migrated_when_keyring_ready() {
        let _g = LOCK.lock().unwrap();
        with_temp_secrets_dir(|| {
            // Simulate an old install that left a .migrated backup.
            let dest = migrated_path();
            fs::write(&dest, br#"{"keys":{"grok":"stale-backup-secret"}}"#).unwrap();
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                let _ = fs::set_permissions(&dest, fs::Permissions::from_mode(0o600));
            }

            // Put a live key in keyring/file via set_key so keyring_has_any can succeed
            // when Secret Service is up; when it is not, wipe is a no-op (safe).
            set_key("grok", "live-grok").unwrap();
            wipe_migrated_backup_if_keyring_ready();

            match keyring_get("grok") {
                Ok(Some(v)) if !v.is_empty() => {
                    assert!(
                        !migrated_path().exists(),
                        "SEC-002: .migrated must be shredded when keyring has keys"
                    );
                }
                _ => {
                    // Secret Service unavailable — backup may remain; that is expected.
                }
            }
        });
    }

    /// `log_fallback_once` must only ever print once per process, even when called repeatedly
    /// (as happens on every `get_key`/`set_key` while the Secret Service stays unreachable) —
    /// otherwise a locked keyring would spam stderr on every keystroke-adjacent call.
    #[test]
    fn log_fallback_once_is_idempotent() {
        let _g = LOCK.lock().unwrap();
        let before = FALLBACK_LOGGED.load(Ordering::SeqCst);
        log_fallback_once(&keyring::Error::NoStorageAccess(Box::new(
            std::io::Error::other("test: no storage access"),
        )));
        assert!(FALLBACK_LOGGED.load(Ordering::SeqCst));
        // Calling it again must not panic or otherwise misbehave; state stays "logged".
        log_fallback_once(&keyring::Error::NoStorageAccess(Box::new(
            std::io::Error::other("test: no storage access again"),
        )));
        assert!(FALLBACK_LOGGED.load(Ordering::SeqCst));
        // Restore prior state so this test doesn't leak into others' expectations.
        FALLBACK_LOGGED.store(before, Ordering::SeqCst);
    }

    #[test]
    fn set_key_does_not_write_a_plaintext_secret() {
        let _g = LOCK.lock().unwrap();
        with_temp_secrets_dir(|| {
            set_key("grok", "super-secret-value").unwrap();
            assert_eq!(get_key("grok").unwrap().as_deref(), Some("super-secret-value"));
            if secrets_path().exists() {
                let text = fs::read_to_string(secrets_path()).unwrap();
                assert!(
                    !text.contains("super-secret-value"),
                    "plaintext secrets.json must not hold the key"
                );
            }
        });
    }

    #[test]
    fn passphrase_seal_roundtrip_rejects_the_wrong_passphrase() {
        let sealed = seal_secret_bytes(br#"{"keys":{"grok":"abc"}}"#, "correct horse").unwrap();
        let opened = open_secret_bytes(&sealed, "correct horse").unwrap();
        assert_eq!(opened, br#"{"keys":{"grok":"abc"}}"#);
        assert!(open_secret_bytes(&sealed, "wrong passphrase").is_err());
        assert!(seal_secret_bytes(b"{}", "short").is_err());
    }

    #[test]
    fn passphrase_file_replaces_the_plaintext_backup() {
        let _g = LOCK.lock().unwrap();
        with_temp_secrets_dir(|| {
            let mut legacy = SecretsFile::default();
            legacy
                .keys
                .insert("grok".into(), "legacy-grok-value".into());
            save_file(&legacy).unwrap();
            set_fallback_passphrase("correct horse").unwrap();
            assert!(!secrets_path().exists());
            assert!(!legacy_backup_path().exists());
            assert!(encrypted_path().exists());
            let enc = fs::read(encrypted_path()).unwrap();
            assert!(!enc.windows(18).any(|w| w == b"legacy-grok-value"));
            reset_session();
            assert!(get_key("grok").unwrap().is_none() || keyring_get("grok").ok().flatten().is_some());
            unlock_fallback("correct horse").unwrap();
            assert_eq!(get_key("grok").unwrap().as_deref(), Some("legacy-grok-value"));
        });
    }

    #[test]
    fn migration_is_idempotent_for_empty_file() {
        let _g = LOCK.lock().unwrap();
        with_temp_secrets_dir(|| {
            save_file(&SecretsFile::default()).unwrap();
            assert!(secrets_path().exists());
            migrate_if_needed();
            // Empty legacy file is securely deleted — not left as .migrated (SEC-002).
            assert!(!secrets_path().exists());
            assert!(!migrated_path().exists());
        });
    }
}
