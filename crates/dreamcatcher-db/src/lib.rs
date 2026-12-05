use chrono::{SecondsFormat, Utc};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use thiserror::Error;
use uuid::Uuid;

const MIGRATION_V1: &str = r#"
CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  word_count INTEGER NOT NULL DEFAULT 0,
  thumbnail_path TEXT
);

CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  parent_id TEXT REFERENCES documents(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('folder', 'document')),
  body TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_documents_project ON documents(project_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_documents_parent ON documents(parent_id);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
"#;

const MIGRATION_V2: &str = r#"
CREATE TABLE IF NOT EXISTS story_bibles (
  project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  enabled INTEGER NOT NULL DEFAULT 1,
  data_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
"#;

const MIGRATION_V3: &str = r#"
ALTER TABLE projects ADD COLUMN deleted_at TEXT;
ALTER TABLE documents ADD COLUMN deleted_at TEXT;
"#;

/// V5: background whole-project Bible sync state (no manuscript text is
/// stored; `sketch` is an irreversible hashed word-bucket count).
const MIGRATION_V5: &str = r#"
CREATE TABLE IF NOT EXISTS bible_scan_chunks (
  project_id    TEXT NOT NULL REFERENCES projects(id)  ON DELETE CASCADE,
  document_id   TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  chunk_hash    TEXT NOT NULL,
  ordinal       INTEGER NOT NULL,
  words         INTEGER NOT NULL,
  local_at      TEXT,
  ai_at         TEXT,
  ai_model      TEXT,
  status        TEXT NOT NULL,
  reason        TEXT,
  fail_count    INTEGER NOT NULL DEFAULT 0,
  next_retry_at TEXT,
  sketch        TEXT,
  PRIMARY KEY (document_id, chunk_hash)
);
CREATE INDEX IF NOT EXISTS idx_bible_scan_project ON bible_scan_chunks(project_id);

CREATE TABLE IF NOT EXISTS bible_scan_ledger (
  project_id     TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  day            TEXT NOT NULL,
  ai_calls       INTEGER NOT NULL DEFAULT 0,
  est_in_tokens  INTEGER NOT NULL DEFAULT 0,
  est_out_tokens INTEGER NOT NULL DEFAULT 0,
  auto_creates   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (project_id, day)
);
"#;

/// Allowed `bible_scan_chunks.status` values.
const SCAN_STATUSES: [&str; 5] = ["pending", "local", "ai", "ai_not_needed", "failed"];

#[derive(Debug, Error)]
pub enum DbError {
    #[error("sqlite error: {0}")]
    Sqlite(#[from] rusqlite::Error),
    #[error("not found: {0}")]
    NotFound(String),
    #[error("invalid argument: {0}")]
    Invalid(String),
    #[error("io error: {0}")]
    Io(#[from] std::io::Error),
}

pub type Result<T> = std::result::Result<T, DbError>;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Project {
    pub id: String,
    pub name: String,
    pub created_at: String,
    pub updated_at: String,
    pub word_count: i64,
    pub thumbnail_path: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub deleted_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Document {
    pub id: String,
    pub project_id: String,
    pub parent_id: Option<String>,
    pub title: String,
    pub kind: String,
    pub body: String,
    pub sort_order: i64,
    pub created_at: String,
    pub updated_at: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub deleted_at: Option<String>,
    /// When true, document is omitted from AI context assemblers.
    #[serde(default)]
    pub exclude_from_ai: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct StoryBibleRecord {
    pub project_id: String,
    pub enabled: bool,
    pub data_json: String,
    pub updated_at: String,
}

/// One chapter part's background-sync state (keyed by document + content hash).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BibleScanChunk {
    pub project_id: String,
    pub document_id: String,
    pub chunk_hash: String,
    pub ordinal: i64,
    pub words: i64,
    #[serde(default)]
    pub local_at: Option<String>,
    #[serde(default)]
    pub ai_at: Option<String>,
    #[serde(default)]
    pub ai_model: Option<String>,
    pub status: String,
    #[serde(default)]
    pub reason: Option<String>,
    #[serde(default)]
    pub fail_count: i64,
    #[serde(default)]
    pub next_retry_at: Option<String>,
    #[serde(default)]
    pub sketch: Option<String>,
}

/// Background-sync usage for one project on one local calendar day.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct BibleScanLedger {
    pub project_id: String,
    pub day: String,
    pub ai_calls: i64,
    pub est_in_tokens: i64,
    pub est_out_tokens: i64,
    pub auto_creates: i64,
}

pub struct Database {
    conn: Connection,
}

fn apply_sqlcipher_key(conn: &Connection, key_hex: &str) -> Result<()> {
    let hex_key = key_hex.trim();
    if hex_key.len() < 32 || !hex_key.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err(DbError::Invalid(
            "database key must be at least 32 hex digits".into(),
        ));
    }
    conn.pragma_update(None, "key", format!("x'{hex_key}'"))?;
    Ok(())
}

/// True when the file starts with the SQLite header. Encrypted SQLCipher files do not.
pub fn sqlite_file_is_plaintext(path: &std::path::Path) -> bool {
    let mut file = match std::fs::File::open(path) {
        Ok(file) => file,
        Err(_) => return false,
    };
    let mut header = [0u8; 16];
    match std::io::Read::read_exact(&mut file, &mut header) {
        Ok(()) => header == *b"SQLite format 3\0",
        Err(_) => false,
    }
}

/// Copy a plaintext database into a new SQLCipher file. The source is not modified.
pub fn export_plaintext_to_encrypted(
    plain: &std::path::Path,
    dest: &std::path::Path,
    key_hex: &str,
) -> Result<()> {
    if !sqlite_file_is_plaintext(plain) {
        return Err(DbError::Invalid(
            "refusing to migrate a file that is not a plaintext SQLite database".into(),
        ));
    }
    if dest.exists() {
        std::fs::remove_file(dest)?;
    }
    let conn = Connection::open(plain)?;
    let _ = conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");
    let key = format!("x'{}'", key_hex.trim());
    let dest_escaped = dest.to_string_lossy().replace('\'', "''");
    conn.execute_batch(&format!(
        "ATTACH DATABASE '{dest_escaped}' AS encrypted KEY \"{key}\";\n\
         SELECT sqlcipher_export('encrypted');\n\
         DETACH DATABASE encrypted;"
    ))?;
    Ok(())
}

impl Database {
    pub fn open(path: impl AsRef<std::path::Path>) -> Result<Self> {
        Self::open_with_key(path, None)
    }

    /// Open a database. `key_hex` is a SQLCipher raw key (hex, at least 32 digits).
    /// `None` opens a plaintext SQLite file.
    pub fn open_with_key(path: impl AsRef<std::path::Path>, key_hex: Option<&str>) -> Result<Self> {
        if let Some(parent) = path.as_ref().parent() {
            std::fs::create_dir_all(parent)?;
        }
        let conn = Connection::open(&path)?;
        if let Some(hex_key) = key_hex {
            apply_sqlcipher_key(&conn, hex_key)?;
        }
        let db = Self { conn };
        db.migrate()?;
        Ok(db)
    }

    pub fn open_in_memory() -> Result<Self> {
        let conn = Connection::open_in_memory()?;
        let db = Self { conn };
        db.migrate()?;
        Ok(db)
    }

    pub fn migrate(&self) -> Result<()> {
        self.conn.execute_batch("PRAGMA foreign_keys = ON;")?;
        self.conn.execute_batch(MIGRATION_V1)?;
        self.ensure_migration(1)?;
        self.conn.execute_batch(MIGRATION_V2)?;
        self.ensure_migration(2)?;
        // V3 may fail ALTER if columns already exist on a re-run of the batch;
        // ensure_migration gates applying once, and ALTER is idempotent enough
        // via try/ignore duplicate-column errors.
        if self.migration_applied(3)?.is_none() {
            let _ = self
                .conn
                .execute_batch("ALTER TABLE projects ADD COLUMN deleted_at TEXT;");
            let _ = self
                .conn
                .execute_batch("ALTER TABLE documents ADD COLUMN deleted_at TEXT;");
            let _ = MIGRATION_V3;
            self.ensure_migration(3)?;
        }
        // V4: per-document exclude-from-AI flag (Wave 3A / Q5 companion).
        if self.migration_applied(4)?.is_none() {
            let _ = self.conn.execute_batch(
                "ALTER TABLE documents ADD COLUMN exclude_from_ai INTEGER NOT NULL DEFAULT 0;",
            );
            self.ensure_migration(4)?;
        }
        // V5: background Bible sync state + daily ledger.
        self.conn.execute_batch(MIGRATION_V5)?;
        self.ensure_migration(5)?;
        Ok(())
    }

    fn migration_applied(&self, version: i64) -> Result<Option<i64>> {
        self.conn
            .query_row(
                "SELECT version FROM schema_migrations WHERE version = ?1",
                params![version],
                |row| row.get(0),
            )
            .optional()
            .map_err(DbError::from)
    }

    fn ensure_migration(&self, version: i64) -> Result<()> {
        let applied: Option<i64> = self
            .conn
            .query_row(
                "SELECT version FROM schema_migrations WHERE version = ?1",
                params![version],
                |row| row.get(0),
            )
            .optional()?;
        if applied.is_none() {
            self.conn.execute(
                "INSERT INTO schema_migrations (version, applied_at) VALUES (?1, ?2)",
                params![version, now()],
            )?;
        }
        Ok(())
    }

    pub fn list_projects(&self) -> Result<Vec<Project>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, name, created_at, updated_at, word_count, thumbnail_path, deleted_at
             FROM projects
             WHERE deleted_at IS NULL
             ORDER BY updated_at DESC",
        )?;
        let rows = stmt.query_map([], map_project)?;
        rows.collect::<std::result::Result<Vec<_>, _>>()
            .map_err(DbError::from)
    }

    pub fn list_deleted_projects(&self) -> Result<Vec<Project>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, name, created_at, updated_at, word_count, thumbnail_path, deleted_at
             FROM projects
             WHERE deleted_at IS NOT NULL
             ORDER BY deleted_at DESC",
        )?;
        let rows = stmt.query_map([], map_project)?;
        rows.collect::<std::result::Result<Vec<_>, _>>()
            .map_err(DbError::from)
    }

    pub fn get_project(&self, id: &str) -> Result<Project> {
        self.conn
            .query_row(
                "SELECT id, name, created_at, updated_at, word_count, thumbnail_path, deleted_at
                 FROM projects WHERE id = ?1",
                params![id],
                map_project,
            )
            .optional()?
            .ok_or_else(|| DbError::NotFound(format!("project {id}")))
    }

    pub fn create_project(&self, name: &str) -> Result<Project> {
        let id = Uuid::new_v4().to_string();
        let ts = now();
        self.conn.execute(
            "INSERT INTO projects (id, name, created_at, updated_at, word_count)
             VALUES (?1, ?2, ?3, ?3, 0)",
            params![id, name, ts],
        )?;

        // Default root document
        let doc_id = Uuid::new_v4().to_string();
        self.conn.execute(
            "INSERT INTO documents
             (id, project_id, parent_id, title, kind, body, sort_order, created_at, updated_at)
             VALUES (?1, ?2, NULL, 'Untitled', 'document', '', 0, ?3, ?3)",
            params![doc_id, id, ts],
        )?;

        self.save_story_bible(&id, true, &default_bible_json())?;

        self.get_project(&id)
    }

    pub fn rename_project(&self, id: &str, name: &str) -> Result<Project> {
        let updated = self.conn.execute(
            "UPDATE projects SET name = ?1, updated_at = ?2 WHERE id = ?3",
            params![name, now(), id],
        )?;
        if updated == 0 {
            return Err(DbError::NotFound(format!("project {id}")));
        }
        self.get_project(id)
    }

    /// Soft-delete: hide from normal lists; recoverable from Recycling Bin.
    pub fn delete_project(&self, id: &str) -> Result<()> {
        let updated = self.conn.execute(
            "UPDATE projects SET deleted_at = ?1, updated_at = ?1
             WHERE id = ?2 AND deleted_at IS NULL",
            params![now(), id],
        )?;
        if updated == 0 {
            return Err(DbError::NotFound(format!("project {id}")));
        }
        Ok(())
    }

    pub fn restore_project(&self, id: &str) -> Result<Project> {
        let updated = self.conn.execute(
            "UPDATE projects SET deleted_at = NULL, updated_at = ?1
             WHERE id = ?2 AND deleted_at IS NOT NULL",
            params![now(), id],
        )?;
        if updated == 0 {
            return Err(DbError::NotFound(format!("deleted project {id}")));
        }
        self.get_project(id)
    }

    /// Permanent delete (CASCADE removes docs + bible). Only for a project already in the
    /// Recycling Bin: a live project can never be hard-deleted (never-delete rule).
    pub fn purge_project(&self, id: &str) -> Result<()> {
        let deleted = self.conn.execute(
            "DELETE FROM projects WHERE id = ?1 AND deleted_at IS NOT NULL",
            params![id],
        )?;
        if deleted == 0 {
            return Err(DbError::NotFound(format!("deleted project {id}")));
        }
        Ok(())
    }

    pub fn touch_project(&self, id: &str, word_count: Option<i64>) -> Result<()> {
        if let Some(wc) = word_count {
            self.conn.execute(
                "UPDATE projects SET updated_at = ?1, word_count = ?2 WHERE id = ?3",
                params![now(), wc, id],
            )?;
        } else {
            self.conn.execute(
                "UPDATE projects SET updated_at = ?1 WHERE id = ?2",
                params![now(), id],
            )?;
        }
        Ok(())
    }

    pub fn list_documents(&self, project_id: &str) -> Result<Vec<Document>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, project_id, parent_id, title, kind, body, sort_order, created_at, updated_at, deleted_at,
                    COALESCE(exclude_from_ai, 0)
             FROM documents
             WHERE project_id = ?1 AND deleted_at IS NULL
             ORDER BY sort_order ASC, created_at ASC",
        )?;
        let rows = stmt.query_map(params![project_id], map_document)?;
        rows.collect::<std::result::Result<Vec<_>, _>>()
            .map_err(DbError::from)
    }

    /// Live and Recycling Bin documents for one project. Backups use this so a
    /// snapshot taken before Empty bin still holds binned chapters.
    pub fn list_all_documents(&self, project_id: &str) -> Result<Vec<Document>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, project_id, parent_id, title, kind, body, sort_order, created_at, updated_at, deleted_at,
                    COALESCE(exclude_from_ai, 0)
             FROM documents
             WHERE project_id = ?1
             ORDER BY sort_order ASC, created_at ASC",
        )?;
        let rows = stmt.query_map(params![project_id], map_document)?;
        rows.collect::<std::result::Result<Vec<_>, _>>()
            .map_err(DbError::from)
    }

    pub fn list_deleted_documents(&self, project_id: Option<&str>) -> Result<Vec<Document>> {
        if let Some(pid) = project_id {
            let mut stmt = self.conn.prepare(
                "SELECT id, project_id, parent_id, title, kind, body, sort_order, created_at, updated_at, deleted_at,
                        COALESCE(exclude_from_ai, 0)
                 FROM documents
                 WHERE project_id = ?1 AND deleted_at IS NOT NULL
                 ORDER BY deleted_at DESC",
            )?;
            let rows = stmt.query_map(params![pid], map_document)?;
            return rows
                .collect::<std::result::Result<Vec<_>, _>>()
                .map_err(DbError::from);
        }
        let mut stmt = self.conn.prepare(
            "SELECT id, project_id, parent_id, title, kind, body, sort_order, created_at, updated_at, deleted_at,
                    COALESCE(exclude_from_ai, 0)
             FROM documents
             WHERE deleted_at IS NOT NULL
             ORDER BY deleted_at DESC",
        )?;
        let rows = stmt.query_map([], map_document)?;
        rows.collect::<std::result::Result<Vec<_>, _>>()
            .map_err(DbError::from)
    }

    pub fn get_document(&self, id: &str) -> Result<Document> {
        self.conn
            .query_row(
                "SELECT id, project_id, parent_id, title, kind, body, sort_order, created_at, updated_at, deleted_at,
                        COALESCE(exclude_from_ai, 0)
                 FROM documents WHERE id = ?1",
                params![id],
                map_document,
            )
            .optional()?
            .ok_or_else(|| DbError::NotFound(format!("document {id}")))
    }

    pub fn create_document(
        &self,
        project_id: &str,
        title: &str,
        kind: &str,
        parent_id: Option<&str>,
    ) -> Result<Document> {
        if kind != "folder" && kind != "document" {
            return Err(DbError::Invalid(format!("kind {kind}")));
        }
        let _ = self.get_project(project_id)?;
        let next_order: i64 = self.conn.query_row(
            "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM documents
             WHERE project_id = ?1 AND (
               (parent_id IS NULL AND ?2 IS NULL) OR parent_id = ?2
             )",
            params![project_id, parent_id],
            |row| row.get(0),
        )?;
        let id = Uuid::new_v4().to_string();
        let ts = now();
        self.conn.execute(
            "INSERT INTO documents
             (id, project_id, parent_id, title, kind, body, sort_order, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, '', ?6, ?7, ?7)",
            params![id, project_id, parent_id, title, kind, next_order, ts],
        )?;
        self.touch_project(project_id, None)?;
        self.get_document(&id)
    }

    pub fn rename_document(&self, id: &str, title: &str) -> Result<Document> {
        let doc = self.get_document(id)?;
        self.conn.execute(
            "UPDATE documents SET title = ?1, updated_at = ?2 WHERE id = ?3",
            params![title, now(), id],
        )?;
        self.touch_project(&doc.project_id, None)?;
        self.get_document(id)
    }

    pub fn set_document_exclude_from_ai(
        &self,
        id: &str,
        exclude_from_ai: bool,
    ) -> Result<Document> {
        let doc = self.get_document(id)?;
        self.conn.execute(
            "UPDATE documents SET exclude_from_ai = ?1, updated_at = ?2 WHERE id = ?3",
            params![if exclude_from_ai { 1 } else { 0 }, now(), id],
        )?;
        self.touch_project(&doc.project_id, None)?;
        self.get_document(id)
    }

    /// Soft-delete document and descendants.
    pub fn delete_document(&self, id: &str) -> Result<()> {
        let doc = self.get_document(id)?;
        if doc.deleted_at.is_some() {
            return Err(DbError::NotFound(format!("document {id}")));
        }
        let ts = now();
        let mut to_delete = vec![id.to_string()];
        let mut i = 0;
        while i < to_delete.len() {
            let parent = to_delete[i].clone();
            let mut stmt = self.conn.prepare(
                "SELECT id FROM documents
                 WHERE parent_id = ?1 AND deleted_at IS NULL",
            )?;
            let children: Vec<String> = stmt
                .query_map(params![parent], |row| row.get(0))?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            for child in children {
                if !to_delete.contains(&child) {
                    to_delete.push(child);
                }
            }
            i += 1;
        }
        for doc_id in &to_delete {
            self.conn.execute(
                "UPDATE documents SET deleted_at = ?1, updated_at = ?1 WHERE id = ?2",
                params![ts, doc_id],
            )?;
        }
        self.touch_project(&doc.project_id, None)?;
        Ok(())
    }

    pub fn restore_document(&self, id: &str) -> Result<Document> {
        let doc = self.get_document(id)?;
        if doc.deleted_at.is_none() {
            return Err(DbError::NotFound(format!("deleted document {id}")));
        }
        self.conn.execute(
            "UPDATE documents SET deleted_at = NULL, updated_at = ?1 WHERE id = ?2",
            params![now(), id],
        )?;
        self.touch_project(&doc.project_id, None)?;
        self.get_document(id)
    }

    /// Permanent delete, only for a document already in the Recycling Bin (never-delete rule).
    pub fn purge_document(&self, id: &str) -> Result<()> {
        let doc = self.get_document(id)?;
        let deleted = self.conn.execute(
            "DELETE FROM documents WHERE id = ?1 AND deleted_at IS NOT NULL",
            params![id],
        )?;
        if deleted == 0 {
            return Err(DbError::NotFound(format!("deleted document {id}")));
        }
        self.touch_project(&doc.project_id, None)?;
        Ok(())
    }

    pub fn update_document_body(&self, id: &str, body: &str) -> Result<Document> {
        let doc = self.get_document(id)?;
        let ts = now();
        self.conn.execute(
            "UPDATE documents SET body = ?1, updated_at = ?2 WHERE id = ?3",
            params![body, ts, id],
        )?;
        let docs = self.list_documents(&doc.project_id)?;
        let total = count_project_words(&docs, id, body);
        self.touch_project(&doc.project_id, Some(total))?;
        self.get_document(id)
    }

    pub fn reorder_documents(
        &self,
        project_id: &str,
        ordered_ids: &[String],
    ) -> Result<Vec<Document>> {
        let tx = self.conn.unchecked_transaction()?;
        for (index, id) in ordered_ids.iter().enumerate() {
            let updated = tx.execute(
                "UPDATE documents SET sort_order = ?1, updated_at = ?2
                 WHERE id = ?3 AND project_id = ?4",
                params![index as i64, now(), id, project_id],
            )?;
            if updated == 0 {
                return Err(DbError::NotFound(format!("document {id}")));
            }
        }
        tx.commit()?;
        self.touch_project(project_id, None)?;
        self.list_documents(project_id)
    }

    pub fn move_document(
        &self,
        id: &str,
        new_parent_id: Option<&str>,
        sort_order: i64,
    ) -> Result<Document> {
        let doc = self.get_document(id)?;
        self.conn.execute(
            "UPDATE documents SET parent_id = ?1, sort_order = ?2, updated_at = ?3 WHERE id = ?4",
            params![new_parent_id, sort_order, now(), id],
        )?;
        self.touch_project(&doc.project_id, None)?;
        self.get_document(id)
    }

    pub fn set_setting(&self, key: &str, value: &str) -> Result<()> {
        self.conn.execute(
            "INSERT INTO settings (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![key, value],
        )?;
        Ok(())
    }

    pub fn get_setting(&self, key: &str) -> Result<Option<String>> {
        self.conn
            .query_row(
                "SELECT value FROM settings WHERE key = ?1",
                params![key],
                |row| row.get(0),
            )
            .optional()
            .map_err(DbError::from)
    }

    /// Read the Story Bible without creating a default row.
    pub fn peek_story_bible(&self, project_id: &str) -> Result<Option<StoryBibleRecord>> {
        self.conn
            .query_row(
                "SELECT project_id, enabled, data_json, updated_at FROM story_bibles WHERE project_id = ?1",
                params![project_id],
                map_story_bible,
            )
            .optional()
            .map_err(DbError::from)
    }

    pub fn get_story_bible(&self, project_id: &str) -> Result<StoryBibleRecord> {
        let _ = self.get_project(project_id)?;
        let row = self
            .conn
            .query_row(
                "SELECT project_id, enabled, data_json, updated_at FROM story_bibles WHERE project_id = ?1",
                params![project_id],
                map_story_bible,
            )
            .optional()?;
        if let Some(record) = row {
            return Ok(record);
        }
        self.save_story_bible(project_id, true, &default_bible_json())
    }

    pub fn save_story_bible(
        &self,
        project_id: &str,
        enabled: bool,
        data_json: &str,
    ) -> Result<StoryBibleRecord> {
        let _ = self.get_project(project_id)?;
        // Validate JSON
        let _: serde_json::Value = serde_json::from_str(data_json)
            .map_err(|e| DbError::Invalid(format!("bible json: {e}")))?;
        let ts = now();
        self.conn.execute(
            "INSERT INTO story_bibles (project_id, enabled, data_json, updated_at)
             VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(project_id) DO UPDATE SET
               enabled = excluded.enabled,
               data_json = excluded.data_json,
               updated_at = excluded.updated_at",
            params![project_id, enabled as i64, data_json, ts],
        )?;
        self.touch_project(project_id, None)?;
        Ok(StoryBibleRecord {
            project_id: project_id.to_string(),
            enabled,
            data_json: data_json.to_string(),
            updated_at: ts,
        })
    }

    // ── Background Bible sync (V5) ──────────────────────────────────────────

    pub fn load_scan_chunks(&self, project_id: &str) -> Result<Vec<BibleScanChunk>> {
        let mut stmt = self.conn.prepare(
            "SELECT project_id, document_id, chunk_hash, ordinal, words, local_at, ai_at,
                    ai_model, status, reason, fail_count, next_retry_at, sketch
             FROM bible_scan_chunks WHERE project_id = ?1
             ORDER BY document_id, ordinal",
        )?;
        let rows = stmt.query_map(params![project_id], map_scan_chunk)?;
        rows.collect::<std::result::Result<Vec<_>, _>>()
            .map_err(DbError::from)
    }

    /// Insert or replace rows by `(document_id, chunk_hash)`.
    pub fn upsert_scan_chunks(&self, rows: &[BibleScanChunk]) -> Result<()> {
        for r in rows {
            if !SCAN_STATUSES.contains(&r.status.as_str()) {
                return Err(DbError::Invalid(format!("scan status {}", r.status)));
            }
            if r.chunk_hash.trim().is_empty() {
                return Err(DbError::Invalid("empty chunk hash".into()));
            }
        }
        let tx = self.conn.unchecked_transaction()?;
        for r in rows {
            tx.execute(
                "INSERT INTO bible_scan_chunks
                   (project_id, document_id, chunk_hash, ordinal, words, local_at, ai_at,
                    ai_model, status, reason, fail_count, next_retry_at, sketch)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
                 ON CONFLICT(document_id, chunk_hash) DO UPDATE SET
                   project_id = excluded.project_id,
                   ordinal = excluded.ordinal,
                   words = excluded.words,
                   local_at = excluded.local_at,
                   ai_at = excluded.ai_at,
                   ai_model = excluded.ai_model,
                   status = excluded.status,
                   reason = excluded.reason,
                   fail_count = excluded.fail_count,
                   next_retry_at = excluded.next_retry_at,
                   sketch = excluded.sketch",
                params![
                    r.project_id,
                    r.document_id,
                    r.chunk_hash,
                    r.ordinal,
                    r.words,
                    r.local_at,
                    r.ai_at,
                    r.ai_model,
                    r.status,
                    r.reason,
                    r.fail_count,
                    r.next_retry_at,
                    r.sketch
                ],
            )?;
        }
        tx.commit()?;
        Ok(())
    }

    /// Delete this document's rows whose hash is not in `keep_hashes`.
    /// Returns the number of rows removed.
    pub fn prune_scan_chunks(&self, document_id: &str, keep_hashes: &[String]) -> Result<usize> {
        let mut stmt = self
            .conn
            .prepare("SELECT chunk_hash FROM bible_scan_chunks WHERE document_id = ?1")?;
        let hashes: Vec<String> = stmt
            .query_map(params![document_id], |row| row.get(0))?
            .collect::<std::result::Result<Vec<_>, _>>()?;
        let mut removed = 0;
        for h in hashes {
            if keep_hashes.contains(&h) {
                continue;
            }
            removed += self.conn.execute(
                "DELETE FROM bible_scan_chunks WHERE document_id = ?1 AND chunk_hash = ?2",
                params![document_id, h],
            )?;
        }
        Ok(removed)
    }

    /// "Re-check all": forget every AI check of the project (sketches kept),
    /// so each part is planned again. Returns the number of rows reset.
    pub fn clear_scan_ai(&self, project_id: &str) -> Result<usize> {
        let n = self.conn.execute(
            "UPDATE bible_scan_chunks
             SET ai_at = NULL, ai_model = NULL, status = 'pending', reason = 'recheck',
                 fail_count = 0, next_retry_at = NULL
             WHERE project_id = ?1",
            params![project_id],
        )?;
        Ok(n)
    }

    pub fn get_scan_ledger(&self, project_id: &str, day: &str) -> Result<BibleScanLedger> {
        let row = self
            .conn
            .query_row(
                "SELECT project_id, day, ai_calls, est_in_tokens, est_out_tokens, auto_creates
                 FROM bible_scan_ledger WHERE project_id = ?1 AND day = ?2",
                params![project_id, day],
                |row| {
                    Ok(BibleScanLedger {
                        project_id: row.get(0)?,
                        day: row.get(1)?,
                        ai_calls: row.get(2)?,
                        est_in_tokens: row.get(3)?,
                        est_out_tokens: row.get(4)?,
                        auto_creates: row.get(5)?,
                    })
                },
            )
            .optional()?;
        Ok(row.unwrap_or(BibleScanLedger {
            project_id: project_id.to_string(),
            day: day.to_string(),
            ..Default::default()
        }))
    }

    /// Add usage to the project's ledger row for `day` (created on demand).
    pub fn add_scan_ledger(&self, delta: &BibleScanLedger) -> Result<BibleScanLedger> {
        if delta.day.trim().is_empty() {
            return Err(DbError::Invalid("empty ledger day".into()));
        }
        let _ = self.get_project(&delta.project_id)?;
        self.conn.execute(
            "INSERT INTO bible_scan_ledger
               (project_id, day, ai_calls, est_in_tokens, est_out_tokens, auto_creates)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)
             ON CONFLICT(project_id, day) DO UPDATE SET
               ai_calls = ai_calls + excluded.ai_calls,
               est_in_tokens = est_in_tokens + excluded.est_in_tokens,
               est_out_tokens = est_out_tokens + excluded.est_out_tokens,
               auto_creates = auto_creates + excluded.auto_creates",
            params![
                delta.project_id,
                delta.day,
                delta.ai_calls.max(0),
                delta.est_in_tokens.max(0),
                delta.est_out_tokens.max(0),
                delta.auto_creates.max(0)
            ],
        )?;
        self.get_scan_ledger(&delta.project_id, &delta.day)
    }

    /// Per-project background-sync prefs (JSON), stored in `settings`.
    pub fn get_scan_prefs(&self, project_id: &str) -> Result<Option<String>> {
        self.get_setting(&format!("bibleScan.prefs.{project_id}"))
    }

    pub fn set_scan_prefs(&self, project_id: &str, prefs_json: &str) -> Result<()> {
        let _: serde_json::Value = serde_json::from_str(prefs_json)
            .map_err(|e| DbError::Invalid(format!("prefs json: {e}")))?;
        self.set_setting(&format!("bibleScan.prefs.{project_id}"), prefs_json)
    }
}

