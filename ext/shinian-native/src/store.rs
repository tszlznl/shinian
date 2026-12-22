use chrono::{DateTime, Utc};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use uuid::Uuid;

pub const MAX_ATTACHMENT_BYTES: usize = 20 * 1024 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Book {
    pub id: String,
    pub name: String,
    pub is_system: bool,
    pub sort_order: i64,
    pub note_count: i64,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BookCounts {
    pub folder_count: i64,
    pub note_count: i64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BookDeleteMode {
    MoveToGlobal,
    Cascade,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Folder {
    pub id: String,
    pub book_id: String,
    pub parent_id: Option<String>,
    pub name: String,
    pub sort_order: i64,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderPreviewItem {
    pub kind: String, // "folder" | "note"
    pub id: String,
    pub title: String,
    pub excerpt: String,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderCard {
    pub id: String,
    pub book_id: String,
    pub parent_id: Option<String>,
    pub name: String,
    pub item_count: i64,
    pub previews: Vec<FolderPreviewItem>,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Attachment {
    pub id: String,
    pub note_id: String,
    pub rel_path: String,
    pub abs_path: String,
    pub orig_name: String,
    pub mime: String,
    pub sha256: String,
    pub width: i64,
    pub height: i64,
    pub size_bytes: i64,
    pub sort_order: i64,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteSummary {
    pub id: String,
    pub book_id: String,
    pub book_name: String,
    pub folder_id: Option<String>,
    pub title: String,
    pub excerpt: String,
    pub source_url: Option<String>,
    pub source_title: Option<String>,
    pub is_starred: bool,
    pub attachment_count: i64,
    pub cover_path: Option<String>,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteDetail {
    pub id: String,
    pub book_id: String,
    pub folder_id: Option<String>,
    pub title: String,
    pub body_json: String,
    pub body_md: String,
    pub plain_text: String,
    pub source_url: Option<String>,
    pub source_title: Option<String>,
    pub is_starred: bool,
    pub attachments: Vec<Attachment>,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateNoteInput {
    pub book_id: String,
    pub folder_id: Option<String>,
    pub title: String,
    pub body_json: String,
    pub body_md: String,
    pub plain_text: String,
    pub source_url: Option<String>,
    pub source_title: Option<String>,
}

fn deserialize_double_option<'de, T, D>(deserializer: D) -> Result<Option<Option<T>>, D::Error>
where
    T: Deserialize<'de>,
    D: serde::Deserializer<'de>,
{
    Deserialize::deserialize(deserializer).map(Some)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateNoteInput {
    pub id: String,
    pub title: Option<String>,
    pub body_json: Option<String>,
    pub body_md: Option<String>,
    pub plain_text: Option<String>,
    #[serde(default, deserialize_with = "deserialize_double_option")]
    pub source_url: Option<Option<String>>,
    #[serde(default, deserialize_with = "deserialize_double_option")]
    pub source_title: Option<Option<String>>,
    pub is_starred: Option<bool>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ImportRootMode {
    Auto,
    Library,
    SingleBook,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ImportConflictMode {
    Skip,
    DuplicateCopy,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportResult {
    pub notes_exported: usize,
    pub attachments_exported: usize,
    pub target_dir: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportResult {
    pub imported: usize,
    pub skipped: usize,
    pub attachments_imported: usize,
}

#[derive(Debug, Serialize, Deserialize)]
struct ExportManifest {
    version: u32,
    mode: String,
    exported_at: i64,
}

pub struct StoreEngine {
    pub(crate) data_dir: PathBuf,
    pub(crate) conn: Connection,
}

fn now_ms() -> i64 {
    Utc::now().timestamp_millis()
}

fn make_excerpt(plain: &str, max_chars: usize) -> String {
    let trimmed = plain.trim().replace('\n', " ");
    let mut out = String::new();
    for (idx, ch) in trimmed.chars().enumerate() {
        if idx >= max_chars {
            out.push('…');
            break;
        }
        out.push(ch);
    }
    out
}

fn ext_for_mime(mime: &str, orig_name: &str) -> String {
    match mime.to_ascii_lowercase().as_str() {
        "image/png" => "png".to_string(),
        "image/jpeg" | "image/jpg" => "jpg".to_string(),
        "image/webp" => "webp".to_string(),
        "image/gif" => "gif".to_string(),
        "image/svg+xml" => "svg".to_string(),
        _ => Path::new(orig_name)
            .extension()
            .and_then(|s| s.to_str())
            .filter(|s| s.len() <= 8 && s.chars().all(|c| c.is_ascii_alphanumeric()))
            .map(|s| s.to_ascii_lowercase())
            .unwrap_or_else(|| "bin".to_string()),
    }
}

fn sanitize_filename(name: &str) -> String {
    let mut s: String = name
        .trim()
        .chars()
        .map(|c| match c {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' | '\n' | '\r' => '_',
            _ => c,
        })
        .collect();
    if s.is_empty() {
        s = "untitled".to_string();
    }
    if s.chars().count() > 48 {
        s = s.chars().take(48).collect();
    }
    s
}

impl StoreEngine {
    pub fn open(data_dir: &Path) -> Result<Self, String> {
        fs::create_dir_all(data_dir)
            .map_err(|e| format!("failed to create data_dir {}: {e}", data_dir.display()))?;
        fs::create_dir_all(data_dir.join("attachments"))
            .map_err(|e| format!("failed to create attachments dir: {e}"))?;

        let db_path = data_dir.join("shinian.db");
        let conn = Connection::open(&db_path)
            .map_err(|e| format!("failed to open sqlite {}: {e}", db_path.display()))?;
        conn.busy_timeout(std::time::Duration::from_millis(5000))
            .map_err(|e| format!("failed to set busy_timeout: {e}"))?;

        conn.execute_batch(
            r#"
            PRAGMA journal_mode = WAL;
            PRAGMA foreign_keys = ON;
            PRAGMA synchronous = NORMAL;

            CREATE TABLE IF NOT EXISTS books (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                is_system INTEGER NOT NULL DEFAULT 0,
                sort_order INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS folders (
                id TEXT PRIMARY KEY,
                book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
                parent_id TEXT REFERENCES folders(id) ON DELETE CASCADE,
                name TEXT NOT NULL,
                sort_order INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_folders_book_parent ON folders(book_id, parent_id);

            CREATE TABLE IF NOT EXISTS notes (
                id TEXT PRIMARY KEY,
                book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
                folder_id TEXT REFERENCES folders(id) ON DELETE CASCADE,
                title TEXT NOT NULL DEFAULT '',
                body_json TEXT NOT NULL DEFAULT '{}',
                body_md TEXT NOT NULL DEFAULT '',
                plain_text TEXT NOT NULL DEFAULT '',
                source_url TEXT,
                source_title TEXT,
                is_starred INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_notes_book_folder ON notes(book_id, folder_id);
            CREATE INDEX IF NOT EXISTS idx_notes_updated ON notes(updated_at DESC);

            CREATE TABLE IF NOT EXISTS attachments (
                id TEXT PRIMARY KEY,
                note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
                rel_path TEXT NOT NULL,
                orig_name TEXT NOT NULL,
                mime TEXT NOT NULL,
                sha256 TEXT NOT NULL,
                width INTEGER NOT NULL DEFAULT 0,
                height INTEGER NOT NULL DEFAULT 0,
                size_bytes INTEGER NOT NULL DEFAULT 0,
                sort_order INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_attachments_note ON attachments(note_id, sort_order);
            CREATE INDEX IF NOT EXISTS idx_attachments_relpath ON attachments(rel_path);

            CREATE VIRTUAL TABLE IF NOT EXISTS notes_fts USING fts5(
                note_id UNINDEXED,
                title,
                plain_text,
                source_title,
                source_url,
                tokenize = 'trigram'
            );

            CREATE TRIGGER IF NOT EXISTS notes_ai AFTER INSERT ON notes BEGIN
                INSERT INTO notes_fts(note_id, title, plain_text, source_title, source_url)
                VALUES (new.id, new.title, new.plain_text, COALESCE(new.source_title, ''), COALESCE(new.source_url, ''));
            END;

            CREATE TRIGGER IF NOT EXISTS notes_ad AFTER DELETE ON notes BEGIN
                DELETE FROM notes_fts WHERE note_id = old.id;
            END;

            CREATE TRIGGER IF NOT EXISTS notes_au AFTER UPDATE ON notes BEGIN
                DELETE FROM notes_fts WHERE note_id = old.id;
                INSERT INTO notes_fts(note_id, title, plain_text, source_title, source_url)
                VALUES (new.id, new.title, new.plain_text, COALESCE(new.source_title, ''), COALESCE(new.source_url, ''));
            END;
            "#,
        )
        .map_err(|e| format!("failed to init schema: {e}"))?;

        let ts = now_ms();
        conn.execute(
            "INSERT OR IGNORE INTO books (id, name, is_system, sort_order, created_at, updated_at)
             VALUES ('global', '全局灵感', 1, 0, ?1, ?1)",
            params![ts],
        )
        .map_err(|e| format!("failed to seed global book: {e}"))?;

        Ok(Self {
            data_dir: data_dir.to_path_buf(),
            conn,
        })
    }

    pub fn data_dir(&self) -> &Path {
        &self.data_dir
    }

    pub fn checkpoint_wal(&self) -> Result<(), String> {
        self.conn
            .execute_batch("PRAGMA wal_checkpoint(TRUNCATE);")
            .map_err(|e| format!("wal checkpoint failed: {e}"))
    }

    // ---------- Books ----------

    pub fn list_books(&self) -> Result<Vec<Book>, String> {
        let mut stmt = self
            .conn
            .prepare(
                "SELECT b.id, b.name, b.is_system, b.sort_order, b.created_at, b.updated_at,
                        (SELECT COUNT(*) FROM notes n WHERE n.book_id = b.id) AS note_count
                 FROM books b
                 ORDER BY b.is_system DESC, b.sort_order ASC, b.created_at ASC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| {
                Ok(Book {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    is_system: r.get::<_, i64>(2)? != 0,
                    sort_order: r.get(3)?,
                    created_at: r.get(4)?,
                    updated_at: r.get(5)?,
                    note_count: r.get(6)?,
                })
            })
            .map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        for row in rows {
            out.push(row.map_err(|e| e.to_string())?);
        }
        Ok(out)
    }

    pub fn create_book(&self, name: &str) -> Result<Book, String> {
        let trimmed = name.trim();
        if trimmed.is_empty() {
            return Err("书目名称不能为空".to_string());
        }
        let max_order: i64 = self
            .conn
            .query_row("SELECT COALESCE(MAX(sort_order), 0) FROM books", [], |r| r.get(0))
            .map_err(|e| e.to_string())?;
        let id = Uuid::new_v4().to_string();
        let ts = now_ms();
        self.conn
            .execute(
                "INSERT INTO books (id, name, is_system, sort_order, created_at, updated_at)
                 VALUES (?1, ?2, 0, ?3, ?4, ?4)",
                params![id, trimmed, max_order + 1, ts],
            )
            .map_err(|e| e.to_string())?;
        Ok(Book {
            id,
            name: trimmed.to_string(),
            is_system: false,
            sort_order: max_order + 1,
            note_count: 0,
            created_at: ts,
            updated_at: ts,
        })
    }

    pub fn rename_book(&self, book_id: &str, name: &str) -> Result<(), String> {
        let trimmed = name.trim();
        if trimmed.is_empty() {
            return Err("书目名称不能为空".to_string());
        }
        if book_id == "global" {
            return Err("系统内置「全局灵感」不可重命名".to_string());
        }
        let updated = self
            .conn
            .execute(
                "UPDATE books SET name = ?1, updated_at = ?2 WHERE id = ?3",
                params![trimmed, now_ms(), book_id],
            )
            .map_err(|e| e.to_string())?;
        if updated == 0 {
            return Err(format!("book not found: {book_id}"));
        }
        Ok(())
    }

    pub fn reorder_books(&self, ordered_user_book_ids: &[String]) -> Result<(), String> {
        for (idx, id) in ordered_user_book_ids.iter().enumerate() {
            if id == "global" {
                continue;
            }
            self.conn
                .execute(
                    "UPDATE books SET sort_order = ?1 WHERE id = ?2 AND is_system = 0",
                    params![(idx as i64) + 1, id],
                )
                .map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    pub fn get_book_counts(&self, book_id: &str) -> Result<BookCounts, String> {
        let folder_count: i64 = self
            .conn
            .query_row(
                "SELECT COUNT(*) FROM folders WHERE book_id = ?1",
                params![book_id],
                |r| r.get(0),
            )
            .map_err(|e| e.to_string())?;
        let note_count: i64 = self
            .conn
            .query_row(
                "SELECT COUNT(*) FROM notes WHERE book_id = ?1",
                params![book_id],
                |r| r.get(0),
            )
            .map_err(|e| e.to_string())?;
        Ok(BookCounts {
            folder_count,
            note_count,
        })
    }

    pub fn delete_book(&self, book_id: &str, mode: BookDeleteMode) -> Result<(), String> {
        if book_id == "global" {
            return Err("系统内置「全局灵感」不可删除".to_string());
        }
        match mode {
            BookDeleteMode::MoveToGlobal => {
                self.conn
                    .execute(
                        "UPDATE notes SET book_id = 'global', folder_id = NULL, updated_at = ?1 WHERE book_id = ?2",
                        params![now_ms(), book_id],
                    )
                    .map_err(|e| e.to_string())?;
                self.conn
                    .execute("DELETE FROM books WHERE id = ?1", params![book_id])
                    .map_err(|e| e.to_string())?;
            }
            BookDeleteMode::Cascade => {
                let rel_paths = self.collect_rel_paths_for_book(book_id)?;
                self.conn
                    .execute("DELETE FROM books WHERE id = ?1", params![book_id])
                    .map_err(|e| e.to_string())?;
                self.cleanup_orphan_files(&rel_paths)?;
            }
        }
        Ok(())
    }

    // ---------- Folders ----------

    pub fn create_folder(
        &self,
        book_id: &str,
        parent_id: Option<&str>,
        name: &str,
    ) -> Result<Folder, String> {
        let trimmed = name.trim();
        if trimmed.is_empty() {
            return Err("文件夹名称不能为空".to_string());
        }
        if let Some(pid) = parent_id {
            let parent_book: Option<String> = self
                .conn
                .query_row(
                    "SELECT book_id FROM folders WHERE id = ?1",
                    params![pid],
                    |r| r.get(0),
                )
                .optional()
                .map_err(|e| e.to_string())?;
            match parent_book {
                None => return Err(format!("parent folder not found: {pid}")),
                Some(pb) if pb != book_id => {
                    return Err("父文件夹与目标书目不匹配".to_string());
                }
                _ => {}
            }
        }
        let id = Uuid::new_v4().to_string();
        let ts = now_ms();
        self.conn
            .execute(
                "INSERT INTO folders (id, book_id, parent_id, name, sort_order, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, 0, ?5, ?5)",
                params![id, book_id, parent_id, trimmed, ts],
            )
            .map_err(|e| e.to_string())?;
        Ok(Folder {
            id,
            book_id: book_id.to_string(),
            parent_id: parent_id.map(|s| s.to_string()),
            name: trimmed.to_string(),
            sort_order: 0,
            created_at: ts,
            updated_at: ts,
        })
    }

    pub fn rename_folder(&self, folder_id: &str, name: &str) -> Result<(), String> {
        let trimmed = name.trim();
        if trimmed.is_empty() {
            return Err("文件夹名称不能为空".to_string());
        }
        let updated = self
            .conn
            .execute(
                "UPDATE folders SET name = ?1, updated_at = ?2 WHERE id = ?3",
                params![trimmed, now_ms(), folder_id],
            )
            .map_err(|e| e.to_string())?;
        if updated == 0 {
            return Err(format!("folder not found: {folder_id}"));
        }
        Ok(())
    }

    pub fn move_folder(
        &self,
        folder_id: &str,
        target_book_id: &str,
        target_parent_id: Option<&str>,
    ) -> Result<(), String> {
        if let Some(pid) = target_parent_id {
            if pid == folder_id {
                return Err("不能将文件夹移动到自身下".to_string());
            }
            // Walk up ancestors of target_parent_id to prevent cycle
            let mut cur = Some(pid.to_string());
            let mut guard = 0;
            while let Some(cid) = cur {
                if cid == folder_id {
                    return Err("不能将文件夹移动到其子文件夹下".to_string());
                }
                guard += 1;
                if guard > 128 {
                    return Err("文件夹层级异常".to_string());
                }
                cur = self
                    .conn
                    .query_row(
                        "SELECT parent_id FROM folders WHERE id = ?1",
                        params![cid],
                        |r| r.get::<_, Option<String>>(0),
                    )
                    .optional()
                    .map_err(|e| e.to_string())?
                    .flatten();
            }
        }
        let ts = now_ms();
        // Collect all descendant folder IDs to update book_id consistently
        let subtree = self.collect_subtree_folder_ids(folder_id)?;
        self.conn
            .execute(
                "UPDATE folders SET book_id = ?1, parent_id = ?2, updated_at = ?3 WHERE id = ?4",
                params![target_book_id, target_parent_id, ts, folder_id],
            )
            .map_err(|e| e.to_string())?;
        for fid in &subtree {
            self.conn
                .execute(
                    "UPDATE folders SET book_id = ?1 WHERE id = ?2",
                    params![target_book_id, fid],
                )
                .map_err(|e| e.to_string())?;
            self.conn
                .execute(
                    "UPDATE notes SET book_id = ?1, updated_at = ?2 WHERE folder_id = ?3",
                    params![target_book_id, ts, fid],
                )
                .map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    pub fn delete_folder(&self, folder_id: &str) -> Result<(), String> {
        let subtree = self.collect_subtree_folder_ids(folder_id)?;
        let mut rel_paths = Vec::new();
        for fid in &subtree {
            let mut stmt = self
                .conn
                .prepare(
                    "SELECT a.rel_path FROM attachments a
                     JOIN notes n ON n.id = a.note_id
                     WHERE n.folder_id = ?1",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![fid], |r| r.get::<_, String>(0))
                .map_err(|e| e.to_string())?;
            for r in rows {
                rel_paths.push(r.map_err(|e| e.to_string())?);
            }
        }
        self.conn
            .execute("DELETE FROM folders WHERE id = ?1", params![folder_id])
            .map_err(|e| e.to_string())?;
        self.cleanup_orphan_files(&rel_paths)?;
        Ok(())
    }

    pub fn get_folder_counts(&self, folder_id: &str) -> Result<BookCounts, String> {
        let subtree = self.collect_subtree_folder_ids(folder_id)?;
        let mut note_count = 0i64;
        for fid in &subtree {
            let cnt: i64 = self
                .conn
                .query_row(
                    "SELECT COUNT(*) FROM notes WHERE folder_id = ?1",
                    params![fid],
                    |r| r.get(0),
                )
                .map_err(|e| e.to_string())?;
            note_count += cnt;
        }
        Ok(BookCounts {
            folder_count: (subtree.len() as i64).saturating_sub(1),
            note_count,
        })
    }

    pub fn list_all_folders(&self, book_id: &str) -> Result<Vec<Folder>, String> {
        let mut stmt = self
            .conn
            .prepare(
                "SELECT id, book_id, parent_id, name, sort_order, created_at, updated_at
                 FROM folders WHERE book_id = ?1
                 ORDER BY updated_at DESC, name ASC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![book_id], |r| {
                Ok(Folder {
                    id: r.get(0)?,
                    book_id: r.get(1)?,
                    parent_id: r.get(2)?,
                    name: r.get(3)?,
                    sort_order: r.get(4)?,
                    created_at: r.get(5)?,
                    updated_at: r.get(6)?,
                })
            })
            .map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r.map_err(|e| e.to_string())?);
        }
        Ok(out)
    }

    pub fn get_folder_breadcrumbs(&self, folder_id: &str) -> Result<Vec<Folder>, String> {
        let mut chain = Vec::new();
        let mut cur = Some(folder_id.to_string());
        let mut guard = 0;
        while let Some(fid) = cur {
            guard += 1;
            if guard > 128 {
                break;
            }
            let folder: Option<Folder> = self
                .conn
                .query_row(
                    "SELECT id, book_id, parent_id, name, sort_order, created_at, updated_at
                     FROM folders WHERE id = ?1",
                    params![fid],
                    |r| {
                        Ok(Folder {
                            id: r.get(0)?,
                            book_id: r.get(1)?,
                            parent_id: r.get(2)?,
                            name: r.get(3)?,
                            sort_order: r.get(4)?,
                            created_at: r.get(5)?,
                            updated_at: r.get(6)?,
                        })
                    },
                )
                .optional()
                .map_err(|e| e.to_string())?;
            if let Some(f) = folder {
                cur = f.parent_id.clone();
                chain.push(f);
            } else {
                break;
            }
        }
        chain.reverse();
        Ok(chain)
    }

    pub fn list_folder_cards(
        &self,
        book_id: &str,
        parent_id: Option<&str>,
    ) -> Result<Vec<FolderCard>, String> {
        let sql = if parent_id.is_some() {
            "SELECT id, book_id, parent_id, name, created_at, updated_at
             FROM folders WHERE book_id = ?1 AND parent_id = ?2
             ORDER BY updated_at DESC, name ASC"
        } else {
            "SELECT id, book_id, parent_id, name, created_at, updated_at
             FROM folders WHERE book_id = ?1 AND parent_id IS NULL
             ORDER BY updated_at DESC, name ASC"
        };
        let mut stmt = self.conn.prepare(sql).map_err(|e| e.to_string())?;
        let raw_folders: Vec<(String, String, Option<String>, String, i64, i64)> =
            if let Some(pid) = parent_id {
                stmt.query_map(params![book_id, pid], |r| {
                    Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?))
                })
                .map_err(|e| e.to_string())?
                .collect::<Result<Vec<_>, _>>()
                .map_err(|e| e.to_string())?
            } else {
                stmt.query_map(params![book_id], |r| {
                    Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?))
                })
                .map_err(|e| e.to_string())?
                .collect::<Result<Vec<_>, _>>()
                .map_err(|e| e.to_string())?
            };

        let mut cards = Vec::with_capacity(raw_folders.len());
        for (fid, b_id, p_id, name, created_at, updated_at) in raw_folders {
            let sub_folder_cnt: i64 = self
                .conn
                .query_row(
                    "SELECT COUNT(*) FROM folders WHERE parent_id = ?1",
                    params![fid],
                    |r| r.get(0),
                )
                .map_err(|e| e.to_string())?;
            let direct_note_cnt: i64 = self
                .conn
                .query_row(
                    "SELECT COUNT(*) FROM notes WHERE folder_id = ?1",
                    params![fid],
                    |r| r.get(0),
                )
                .map_err(|e| e.to_string())?;

            let mut previews = Vec::new();
            // Subfolders first (up to 3)
            let mut sf_stmt = self
                .conn
                .prepare(
                    "SELECT id, name, updated_at FROM folders
                     WHERE parent_id = ?1 ORDER BY updated_at DESC LIMIT 3",
                )
                .map_err(|e| e.to_string())?;
            let sf_rows = sf_stmt
                .query_map(params![fid], |r| {
                    Ok(FolderPreviewItem {
                        kind: "folder".to_string(),
                        id: r.get(0)?,
                        title: r.get(1)?,
                        excerpt: String::new(),
                        updated_at: r.get(2)?,
                    })
                })
                .map_err(|e| e.to_string())?;
            for r in sf_rows {
                previews.push(r.map_err(|e| e.to_string())?);
            }

            // Fill remaining slots (up to 3 total) with recent notes
            let remaining = 3usize.saturating_sub(previews.len());
            if remaining > 0 {
                let mut n_stmt = self
                    .conn
                    .prepare(
                        "SELECT id, title, plain_text, updated_at FROM notes
                         WHERE folder_id = ?1 ORDER BY updated_at DESC LIMIT ?2",
                    )
                    .map_err(|e| e.to_string())?;
                let n_rows = n_stmt
                    .query_map(params![fid, remaining as i64], |r| {
                        let title: String = r.get(1)?;
                        let plain: String = r.get(2)?;
                        Ok(FolderPreviewItem {
                            kind: "note".to_string(),
                            id: r.get(0)?,
                            title,
                            excerpt: make_excerpt(&plain, 64),
                            updated_at: r.get(3)?,
                        })
                    })
                    .map_err(|e| e.to_string())?;
                for r in n_rows {
                    previews.push(r.map_err(|e| e.to_string())?);
                }
            }

            cards.push(FolderCard {
                id: fid,
                book_id: b_id,
                parent_id: p_id,
                name,
                item_count: sub_folder_cnt + direct_note_cnt,
                previews,
                created_at,
                updated_at,
            });
        }
        Ok(cards)
    }

    // ---------- Notes ----------

    pub fn create_note(&self, input: CreateNoteInput) -> Result<NoteDetail, String> {
        let id = Uuid::new_v4().to_string();
        let ts = now_ms();
        let title = if input.title.trim().is_empty() {
            make_excerpt(&input.plain_text, 28)
        } else {
            input.title.trim().to_string()
        };
        self.conn
            .execute(
                "INSERT INTO notes (id, book_id, folder_id, title, body_json, body_md, plain_text, source_url, source_title, is_starred, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 0, ?10, ?10)",
                params![
                    id,
                    input.book_id,
                    input.folder_id,
                    title,
                    input.body_json,
                    input.body_md,
                    input.plain_text,
                    input.source_url,
                    input.source_title,
                    ts
                ],
            )
            .map_err(|e| e.to_string())?;

        if let Some(ref fid) = input.folder_id {
            let _ = self.conn.execute(
                "UPDATE folders SET updated_at = ?1 WHERE id = ?2",
                params![ts, fid],
            );
        }

        self.get_note(&id)?
            .ok_or_else(|| "newly created note missing".to_string())
    }

    pub fn update_note(&self, input: UpdateNoteInput) -> Result<NoteDetail, String> {
        let existing = self
            .get_note(&input.id)?
            .ok_or_else(|| format!("note not found: {}", input.id))?;
        let ts = now_ms();
        let title = input.title.unwrap_or(existing.title);
        let body_json = input.body_json.unwrap_or(existing.body_json);
        let body_md = input.body_md.unwrap_or(existing.body_md);
        let plain_text = input.plain_text.unwrap_or(existing.plain_text);
        let source_url = input.source_url.unwrap_or(existing.source_url);
        let source_title = input.source_title.unwrap_or(existing.source_title);
        let is_starred = input.is_starred.unwrap_or(existing.is_starred);

        self.conn
            .execute(
                "UPDATE notes
                 SET title = ?1, body_json = ?2, body_md = ?3, plain_text = ?4,
                     source_url = ?5, source_title = ?6, is_starred = ?7, updated_at = ?8
                 WHERE id = ?9",
                params![
                    title,
                    body_json,
                    body_md,
                    plain_text,
                    source_url,
                    source_title,
                    if is_starred { 1 } else { 0 },
                    ts,
                    input.id
                ],
            )
            .map_err(|e| e.to_string())?;

        self.get_note(&input.id)?
            .ok_or_else(|| "updated note missing".to_string())
    }

    pub fn move_note(
        &self,
        note_id: &str,
        target_book_id: &str,
        target_folder_id: Option<&str>,
    ) -> Result<(), String> {
        let updated = self
            .conn
            .execute(
                "UPDATE notes SET book_id = ?1, folder_id = ?2, updated_at = ?3 WHERE id = ?4",
                params![target_book_id, target_folder_id, now_ms(), note_id],
            )
            .map_err(|e| e.to_string())?;
        if updated == 0 {
            return Err(format!("note not found: {note_id}"));
        }
        Ok(())
    }

    pub fn delete_note(&self, note_id: &str) -> Result<(), String> {
        let mut stmt = self
            .conn
            .prepare("SELECT rel_path FROM attachments WHERE note_id = ?1")
            .map_err(|e| e.to_string())?;
        let rel_paths: Vec<String> = stmt
            .query_map(params![note_id], |r| r.get(0))
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;
        self.conn
            .execute("DELETE FROM notes WHERE id = ?1", params![note_id])
            .map_err(|e| e.to_string())?;
        self.cleanup_orphan_files(&rel_paths)?;
        Ok(())
    }

    pub fn get_note(&self, note_id: &str) -> Result<Option<NoteDetail>, String> {
        let row = self
            .conn
            .query_row(
                "SELECT id, book_id, folder_id, title, body_json, body_md, plain_text,
                        source_url, source_title, is_starred, created_at, updated_at
                 FROM notes WHERE id = ?1",
                params![note_id],
                |r| {
                    Ok(NoteDetail {
                        id: r.get(0)?,
                        book_id: r.get(1)?,
                        folder_id: r.get(2)?,
                        title: r.get(3)?,
                        body_json: r.get(4)?,
                        body_md: r.get(5)?,
                        plain_text: r.get(6)?,
                        source_url: r.get(7)?,
                        source_title: r.get(8)?,
                        is_starred: r.get::<_, i64>(9)? != 0,
                        attachments: Vec::new(),
                        created_at: r.get(10)?,
                        updated_at: r.get(11)?,
                    })
                },
            )
            .optional()
            .map_err(|e| e.to_string())?;

        match row {
            None => Ok(None),
            Some(mut detail) => {
                detail.attachments = self.list_attachments_for_note(&detail.id)?;
                Ok(Some(detail))
            }
        }
    }

    pub fn list_notes(
        &self,
        book_id: &str,
        folder_id: Option<&str>,
        sort_by: &str,
    ) -> Result<Vec<NoteSummary>, String> {
        let order_clause = match sort_by {
            "created_desc" => "n.created_at DESC",
            "title_asc" => "n.title COLLATE NOCASE ASC, n.updated_at DESC",
            _ => "n.updated_at DESC",
        };
        let sql = if folder_id.is_some() {
            format!(
                "SELECT n.id, n.book_id, b.name, n.folder_id, n.title, n.plain_text,
                        n.source_url, n.source_title, n.is_starred,
                        (SELECT COUNT(*) FROM attachments a WHERE a.note_id = n.id),
                        (SELECT a.rel_path FROM attachments a WHERE a.note_id = n.id ORDER BY a.sort_order ASC, a.created_at ASC LIMIT 1),
                        n.created_at, n.updated_at
                 FROM notes n JOIN books b ON b.id = n.book_id
                 WHERE n.book_id = ?1 AND n.folder_id = ?2
                 ORDER BY {order_clause}"
            )
        } else {
            format!(
                "SELECT n.id, n.book_id, b.name, n.folder_id, n.title, n.plain_text,
                        n.source_url, n.source_title, n.is_starred,
                        (SELECT COUNT(*) FROM attachments a WHERE a.note_id = n.id),
                        (SELECT a.rel_path FROM attachments a WHERE a.note_id = n.id ORDER BY a.sort_order ASC, a.created_at ASC LIMIT 1),
                        n.created_at, n.updated_at
                 FROM notes n JOIN books b ON b.id = n.book_id
                 WHERE n.book_id = ?1 AND n.folder_id IS NULL
                 ORDER BY {order_clause}"
            )
        };
        let mut stmt = self.conn.prepare(&sql).map_err(|e| e.to_string())?;
        let mapper = |r: &rusqlite::Row<'_>| -> rusqlite::Result<NoteSummary> {
            let plain: String = r.get(5)?;
            let cover_rel: Option<String> = r.get(10)?;
            let cover_path = cover_rel.map(|rel| self.data_dir.join(rel).to_string_lossy().to_string());
            Ok(NoteSummary {
                id: r.get(0)?,
                book_id: r.get(1)?,
                book_name: r.get(2)?,
                folder_id: r.get(3)?,
                title: r.get(4)?,
                excerpt: make_excerpt(&plain, 120),
                source_url: r.get(6)?,
                source_title: r.get(7)?,
                is_starred: r.get::<_, i64>(8)? != 0,
                attachment_count: r.get(9)?,
                cover_path,
                created_at: r.get(11)?,
                updated_at: r.get(12)?,
            })
        };
        let rows = if let Some(fid) = folder_id {
            stmt.query_map(params![book_id, fid], mapper)
                .map_err(|e| e.to_string())?
                .collect::<Result<Vec<_>, _>>()
                .map_err(|e| e.to_string())?
        } else {
            stmt.query_map(params![book_id], mapper)
                .map_err(|e| e.to_string())?
                .collect::<Result<Vec<_>, _>>()
                .map_err(|e| e.to_string())?
        };
        Ok(rows)
    }

    pub fn list_media_and_clips(&self) -> Result<Vec<NoteSummary>, String> {
        let mut stmt = self
            .conn
            .prepare(
                "SELECT n.id, n.book_id, b.name, n.folder_id, n.title, n.plain_text,
                        n.source_url, n.source_title, n.is_starred,
                        (SELECT COUNT(*) FROM attachments a WHERE a.note_id = n.id) AS att_cnt,
                        (SELECT a.rel_path FROM attachments a WHERE a.note_id = n.id ORDER BY a.sort_order ASC, a.created_at ASC LIMIT 1),
                        n.created_at, n.updated_at
                 FROM notes n JOIN books b ON b.id = n.book_id
                 WHERE (n.source_url IS NOT NULL AND n.source_url != '')
                    OR EXISTS (SELECT 1 FROM attachments a WHERE a.note_id = n.id)
                 ORDER BY n.updated_at DESC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| {
                let plain: String = r.get(5)?;
                let cover_rel: Option<String> = r.get(10)?;
                let cover_path = cover_rel.map(|rel| self.data_dir.join(rel).to_string_lossy().to_string());
                Ok(NoteSummary {
                    id: r.get(0)?,
                    book_id: r.get(1)?,
                    book_name: r.get(2)?,
                    folder_id: r.get(3)?,
                    title: r.get(4)?,
                    excerpt: make_excerpt(&plain, 120),
                    source_url: r.get(6)?,
                    source_title: r.get(7)?,
                    is_starred: r.get::<_, i64>(8)? != 0,
                    attachment_count: r.get(9)?,
                    cover_path,
                    created_at: r.get(11)?,
                    updated_at: r.get(12)?,
                })
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    }

    pub fn count_media_and_clips(&self) -> Result<i64, String> {
        self.conn
            .query_row(
                "SELECT COUNT(*) FROM notes n
                 WHERE (n.source_url IS NOT NULL AND n.source_url != '')
                    OR EXISTS (SELECT 1 FROM attachments a WHERE a.note_id = n.id)",
                [],
                |r| r.get(0),
            )
            .map_err(|e| e.to_string())
    }

    pub fn search_notes(
        &self,
        query: &str,
        book_id: Option<&str>,
        filter: &str,
    ) -> Result<Vec<NoteSummary>, String> {
        let q = query.trim();
        let filter_sql = match filter {
            "clips" => "AND n.source_url IS NOT NULL AND n.source_url != ''",
            "images" => "AND EXISTS (SELECT 1 FROM attachments a WHERE a.note_id = n.id)",
            _ => "",
        };
        let book_sql = if book_id.is_some() { "AND n.book_id = ?2" } else { "" };

        if q.is_empty() {
            let empty_book_sql = if book_id.is_some() { "AND n.book_id = ?1" } else { "" };
            let sql = format!(
                "SELECT n.id, n.book_id, b.name, n.folder_id, n.title, n.plain_text,
                        n.source_url, n.source_title, n.is_starred,
                        (SELECT COUNT(*) FROM attachments a WHERE a.note_id = n.id),
                        (SELECT a.rel_path FROM attachments a WHERE a.note_id = n.id ORDER BY a.sort_order ASC, a.created_at ASC LIMIT 1),
                        n.created_at, n.updated_at
                 FROM notes n JOIN books b ON b.id = n.book_id
                 WHERE 1=1 {empty_book_sql} {filter_sql}
                 ORDER BY n.updated_at DESC LIMIT 60"
            );
            let mut stmt = self.conn.prepare(&sql).map_err(|e| e.to_string())?;
            return self.collect_summaries(&mut stmt, book_id.map(|b| vec![b.to_string()]).unwrap_or_default(), true);
        }

        let char_len = q.chars().count();
        if char_len >= 3 {
            // FTS5 trigram query (safely quote phrase)
            let fts_phrase = format!("\"{}\"", q.replace('"', "\"\""));
            let sql = format!(
                "SELECT n.id, n.book_id, b.name, n.folder_id, n.title, n.plain_text,
                        n.source_url, n.source_title, n.is_starred,
                        (SELECT COUNT(*) FROM attachments a WHERE a.note_id = n.id),
                        (SELECT a.rel_path FROM attachments a WHERE a.note_id = n.id ORDER BY a.sort_order ASC, a.created_at ASC LIMIT 1),
                        n.created_at, n.updated_at
                 FROM notes_fts f
                 JOIN notes n ON n.id = f.note_id
                 JOIN books b ON b.id = n.book_id
                 WHERE notes_fts MATCH ?1 {book_sql} {filter_sql}
                 ORDER BY n.updated_at DESC LIMIT 60"
            );
            let mut stmt = self.conn.prepare(&sql).map_err(|e| e.to_string())?;
            let params_vec = if let Some(b) = book_id {
                vec![fts_phrase, b.to_string()]
            } else {
                vec![fts_phrase]
            };
            return self.collect_summaries(&mut stmt, params_vec, false);
        }

        // 1-2 char fallback via LIKE (handles Chinese 1-2 char names like "砚", "林砚")
        let like_pat = format!("%{}%", q.replace('%', "\\%").replace('_', "\\_"));
        let sql = format!(
            "SELECT n.id, n.book_id, b.name, n.folder_id, n.title, n.plain_text,
                    n.source_url, n.source_title, n.is_starred,
                    (SELECT COUNT(*) FROM attachments a WHERE a.note_id = n.id),
                    (SELECT a.rel_path FROM attachments a WHERE a.note_id = n.id ORDER BY a.sort_order ASC, a.created_at ASC LIMIT 1),
                    n.created_at, n.updated_at
             FROM notes n JOIN books b ON b.id = n.book_id
             WHERE (n.title LIKE ?1 ESCAPE '\\' OR n.plain_text LIKE ?1 ESCAPE '\\' OR COALESCE(n.source_title,'') LIKE ?1 ESCAPE '\\' OR COALESCE(n.source_url,'') LIKE ?1 ESCAPE '\\')
               {book_sql} {filter_sql}
             ORDER BY n.updated_at DESC LIMIT 60"
        );
        let mut stmt = self.conn.prepare(&sql).map_err(|e| e.to_string())?;
        let params_vec = if let Some(b) = book_id {
            vec![like_pat, b.to_string()]
        } else {
            vec![like_pat]
        };
        self.collect_summaries(&mut stmt, params_vec, false)
    }

    fn collect_summaries(
        &self,
        stmt: &mut rusqlite::Statement<'_>,
        args: Vec<String>,
        empty_query_mode: bool,
    ) -> Result<Vec<NoteSummary>, String> {
        let mapper = |r: &rusqlite::Row<'_>| -> rusqlite::Result<NoteSummary> {
            let plain: String = r.get(5)?;
            let cover_rel: Option<String> = r.get(10)?;
            let cover_path = cover_rel.map(|rel| self.data_dir.join(rel).to_string_lossy().to_string());
            Ok(NoteSummary {
                id: r.get(0)?,
                book_id: r.get(1)?,
                book_name: r.get(2)?,
                folder_id: r.get(3)?,
                title: r.get(4)?,
                excerpt: make_excerpt(&plain, 120),
                source_url: r.get(6)?,
                source_title: r.get(7)?,
                is_starred: r.get::<_, i64>(8)? != 0,
                attachment_count: r.get(9)?,
                cover_path,
                created_at: r.get(11)?,
                updated_at: r.get(12)?,
            })
        };
        let rows = if empty_query_mode {
            if args.is_empty() {
                stmt.query_map([], mapper)
            } else {
                // ?2 is bound when book_id is present; use dummy ?1? No — replace ?2 cleanly:
                stmt.query_map(params![args[0]], mapper)
            }
        } else {
            match args.len() {
                1 => stmt.query_map(params![args[0]], mapper),
                2 => stmt.query_map(params![args[0], args[1]], mapper),
                _ => stmt.query_map([], mapper),
            }
        }
        .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    }

    // ---------- Attachments ----------

    pub fn add_attachment(
        &self,
        note_id: &str,
        orig_name: &str,
        mime: &str,
        bytes: &[u8],
        width: i64,
        height: i64,
    ) -> Result<Attachment, String> {
        if bytes.len() > MAX_ATTACHMENT_BYTES {
            return Err("单张图片大小超过 20 MB 上限".to_string());
        }
        let mut hasher = Sha256::new();
        hasher.update(bytes);
        let sha_hex = format!("{:x}", hasher.finalize());

        // Check existing file by sha256 for dedup
        let existing_rel: Option<String> = self
            .conn
            .query_row(
                "SELECT rel_path FROM attachments WHERE sha256 = ?1 LIMIT 1",
                params![sha_hex],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;

        let rel_path = if let Some(rel) = existing_rel {
            let abs = self.data_dir.join(&rel);
            if !abs.exists() {
                if let Some(p) = abs.parent() {
                    fs::create_dir_all(p).map_err(|e| e.to_string())?;
                }
                fs::write(&abs, bytes).map_err(|e| e.to_string())?;
            }
            rel
        } else {
            let ym = Utc::now().format("%Y-%m").to_string();
            let ext = ext_for_mime(mime, orig_name);
            let rel = format!("attachments/{ym}/{}.{ext}", &sha_hex[..16]);
            let abs = self.data_dir.join(&rel);
            if let Some(p) = abs.parent() {
                fs::create_dir_all(p).map_err(|e| e.to_string())?;
            }
            fs::write(&abs, bytes).map_err(|e| e.to_string())?;
            rel
        };

        let next_order: i64 = self
            .conn
            .query_row(
                "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM attachments WHERE note_id = ?1",
                params![note_id],
                |r| r.get(0),
            )
            .map_err(|e| e.to_string())?;
        let id = Uuid::new_v4().to_string();
        let ts = now_ms();
        self.conn
            .execute(
                "INSERT INTO attachments (id, note_id, rel_path, orig_name, mime, sha256, width, height, size_bytes, sort_order, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
                params![
                    id,
                    note_id,
                    rel_path,
                    orig_name,
                    mime,
                    sha_hex,
                    width,
                    height,
                    bytes.len() as i64,
                    next_order,
                    ts
                ],
            )
            .map_err(|e| e.to_string())?;
        let _ = self.conn.execute(
            "UPDATE notes SET updated_at = ?1 WHERE id = ?2",
            params![ts, note_id],
        );

        Ok(Attachment {
            id,
            note_id: note_id.to_string(),
            abs_path: self.data_dir.join(&rel_path).to_string_lossy().to_string(),
            rel_path,
            orig_name: orig_name.to_string(),
            mime: mime.to_string(),
            sha256: sha_hex,
            width,
            height,
            size_bytes: bytes.len() as i64,
            sort_order: next_order,
            created_at: ts,
        })
    }

    pub fn delete_attachment(&self, att_id: &str) -> Result<(), String> {
        let rel: Option<String> = self
            .conn
            .query_row(
                "SELECT rel_path FROM attachments WHERE id = ?1",
                params![att_id],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;
        self.conn
            .execute("DELETE FROM attachments WHERE id = ?1", params![att_id])
            .map_err(|e| e.to_string())?;
        if let Some(rp) = rel {
            self.cleanup_orphan_files(&[rp])?;
        }
        Ok(())
    }

    fn list_attachments_for_note(&self, note_id: &str) -> Result<Vec<Attachment>, String> {
        let mut stmt = self
            .conn
            .prepare(
                "SELECT id, note_id, rel_path, orig_name, mime, sha256, width, height, size_bytes, sort_order, created_at
                 FROM attachments WHERE note_id = ?1 ORDER BY sort_order ASC, created_at ASC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![note_id], |r| {
                let rel_path: String = r.get(2)?;
                let abs_path = self.data_dir.join(&rel_path).to_string_lossy().to_string();
                Ok(Attachment {
                    id: r.get(0)?,
                    note_id: r.get(1)?,
                    rel_path,
                    abs_path,
                    orig_name: r.get(3)?,
                    mime: r.get(4)?,
                    sha256: r.get(5)?,
                    width: r.get(6)?,
                    height: r.get(7)?,
                    size_bytes: r.get(8)?,
                    sort_order: r.get(9)?,
                    created_at: r.get(10)?,
                })
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    }

    fn collect_rel_paths_for_book(&self, book_id: &str) -> Result<Vec<String>, String> {
        let mut stmt = self
            .conn
            .prepare(
                "SELECT a.rel_path FROM attachments a
                 JOIN notes n ON n.id = a.note_id
                 WHERE n.book_id = ?1",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![book_id], |r| r.get::<_, String>(0))
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    }

    fn cleanup_orphan_files(&self, candidate_rel_paths: &[String]) -> Result<(), String> {
        let unique: HashSet<&String> = candidate_rel_paths.iter().collect();
        for rel in unique {
            let refs: i64 = self
                .conn
                .query_row(
                    "SELECT COUNT(*) FROM attachments WHERE rel_path = ?1",
                    params![rel],
                    |r| r.get(0),
                )
                .map_err(|e| e.to_string())?;
            if refs == 0 {
                let abs = self.data_dir.join(rel);
                if abs.exists() {
                    let _ = fs::remove_file(&abs);
                }
            }
        }
        Ok(())
    }

    fn collect_subtree_folder_ids(&self, root_id: &str) -> Result<Vec<String>, String> {
        let mut visited = Vec::new();
        let mut queue = vec![root_id.to_string()];
        while let Some(cur) = queue.pop() {
            visited.push(cur.clone());
            let mut stmt = self
                .conn
                .prepare("SELECT id FROM folders WHERE parent_id = ?1")
                .map_err(|e| e.to_string())?;
            let children: Vec<String> = stmt
                .query_map(params![cur], |r| r.get(0))
                .map_err(|e| e.to_string())?
                .collect::<Result<Vec<_>, _>>()
                .map_err(|e| e.to_string())?;
            queue.extend(children);
        }
        Ok(visited)
    }

    // ---------- Markdown Export & Import ----------

    pub fn export_markdown(
        &self,
        export_dir: &Path,
        book_id_opt: Option<&str>,
    ) -> Result<ExportResult, String> {
        fs::create_dir_all(export_dir).map_err(|e| format!("create export dir failed: {e}"))?;
        let manifest = ExportManifest {
            version: 1,
            mode: if book_id_opt.is_some() {
                "book".to_string()
            } else {
                "library".to_string()
            },
            exported_at: now_ms(),
        };
        let manifest_raw = serde_json::to_string_pretty(&manifest).map_err(|e| e.to_string())?;
        fs::write(export_dir.join("shinian-export.json"), manifest_raw)
            .map_err(|e| e.to_string())?;

        let books = self.list_books()?;
        let target_books: Vec<Book> = match book_id_opt {
            Some(bid) => books.into_iter().filter(|b| b.id == bid).collect(),
            None => books,
        };

        let mut notes_exported = 0usize;
        let mut attachments_exported = 0usize;

        for book in target_books {
            let book_root = if book_id_opt.is_some() {
                export_dir.to_path_buf()
            } else {
                export_dir.join(sanitize_filename(&book.name))
            };
            let mut stmt = self
                .conn
                .prepare("SELECT id FROM notes WHERE book_id = ?1 ORDER BY created_at ASC")
                .map_err(|e| e.to_string())?;
            let note_ids: Vec<String> = stmt
                .query_map(params![book.id], |r| r.get(0))
                .map_err(|e| e.to_string())?
                .collect::<Result<Vec<_>, _>>()
                .map_err(|e| e.to_string())?;

            for nid in note_ids {
                let Some(note) = self.get_note(&nid)? else {
                    continue;
                };
                let mut note_dir = book_root.clone();
                if let Some(ref fid) = note.folder_id {
                    for crumb in self.get_folder_breadcrumbs(fid)? {
                        note_dir = note_dir.join(sanitize_filename(&crumb.name));
                    }
                }
                fs::create_dir_all(&note_dir).map_err(|e| e.to_string())?;

                let escape_yaml = |s: &str| s.replace('\\', "\\\\").replace('"', "\\\"");
                let mut md = String::new();
                md.push_str("---\n");
                md.push_str(&format!("id: \"{}\"\n", note.id));
                md.push_str(&format!("title: \"{}\"\n", escape_yaml(&note.title)));
                md.push_str(&format!("book: \"{}\"\n", escape_yaml(&book.name)));
                if let Some(ref u) = note.source_url {
                    md.push_str(&format!("source_url: \"{}\"\n", escape_yaml(u)));
                }
                if let Some(ref st) = note.source_title {
                    md.push_str(&format!("source_title: \"{}\"\n", escape_yaml(st)));
                }
                md.push_str(&format!("starred: {}\n", note.is_starred));
                md.push_str(&format!("created_at: {}\n", note.created_at));
                md.push_str(&format!("updated_at: {}\n", note.updated_at));
                md.push_str("---\n\n");
                md.push_str(if note.body_md.trim().is_empty() {
                    &note.plain_text
                } else {
                    &note.body_md
                });

                if !note.attachments.is_empty() {
                    let att_dir = note_dir.join("attachments");
                    fs::create_dir_all(&att_dir).map_err(|e| e.to_string())?;
                    md.push_str("\n\n<!-- shinian-attachments -->\n");
                    for att in &note.attachments {
                        let src = self.data_dir.join(&att.rel_path);
                        let fname = Path::new(&att.rel_path)
                            .file_name()
                            .and_then(|s| s.to_str())
                            .unwrap_or("image.bin");
                        let dst = att_dir.join(fname);
                        if src.exists() {
                            fs::copy(&src, &dst).map_err(|e| e.to_string())?;
                            attachments_exported += 1;
                        }
                        md.push_str(&format!("![{}](./attachments/{fname})\n", att.orig_name));
                    }
                }

                let short_id: String = note.id.chars().take(8).collect();
                let filename = format!("{}-{short_id}.md", sanitize_filename(&note.title));
                fs::write(note_dir.join(filename), md).map_err(|e| e.to_string())?;
                notes_exported += 1;
            }
        }

        Ok(ExportResult {
            notes_exported,
            attachments_exported,
            target_dir: export_dir.to_string_lossy().to_string(),
        })
    }

    pub fn import_markdown(
        &self,
        import_dir: &Path,
        root_mode: ImportRootMode,
        target_book_id: Option<&str>,
        conflict_mode: ImportConflictMode,
    ) -> Result<ImportResult, String> {
        if !import_dir.exists() {
            return Err(format!("import dir does not exist: {}", import_dir.display()));
        }

        let effective_mode = match root_mode {
            ImportRootMode::Auto => {
                let mf_path = import_dir.join("shinian-export.json");
                if let Ok(raw) = fs::read_to_string(&mf_path) {
                    if let Ok(mf) = serde_json::from_str::<ExportManifest>(&raw) {
                        if mf.mode == "library" {
                            ImportRootMode::Library
                        } else {
                            ImportRootMode::SingleBook
                        }
                    } else {
                        ImportRootMode::SingleBook
                    }
                } else {
                    ImportRootMode::SingleBook
                }
            }
            other => other,
        };

        let mut md_files = Vec::new();
        collect_md_files(import_dir, &mut md_files)?;

        let mut book_by_name: HashMap<String, String> = HashMap::new();
        for b in self.list_books()? {
            book_by_name.insert(b.name.clone(), b.id.clone());
        }

        let mut imported = 0usize;
        let mut skipped = 0usize;
        let mut attachments_imported = 0usize;

        for md_path in md_files {
            let rel = md_path
                .strip_prefix(import_dir)
                .map_err(|e| e.to_string())?;
            let components: Vec<String> = rel
                .parent()
                .map(|p| {
                    p.components()
                        .filter_map(|c| c.as_os_str().to_str().map(|s| s.to_string()))
                        .collect()
                })
                .unwrap_or_default();

            let raw = fs::read_to_string(&md_path).map_err(|e| e.to_string())?;
            let (fm, body_raw) = parse_frontmatter(&raw);

            // Split body and attachment image links
            let (body_md, img_refs) = split_attachment_block(&body_raw);

            let (book_id, folder_segments): (String, &[String]) =
                if effective_mode == ImportRootMode::Library && !components.is_empty() {
                    let bname = fm
                        .get("book")
                        .cloned()
                        .unwrap_or_else(|| components[0].clone());
                    let bid = if let Some(id) = book_by_name.get(&bname) {
                        id.clone()
                    } else {
                        let created = self.create_book(&bname)?;
                        book_by_name.insert(created.name.clone(), created.id.clone());
                        created.id
                    };
                    (bid, &components[1..])
                } else {
                    (
                        target_book_id.unwrap_or("global").to_string(),
                        &components[..],
                    )
                };

            // Check duplicate ID
            let incoming_id = fm.get("id").cloned();
            let final_id = if let Some(ref iid) = incoming_id {
                let exists: bool = self
                    .conn
                    .query_row(
                        "SELECT EXISTS(SELECT 1 FROM notes WHERE id = ?1)",
                        params![iid],
                        |r| r.get(0),
                    )
                    .map_err(|e| e.to_string())?;
                if exists {
                    match conflict_mode {
                        ImportConflictMode::Skip => {
                            skipped += 1;
                            continue;
                        }
                        ImportConflictMode::DuplicateCopy => Uuid::new_v4().to_string(),
                    }
                } else {
                    iid.clone()
                }
            } else {
                Uuid::new_v4().to_string()
            };

            // Ensure nested folder path exists
            let mut cur_parent: Option<String> = None;
            for seg in folder_segments {
                cur_parent = Some(self.ensure_folder(&book_id, cur_parent.as_deref(), seg)?);
            }

            let file_stem = md_path
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("导入灵感")
                .to_string();
            let title = fm.get("title").cloned().unwrap_or(file_stem);
            let source_url = fm.get("source_url").cloned().filter(|s| !s.is_empty());
            let source_title = fm.get("source_title").cloned().filter(|s| !s.is_empty());
            let is_starred = fm.get("starred").map(|v| v == "true").unwrap_or(false);
            let ts = now_ms();
            let created_at = fm
                .get("created_at")
                .and_then(|s| s.parse::<i64>().ok())
                .unwrap_or(ts);
            let updated_at = fm
                .get("updated_at")
                .and_then(|s| s.parse::<i64>().ok())
                .unwrap_or(ts);

            let plain_text = body_md.trim().to_string();
            self.conn
                .execute(
                    "INSERT INTO notes (id, book_id, folder_id, title, body_json, body_md, plain_text, source_url, source_title, is_starred, created_at, updated_at)
                     VALUES (?1, ?2, ?3, ?4, '{}', ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
                    params![
                        final_id,
                        book_id,
                        cur_parent,
                        title,
                        body_md.trim(),
                        plain_text,
                        source_url,
                        source_title,
                        if is_starred { 1 } else { 0 },
                        created_at,
                        updated_at
                    ],
                )
                .map_err(|e| e.to_string())?;

            let md_dir = md_path.parent().unwrap_or(import_dir);
            let canon_import_dir = fs::canonicalize(import_dir).ok();
            for (alt, rel_img) in img_refs {
                if Path::new(&rel_img).is_absolute() {
                    continue;
                }
                let candidate = md_dir.join(rel_img.trim_start_matches("./"));
                let Ok(canon_candidate) = fs::canonicalize(&candidate) else {
                    continue;
                };
                if let Some(ref root) = canon_import_dir {
                    if !canon_candidate.starts_with(root) {
                        continue;
                    }
                }
                if canon_candidate.is_file() {
                    if let Ok(bytes) = fs::read(&canon_candidate) {
                        let mime = guess_mime(&canon_candidate);
                        let orig = if alt.is_empty() {
                            canon_candidate
                                .file_name()
                                .and_then(|s| s.to_str())
                                .unwrap_or("image.png")
                                .to_string()
                        } else {
                            alt
                        };
                        if self
                            .add_attachment(&final_id, &orig, &mime, &bytes, 0, 0)
                            .is_ok()
                        {
                            attachments_imported += 1;
                        }
                    }
                }
            }
            imported += 1;
        }

        Ok(ImportResult {
            imported,
            skipped,
            attachments_imported,
        })
    }

    pub(crate) fn ensure_folder(
        &self,
        book_id: &str,
        parent_id: Option<&str>,
        name: &str,
    ) -> Result<String, String> {
        let existing: Option<String> = if let Some(pid) = parent_id {
            self.conn
                .query_row(
                    "SELECT id FROM folders WHERE book_id = ?1 AND parent_id = ?2 AND name = ?3 LIMIT 1",
                    params![book_id, pid, name],
                    |r| r.get(0),
                )
                .optional()
                .map_err(|e| e.to_string())?
        } else {
            self.conn
                .query_row(
                    "SELECT id FROM folders WHERE book_id = ?1 AND parent_id IS NULL AND name = ?2 LIMIT 1",
                    params![book_id, name],
                    |r| r.get(0),
                )
                .optional()
                .map_err(|e| e.to_string())?
        };
        if let Some(id) = existing {
            return Ok(id);
        }
        Ok(self.create_folder(book_id, parent_id, name)?.id)
    }
}

fn collect_md_files(dir: &Path, out: &mut Vec<PathBuf>) -> Result<(), String> {
    let mut entries: Vec<PathBuf> = fs::read_dir(dir)
        .map_err(|e| e.to_string())?
        .filter_map(|e| e.ok().map(|x| x.path()))
        .collect();
    entries.sort();
    for p in entries {
        if p.is_dir() {
            if p.file_name().and_then(|s| s.to_str()) == Some("attachments") {
                continue;
            }
            collect_md_files(&p, out)?;
        } else if p.extension().and_then(|s| s.to_str()) == Some("md") {
            out.push(p);
        }
    }
    Ok(())
}

fn parse_frontmatter(raw: &str) -> (HashMap<String, String>, String) {
    let mut map = HashMap::new();
    let trimmed = raw.trim_start_matches('\u{feff}');
    if let Some(rest) = trimmed.strip_prefix("---\n") {
        let end = rest
            .find("\n---\n")
            .map(|i| (i, i + 5))
            .or_else(|| rest.strip_suffix("\n---").map(|head| (head.len(), rest.len())));
        if let Some((fm_end, body_start)) = end {
            let fm_block = &rest[..fm_end];
            let body = &rest[body_start..];
            for line in fm_block.lines() {
                if let Some((k, v)) = line.split_once(':') {
                    let val = v
                        .trim()
                        .trim_matches('"')
                        .replace("\\\"", "\"")
                        .replace("\\\\", "\\");
                    map.insert(k.trim().to_string(), val);
                }
            }
            return (map, body.to_string());
        }
    }
    (map, raw.to_string())
}

fn split_attachment_block(body: &str) -> (String, Vec<(String, String)>) {
    let mut refs = Vec::new();
    let (main_part, att_part) = match body.split_once("<!-- shinian-attachments -->") {
        Some((a, b)) => (a, b),
        None => (body, ""),
    };
    for line in att_part.lines() {
        let l = line.trim();
        if let Some(rest) = l.strip_prefix("![") {
            if let Some((alt, tail)) = rest.split_once("](") {
                if let Some(path) = tail.strip_suffix(')') {
                    refs.push((alt.to_string(), path.to_string()));
                }
            }
        }
    }
    (main_part.trim().to_string(), refs)
}

fn guess_mime(path: &Path) -> String {
    match path
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_lowercase()
        .as_str()
    {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "svg" => "image/svg+xml",
        _ => "application/octet-stream",
    }
    .to_string()
}

pub fn format_timestamp_hms(ms: i64) -> String {
    DateTime::from_timestamp_millis(ms)
        .map(|dt| dt.with_timezone(&chrono::Local).format("%H:%M:%S").to_string())
        .unwrap_or_default()
}