fn map_scan_chunk(row: &rusqlite::Row<'_>) -> rusqlite::Result<BibleScanChunk> {
    Ok(BibleScanChunk {
        project_id: row.get(0)?,
        document_id: row.get(1)?,
        chunk_hash: row.get(2)?,
        ordinal: row.get(3)?,
        words: row.get(4)?,
        local_at: row.get(5)?,
        ai_at: row.get(6)?,
        ai_model: row.get(7)?,
        status: row.get(8)?,
        reason: row.get(9)?,
        fail_count: row.get(10)?,
        next_retry_at: row.get(11)?,
        sketch: row.get(12)?,
    })
}

fn now() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
}

fn count_words(text: &str) -> i64 {
    let stripped: String = text
        .chars()
        .scan(false, |in_tag, c| {
            if c == '<' {
                *in_tag = true;
                return Some(' ');
            }
            if c == '>' {
                *in_tag = false;
                return Some(' ');
            }
            if *in_tag {
                Some(' ')
            } else {
                Some(c)
            }
        })
        .collect();
    stripped
        .split_whitespace()
        .filter(|w| !w.is_empty())
        .count() as i64
}

fn count_project_words(docs: &[Document], updated_id: &str, updated_body: &str) -> i64 {
    docs.iter()
        .filter(|d| d.kind == "document")
        .map(|d| {
            if d.id == updated_id {
                count_words(updated_body)
            } else {
                count_words(&d.body)
            }
        })
        .sum()
}

fn map_project(row: &rusqlite::Row<'_>) -> rusqlite::Result<Project> {
    Ok(Project {
        id: row.get(0)?,
        name: row.get(1)?,
        created_at: row.get(2)?,
        updated_at: row.get(3)?,
        word_count: row.get(4)?,
        thumbnail_path: row.get(5)?,
        deleted_at: row.get(6)?,
    })
}

fn map_document(row: &rusqlite::Row<'_>) -> rusqlite::Result<Document> {
    let exclude_i: i64 = row.get(10).unwrap_or(0);
    Ok(Document {
        id: row.get(0)?,
        project_id: row.get(1)?,
        parent_id: row.get(2)?,
        title: row.get(3)?,
        kind: row.get(4)?,
        body: row.get(5)?,
        sort_order: row.get(6)?,
        created_at: row.get(7)?,
        updated_at: row.get(8)?,
        deleted_at: row.get(9)?,
        exclude_from_ai: exclude_i != 0,
    })
}

fn map_story_bible(row: &rusqlite::Row<'_>) -> rusqlite::Result<StoryBibleRecord> {
    let enabled_i: i64 = row.get(1)?;
    Ok(StoryBibleRecord {
        project_id: row.get(0)?,
        enabled: enabled_i != 0,
        data_json: row.get(2)?,
        updated_at: row.get(3)?,
    })
}

fn default_bible_json() -> String {
    r#"{"overview":{"braindump":"","genre":"","subgenre":"","styleSample":""},"characters":[],"world":{"locations":[],"magicRules":"","timeline":""},"plot":{"synopsis":"","beats":[],"scenes":[]},"keyDetails":""}"#.to_string()
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn migrates_and_crud_projects_documents() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("dreamcatcher.db");
        let db = Database::open(&path).unwrap();

        let project = db.create_project("My Novel").unwrap();
        assert_eq!(project.name, "My Novel");
        assert_eq!(db.list_projects().unwrap().len(), 1);

        let docs = db.list_documents(&project.id).unwrap();
        assert_eq!(docs.len(), 1);
        assert_eq!(docs[0].title, "Untitled");

        let folder = db
            .create_document(&project.id, "Chapters", "folder", None)
            .unwrap();
        let chapter = db
            .create_document(&project.id, "Chapter 1", "document", Some(&folder.id))
            .unwrap();

        let renamed = db.rename_document(&chapter.id, "Chapter One").unwrap();
        assert_eq!(renamed.title, "Chapter One");

        let updated = db
            .update_document_body(&chapter.id, "Once upon a time there were three bears.")
            .unwrap();
        assert!(updated.body.contains("three bears"));
        let project = db.get_project(&project.id).unwrap();
        assert_eq!(project.word_count, 8);

        let ids: Vec<String> = db
            .list_documents(&project.id)
            .unwrap()
            .into_iter()
            .map(|d| d.id)
            .collect();
        let reordered = db.reorder_documents(&project.id, &ids).unwrap();
        assert_eq!(reordered.len(), 3);

        db.move_document(&chapter.id, None, 99).unwrap();
        let moved = db.get_document(&chapter.id).unwrap();
        assert!(moved.parent_id.is_none());
        assert_eq!(moved.sort_order, 99);

        db.delete_document(&folder.id).unwrap();
        // chapter had parent folder; CASCADE may delete children depending on FK.
        // We used ON DELETE CASCADE on parent_id, so chapter may be gone.
        // Create fresh doc and delete project.
        let p2 = db.create_project("Temp").unwrap();
        db.delete_project(&p2.id).unwrap();
        assert!(db.list_projects().unwrap().iter().all(|p| p.id != p2.id));
        assert!(db.get_project(&p2.id).unwrap().deleted_at.is_some());
        db.restore_project(&p2.id).unwrap();
        assert!(db.get_project(&p2.id).unwrap().deleted_at.is_none());
        // A live project can't be hard-deleted; it must go through the bin first.
        assert!(db.purge_project(&p2.id).is_err());
        assert!(db.get_project(&p2.id).is_ok());
        db.delete_project(&p2.id).unwrap();
        db.purge_project(&p2.id).unwrap();
        assert!(db.get_project(&p2.id).is_err());
    }

    #[test]
    fn opens_xdg_style_path_and_persists() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("DreamCatcher").join("dreamcatcher.db");
        {
            let db = Database::open(&path).unwrap();
            db.create_project("Persist Me").unwrap();
        }
        let db = Database::open(&path).unwrap();
        let projects = db.list_projects().unwrap();
        assert_eq!(projects.len(), 1);
        assert_eq!(projects[0].name, "Persist Me");
    }

    #[test]
    fn sqlcipher_migration_keeps_a_readable_plaintext_backup() {
        let dir = tempdir().unwrap();
        let plain = dir.path().join("dreamcatcher.db");
        let key = "0123456789abcdef0123456789abcdef";
        {
            let db = Database::open(&plain).unwrap();
            db.create_project("Kept Safe").unwrap();
        }
        assert!(sqlite_file_is_plaintext(&plain));
        let backup = dir.path().join("dreamcatcher.db.pre-sqlcipher");
        std::fs::copy(&plain, &backup).unwrap();
        let encrypted = dir.path().join("dreamcatcher.db.encrypted");
        export_plaintext_to_encrypted(&plain, &encrypted, key).unwrap();
        assert!(!sqlite_file_is_plaintext(&encrypted));
        assert!(sqlite_file_is_plaintext(&backup));

        let opened = Database::open_with_key(&encrypted, Some(key)).unwrap();
        assert_eq!(opened.list_projects().unwrap()[0].name, "Kept Safe");
        assert!(Database::open_with_key(&encrypted, Some("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")).is_err());

        // Reversal: the pre-migration backup still opens as plaintext.
        let restored = Database::open(&backup).unwrap();
        assert_eq!(restored.list_projects().unwrap()[0].name, "Kept Safe");
        std::fs::copy(&backup, &plain).unwrap();
        let back = Database::open(&plain).unwrap();
        assert_eq!(back.list_projects().unwrap()[0].name, "Kept Safe");
    }

    #[test]
    fn story_bible_round_trip() {
        let db = Database::open_in_memory().unwrap();
        let project = db.create_project("Bible Novel").unwrap();
        let bible = db.get_story_bible(&project.id).unwrap();
        assert!(bible.enabled);
        assert!(bible.data_json.contains("overview"));

        let updated = db
            .save_story_bible(
                &project.id,
                false,
                r#"{"overview":{"braindump":"A heist on Mars","genre":"Sci-Fi","subgenre":"","styleSample":"wry"},"characters":[{"id":"c1","name":"Barbara Helm","role":"Protagonist","personality":"sharp","appearance":"","voiceSample":"","relationships":"","alwaysInclude":true}],"world":{"locations":[{"id":"l1","name":"Mars colony","notes":""}],"magicRules":"","timeline":""},"plot":{"synopsis":"","beats":[],"scenes":[]},"keyDetails":"Tone: sarcastic"}"#,
            )
            .unwrap();
        assert!(!updated.enabled);
        let again = db.get_story_bible(&project.id).unwrap();
        assert!(!again.enabled);
        assert!(again.data_json.contains("Barbara Helm"));
    }

    fn chunk(project: &str, doc: &str, hash: &str, ordinal: i64) -> BibleScanChunk {
        BibleScanChunk {
            project_id: project.into(),
            document_id: doc.into(),
            chunk_hash: hash.into(),
            ordinal,
            words: 1200,
            local_at: Some("2026-09-25T10:00:00.000Z".into()),
            ai_at: None,
            ai_model: None,
            status: "local".into(),
            reason: Some("offline".into()),
            fail_count: 0,
            next_retry_at: None,
            sketch: None,
        }
    }

    #[test]
    fn v5_migration_is_recorded_once_and_reopen_is_idempotent() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("dc.db");
        {
            let db = Database::open(&path).unwrap();
            assert_eq!(db.migration_applied(5).unwrap(), Some(5));
        }
        let db = Database::open(&path).unwrap();
        let n: i64 = db
            .conn
            .query_row(
                "SELECT COUNT(*) FROM schema_migrations WHERE version = 5",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(n, 1);
        db.migrate().unwrap();
        assert!(db.load_scan_chunks("nope").unwrap().is_empty());
    }

    #[test]
    fn scan_chunks_upsert_load_prune_and_clear_ai() {
        let db = Database::open_in_memory().unwrap();
        let p = db.create_project("Scan").unwrap();
        let d1 = db.create_document(&p.id, "Ch 1", "document", None).unwrap();
        let d2 = db.create_document(&p.id, "Ch 2", "document", None).unwrap();
        db.upsert_scan_chunks(&[
            chunk(&p.id, &d1.id, "v1:a", 0),
            chunk(&p.id, &d1.id, "v1:b", 1),
            chunk(&p.id, &d2.id, "v1:c", 0),
        ])
        .unwrap();
        assert_eq!(db.load_scan_chunks(&p.id).unwrap().len(), 3);

        // Update by (document, hash).
        let mut ai = chunk(&p.id, &d1.id, "v1:a", 0);
        ai.status = "ai".into();
        ai.ai_at = Some("2026-09-25T11:00:00.000Z".into());
        ai.ai_model = Some("grok-3-mini (background)".into());
        ai.sketch = Some("1:2,5:1".into());
        ai.reason = None;
        db.upsert_scan_chunks(&[ai.clone()]).unwrap();
        let rows = db.load_scan_chunks(&p.id).unwrap();
        assert_eq!(rows.len(), 3);
        assert_eq!(rows.iter().find(|r| r.chunk_hash == "v1:a").unwrap(), &ai);

        // Invalid status is refused, nothing written.
        let mut bad = chunk(&p.id, &d1.id, "v1:z", 5);
        bad.status = "weird".into();
        assert!(db.upsert_scan_chunks(&[bad]).is_err());
        assert_eq!(db.load_scan_chunks(&p.id).unwrap().len(), 3);

        // Prune touches only the given document.
        let removed = db.prune_scan_chunks(&d1.id, &["v1:a".to_string()]).unwrap();
        assert_eq!(removed, 1);
        let hashes: Vec<String> = db
            .load_scan_chunks(&p.id)
            .unwrap()
            .into_iter()
            .map(|r| r.chunk_hash)
            .collect();
        assert_eq!(hashes.len(), 2);
        assert!(hashes.contains(&"v1:a".to_string()));
        assert!(hashes.contains(&"v1:c".to_string()));

        // Re-check all: AI state cleared, sketch kept.
        assert_eq!(db.clear_scan_ai(&p.id).unwrap(), 2);
        let a = db
            .load_scan_chunks(&p.id)
            .unwrap()
            .into_iter()
            .find(|r| r.chunk_hash == "v1:a")
            .unwrap();
        assert_eq!(a.status, "pending");
        assert_eq!(a.reason.as_deref(), Some("recheck"));
        assert!(a.ai_at.is_none() && a.ai_model.is_none());
        assert_eq!(a.sketch.as_deref(), Some("1:2,5:1"));
    }

    #[test]
    fn live_rows_are_never_hard_deleted() {
        let db = Database::open_in_memory().unwrap();
        let p = db.create_project("Keep").unwrap();
        let d = db.create_document(&p.id, "Ch 1", "document", None).unwrap();
        assert!(db.purge_document(&d.id).is_err());
        assert!(db.purge_project(&p.id).is_err());
        assert!(db.get_document(&d.id).is_ok());
        assert!(db.get_project(&p.id).is_ok());
        db.delete_document(&d.id).unwrap();
        db.restore_document(&d.id).unwrap();
        assert!(db.get_document(&d.id).unwrap().deleted_at.is_none());
    }

    #[test]
    fn scan_rows_cascade_on_document_and_project_purge() {
        let db = Database::open_in_memory().unwrap();
        let p = db.create_project("Cascade").unwrap();
        let d1 = db.create_document(&p.id, "Ch 1", "document", None).unwrap();
        let d2 = db.create_document(&p.id, "Ch 2", "document", None).unwrap();
        db.upsert_scan_chunks(&[
            chunk(&p.id, &d1.id, "v1:a", 0),
            chunk(&p.id, &d2.id, "v1:b", 0),
        ])
        .unwrap();
        db.add_scan_ledger(&BibleScanLedger {
            project_id: p.id.clone(),
            day: "2026-09-25".into(),
            ai_calls: 1,
            ..Default::default()
        })
        .unwrap();
        // Soft delete keeps rows (a restore resumes).
        db.delete_document(&d1.id).unwrap();
        assert_eq!(db.load_scan_chunks(&p.id).unwrap().len(), 2);
        db.purge_document(&d1.id).unwrap();
        assert_eq!(db.load_scan_chunks(&p.id).unwrap().len(), 1);
        db.delete_project(&p.id).unwrap();
        db.purge_project(&p.id).unwrap();
        assert!(db.load_scan_chunks(&p.id).unwrap().is_empty());
        let n: i64 = db
            .conn
            .query_row("SELECT COUNT(*) FROM bible_scan_ledger", [], |r| r.get(0))
            .unwrap();
        assert_eq!(n, 0);
    }

    #[test]
    fn scan_ledger_accumulates_per_project_and_day() {
        let db = Database::open_in_memory().unwrap();
        let p = db.create_project("Ledger").unwrap();
        let zero = db.get_scan_ledger(&p.id, "2026-09-25").unwrap();
        assert_eq!(zero.ai_calls, 0);
        assert_eq!(zero.day, "2026-09-25");
        let add = |calls, inn, out, creates| BibleScanLedger {
            project_id: p.id.clone(),
            day: "2026-09-25".into(),
            ai_calls: calls,
            est_in_tokens: inn,
            est_out_tokens: out,
            auto_creates: creates,
        };
        db.add_scan_ledger(&add(1, 1000, 50, 2)).unwrap();
        let total = db.add_scan_ledger(&add(2, 500, 25, 1)).unwrap();
        assert_eq!(total.ai_calls, 3);
        assert_eq!(total.est_in_tokens, 1500);
        assert_eq!(total.est_out_tokens, 75);
        assert_eq!(total.auto_creates, 3);
        // Negative deltas never lower the count.
        let same = db.add_scan_ledger(&add(-5, -5, -5, -5)).unwrap();
        assert_eq!(same.ai_calls, 3);
        // Another day starts at zero.
        assert_eq!(db.get_scan_ledger(&p.id, "2026-09-26").unwrap().ai_calls, 0);
        assert!(db
            .add_scan_ledger(&BibleScanLedger {
                project_id: p.id.clone(),
                day: " ".into(),
                ..Default::default()
            })
            .is_err());
    }

    #[test]
    fn scan_prefs_round_trip() {
        let db = Database::open_in_memory().unwrap();
        let p = db.create_project("Prefs").unwrap();
        assert!(db.get_scan_prefs(&p.id).unwrap().is_none());
        db.set_scan_prefs(&p.id, r#"{"paused":true}"#).unwrap();
        assert_eq!(
            db.get_scan_prefs(&p.id).unwrap().as_deref(),
            Some(r#"{"paused":true}"#)
        );
        assert!(db.set_scan_prefs(&p.id, "not json").is_err());
    }
}
