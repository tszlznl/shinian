//! Native Rust backend for 拾念 (Shinian): SQLite WAL + FTS5 + SHA256 attachments + Markdown IO + XDG config.

pub mod config;
pub mod pmpx;
pub mod shortcut;
pub mod store;

use base64::Engine as _;
use config::{AppConfig, copy_dir_recursive};
use nsh_core::prelude::*;
use shortcut::KdeShortcutManager;
use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;
use std::sync::Mutex;
use store::{
    BookDeleteMode, CreateNoteInput, ImportConflictMode, ImportRootMode, StoreEngine,
    UpdateNoteInput,
};

#[native_module("shinian-native")]
fn native(registry: &mut Registry) {
    registry.class::<ShinianStore>();
}

struct Inner {
    config_path: PathBuf,
    config: AppConfig,
    engine: StoreEngine,
    shortcut_mgr: KdeShortcutManager,
}

/// Persistent SQLite + attachments + config handle exposed to TSX.
#[class]
pub struct ShinianStore {
    inner: Mutex<Inner>,
}

fn to_json<T: serde::Serialize>(val: &T) -> String {
    serde_json::to_string(val).unwrap_or_else(|e| format!("{{\"error\":\"{e}\"}}"))
}

fn err_json(msg: impl Into<String>) -> String {
    serde_json::json!({ "error": msg.into() }).to_string()
}

fn ok_json<T: serde::Serialize>(data: &T) -> String {
    serde_json::json!({ "ok": true, "data": data }).to_string()
}

#[class]
impl ShinianStore {
    /// Opens the default XDG store (`~/.config/shinian/config.json` -> `dataDir`).
    pub fn open_default() -> Self {
        let config_path = AppConfig::config_file_path();
        let config = AppConfig::load_from(&config_path);
        let data_dir = PathBuf::from(&config.data_dir);
        let engine = StoreEngine::open(&data_dir).expect("failed to open default shinian store");
        ShinianStore {
            inner: Mutex::new(Inner {
                config_path,
                config,
                engine,
                shortcut_mgr: KdeShortcutManager::new(),
            }),
        }
    }

    /// Opens a guaranteed-unique temporary store in the OS temp dir (for parallel tests).
    pub fn open_temp() -> Self {
        let dir = std::env::temp_dir().join(format!("shinian-test-{}", uuid::Uuid::new_v4()));
        Self::open_at(dir.to_string_lossy().to_string())
    }

    /// Opens an isolated store at `data_dir` (for headless tests & custom vaults).
    pub fn open_at(data_dir: String) -> Self {
        let dir = PathBuf::from(&data_dir);
        let config_path = dir.join("config.json");
        let mut config = AppConfig::load_from(&config_path);
        config.data_dir = data_dir;
        let engine = StoreEngine::open(&dir).expect("failed to open shinian store at custom path");
        ShinianStore {
            inner: Mutex::new(Inner {
                config_path,
                config,
                engine,
                shortcut_mgr: KdeShortcutManager::new(),
            }),
        }
    }

    /// Returns current app configuration as JSON.
    pub fn get_config_json(&self) -> String {
        let guard = self.inner.lock().unwrap();
        ok_json(&guard.config)
    }

    /// Updates mutable configuration fields from a JSON patch and persists config.json.
    pub fn update_config_json(&self, patch_json: String) -> String {
        let mut guard = self.inner.lock().unwrap();
        let patch: serde_json::Value = match serde_json::from_str(&patch_json) {
            Ok(v) => v,
            Err(e) => return err_json(format!("invalid config patch: {e}")),
        };
        if let Some(v) = patch.get("appearance").and_then(|v| v.as_str()) {
            guard.config.appearance = v.to_string();
        }
        if let Some(v) = patch.get("lightPalette").and_then(|v| v.as_str()) {
            guard.config.light_palette = v.to_string();
        }
        if let Some(v) = patch.get("darkPalette").and_then(|v| v.as_str()) {
            guard.config.dark_palette = v.to_string();
        }
        if let Some(v) = patch.get("globalShortcut").and_then(|v| v.as_str()) {
            guard.config.global_shortcut = v.to_string();
        }
        if let Some(v) = patch.get("closeToTray").and_then(|v| v.as_bool()) {
            guard.config.close_to_tray = v;
        }
        if let Some(v) = patch.get("floatPinDefault").and_then(|v| v.as_bool()) {
            guard.config.float_pin_default = v;
        }
        if let Some(v) = patch.get("editorFont").and_then(|v| v.as_str()) {
            guard.config.editor_font = v.to_string();
        }
        if let Some(v) = patch.get("editorFontSize").and_then(|v| v.as_str()) {
            guard.config.editor_font_size = v.to_string();
        }
        if let Some(v) = patch.get("editorLineHeight").and_then(|v| v.as_str()) {
            guard.config.editor_line_height = v.to_string();
        }
        if let Some(v) = patch.get("editorParagraphSpacing").and_then(|v| v.as_str()) {
            guard.config.editor_paragraph_spacing = v.to_string();
        }
        if let Some(v) = patch.get("editorFirstLineIndent").and_then(|v| v.as_bool()) {
            guard.config.editor_first_line_indent = v;
        }
        if let Err(e) = guard.config.save_to(&guard.config_path) {
            return err_json(e);
        }
        ok_json(&guard.config)
    }

    /// Switches `dataDir`: `mode` is `"use_existing"` or `"migrate_copy"`.
    pub fn switch_data_dir(&self, new_dir: String, mode: String) -> String {
        let mut guard = self.inner.lock().unwrap();
        let target = PathBuf::from(new_dir.trim());
        if target.as_os_str().is_empty() {
            return err_json("数据目录路径不能为空");
        }
        if mode == "migrate_copy" {
            let src_dir = guard.engine.data_dir().to_path_buf();
            if target == src_dir || target.starts_with(&src_dir) {
                return err_json("目标目录不能与当前数据目录相同或位于其内部");
            }
            if target.join("shinian.db").exists() {
                return err_json("目标目录已存在 shinian.db，为防覆盖请改选「使用目标目录已有库」");
            }
            if let Err(e) = guard.engine.checkpoint_wal() {
                return err_json(e);
            }
            if let Err(e) = std::fs::create_dir_all(&target) {
                return err_json(e.to_string());
            }
            let src_db = src_dir.join("shinian.db");
            if src_db.exists() {
                if let Err(e) = std::fs::copy(&src_db, target.join("shinian.db")) {
                    return err_json(format!("copy db failed: {e}"));
                }
            }
            if let Err(e) = copy_dir_recursive(
                &src_dir.join("attachments"),
                &target.join("attachments"),
            ) {
                return err_json(e);
            }
        }
        match StoreEngine::open(&target) {
            Ok(new_engine) => {
                guard.engine = new_engine;
                guard.config.data_dir = target.to_string_lossy().to_string();
                if let Err(e) = guard.config.save_to(&guard.config_path) {
                    return err_json(format!("保存配置文件失败: {e}"));
                }
                ok_json(&guard.config)
            }
            Err(e) => err_json(e),
        }
    }

    /// Lists all books (global inbox first, then user books by sort_order).
    pub fn list_books_json(&self) -> String {
        let guard = self.inner.lock().unwrap();
        match guard.engine.list_books() {
            Ok(v) => ok_json(&v),
            Err(e) => err_json(e),
        }
    }

    /// Creates a new user book space.
    pub fn create_book_json(&self, name: String) -> String {
        let guard = self.inner.lock().unwrap();
        match guard.engine.create_book(&name) {
            Ok(v) => ok_json(&v),
            Err(e) => err_json(e),
        }
    }

    /// Renames a user book space.
    pub fn rename_book_json(&self, book_id: String, name: String) -> String {
        let guard = self.inner.lock().unwrap();
        match guard.engine.rename_book(&book_id, &name) {
            Ok(()) => ok_json(&true),
            Err(e) => err_json(e),
        }
    }

    /// Persists a new ordering for user book IDs.
    pub fn reorder_books_json(&self, ids_json: String) -> String {
        let ids: Vec<String> = match serde_json::from_str(&ids_json) {
            Ok(v) => v,
            Err(e) => return err_json(e.to_string()),
        };
        let guard = self.inner.lock().unwrap();
        match guard.engine.reorder_books(&ids) {
            Ok(()) => ok_json(&true),
            Err(e) => err_json(e),
        }
    }

    /// Returns folder and note counts for a book before deletion confirmation.
    pub fn get_book_counts_json(&self, book_id: String) -> String {
        let guard = self.inner.lock().unwrap();
        match guard.engine.get_book_counts(&book_id) {
            Ok(v) => ok_json(&v),
            Err(e) => err_json(e),
        }
    }

    /// Deletes a user book using either `"move_to_global"` or `"cascade"` mode.
    pub fn delete_book_json(&self, book_id: String, mode: String) -> String {
        let del_mode = if mode == "cascade" {
            BookDeleteMode::Cascade
        } else {
            BookDeleteMode::MoveToGlobal
        };
        let guard = self.inner.lock().unwrap();
        match guard.engine.delete_book(&book_id, del_mode) {
            Ok(()) => ok_json(&true),
            Err(e) => err_json(e),
        }
    }

    /// Creates a nested folder under a book and optional parent folder.
    pub fn create_folder_json(&self, book_id: String, parent_id: String, name: String) -> String {
        let pid = if parent_id.is_empty() { None } else { Some(parent_id.as_str()) };
        let guard = self.inner.lock().unwrap();
        match guard.engine.create_folder(&book_id, pid, &name) {
            Ok(v) => ok_json(&v),
            Err(e) => err_json(e),
        }
    }

    /// Renames an existing folder.
    pub fn rename_folder_json(&self, folder_id: String, name: String) -> String {
        let guard = self.inner.lock().unwrap();
        match guard.engine.rename_folder(&folder_id, &name) {
            Ok(()) => ok_json(&true),
            Err(e) => err_json(e),
        }
    }

    /// Moves a folder (and its subtree) across books/parents with cycle prevention.
    pub fn move_folder_json(
        &self,
        folder_id: String,
        target_book_id: String,
        target_parent_id: String,
    ) -> String {
        let pid = if target_parent_id.is_empty() {
            None
        } else {
            Some(target_parent_id.as_str())
        };
        let guard = self.inner.lock().unwrap();
        match guard.engine.move_folder(&folder_id, &target_book_id, pid) {
            Ok(()) => ok_json(&true),
            Err(e) => err_json(e),
        }
    }

    /// Returns descendant folder and note counts inside a folder.
    pub fn get_folder_counts_json(&self, folder_id: String) -> String {
        let guard = self.inner.lock().unwrap();
        match guard.engine.get_folder_counts(&folder_id) {
            Ok(v) => ok_json(&v),
            Err(e) => err_json(e),
        }
    }

    /// Deletes a folder and its subtree notes/orphan attachments.
    pub fn delete_folder_json(&self, folder_id: String) -> String {
        let guard = self.inner.lock().unwrap();
        match guard.engine.delete_folder(&folder_id) {
            Ok(()) => ok_json(&true),
            Err(e) => err_json(e),
        }
    }

    /// Lists all folders within a book for MoveDialog selection.
    pub fn list_all_folders_json(&self, book_id: String) -> String {
        let guard = self.inner.lock().unwrap();
        match guard.engine.list_all_folders(&book_id) {
            Ok(v) => ok_json(&v),
            Err(e) => err_json(e),
        }
    }

    /// Lists child folders with item counts and up to 3 preview entries.
    pub fn list_folder_cards_json(&self, book_id: String, parent_id: String) -> String {
        let pid = if parent_id.is_empty() { None } else { Some(parent_id.as_str()) };
        let guard = self.inner.lock().unwrap();
        match guard.engine.list_folder_cards(&book_id, pid) {
            Ok(v) => ok_json(&v),
            Err(e) => err_json(e),
        }
    }

    /// Returns the breadcrumb trail from root to `folder_id`.
    pub fn get_folder_breadcrumbs_json(&self, folder_id: String) -> String {
        let guard = self.inner.lock().unwrap();
        match guard.engine.get_folder_breadcrumbs(&folder_id) {
            Ok(v) => ok_json(&v),
            Err(e) => err_json(e),
        }
    }

    /// Creates a new inspiration note and updates the FTS5 index.
    pub fn create_note_json(&self, input_json: String) -> String {
        let input: CreateNoteInput = match serde_json::from_str(&input_json) {
            Ok(v) => v,
            Err(e) => return err_json(format!("invalid create_note input: {e}")),
        };
        let guard = self.inner.lock().unwrap();
        match guard.engine.create_note(input) {
            Ok(v) => ok_json(&v),
            Err(e) => err_json(e),
        }
    }

    /// Updates an existing note's title, body, source URL, or star state.
    pub fn update_note_json(&self, input_json: String) -> String {
        let input: UpdateNoteInput = match serde_json::from_str(&input_json) {
            Ok(v) => v,
            Err(e) => return err_json(format!("invalid update_note input: {e}")),
        };
        let guard = self.inner.lock().unwrap();
        match guard.engine.update_note(input) {
            Ok(v) => ok_json(&v),
            Err(e) => err_json(e),
        }
    }

    /// Moves a note to another book and/or folder.
    pub fn move_note_json(
        &self,
        note_id: String,
        target_book_id: String,
        target_folder_id: String,
    ) -> String {
        let fid = if target_folder_id.is_empty() {
            None
        } else {
            Some(target_folder_id.as_str())
        };
        let guard = self.inner.lock().unwrap();
        match guard.engine.move_note(&note_id, &target_book_id, fid) {
            Ok(()) => ok_json(&true),
            Err(e) => err_json(e),
        }
    }

    /// Deletes a note and cleans up any unreferenced attachment files.
    pub fn delete_note_json(&self, note_id: String) -> String {
        let guard = self.inner.lock().unwrap();
        match guard.engine.delete_note(&note_id) {
            Ok(()) => ok_json(&true),
            Err(e) => err_json(e),
        }
    }

    /// Fetches full note detail including attachments.
    pub fn get_note_json(&self, note_id: String) -> String {
        let guard = self.inner.lock().unwrap();
        match guard.engine.get_note(&note_id) {
            Ok(v) => ok_json(&v),
            Err(e) => err_json(e),
        }
    }

    /// Lists loose notes inside a book/folder sorted by `sort_by`.
    pub fn list_notes_json(&self, book_id: String, folder_id: String, sort_by: String) -> String {
        let fid = if folder_id.is_empty() { None } else { Some(folder_id.as_str()) };
        let guard = self.inner.lock().unwrap();
        match guard.engine.list_notes(&book_id, fid, &sort_by) {
            Ok(v) => ok_json(&v),
            Err(e) => err_json(e),
        }
    }

    /// Lists all cross-book notes that contain images or web clipping URLs.
    pub fn list_media_and_clips_json(&self) -> String {
        let guard = self.inner.lock().unwrap();
        match guard.engine.list_media_and_clips() {
            Ok(v) => ok_json(&v),
            Err(e) => err_json(e),
        }
    }

    /// Returns the count of notes in the virtual Media & Clips view.
    pub fn count_media_and_clips(&self) -> u32 {
        let guard = self.inner.lock().unwrap();
        guard.engine.count_media_and_clips().unwrap_or(0) as u32
    }

    /// Searches notes via FTS5 trigram + short-Chinese LIKE fallback.
    pub fn search_notes_json(&self, query: String, book_id: String, filter: String) -> String {
        let bid = if book_id.is_empty() { None } else { Some(book_id.as_str()) };
        let guard = self.inner.lock().unwrap();
        match guard.engine.search_notes(&query, bid, &filter) {
            Ok(v) => ok_json(&v),
            Err(e) => err_json(e),
        }
    }

    /// Stores a base64-encoded image attachment with SHA256 deduplication.
    pub fn add_attachment_base64_json(
        &self,
        note_id: String,
        orig_name: String,
        mime: String,
        data_base64: String,
        width: u32,
        height: u32,
    ) -> String {
        let bytes = match base64::engine::general_purpose::STANDARD.decode(&data_base64) {
            Ok(b) => b,
            Err(e) => return err_json(format!("invalid base64: {e}")),
        };
        let guard = self.inner.lock().unwrap();
        match guard
            .engine
            .add_attachment(&note_id, &orig_name, &mime, &bytes, width as i64, height as i64)
        {
            Ok(v) => ok_json(&v),
            Err(e) => err_json(e),
        }
    }

    /// Copies a local image file into the note's attachments with SHA256 deduplication.
    pub fn add_attachment_from_file_json(
        &self,
        note_id: String,
        file_path: String,
        mime: String,
    ) -> String {
        let path = Path::new(&file_path);
        let bytes = match std::fs::read(path) {
            Ok(b) => b,
            Err(e) => return err_json(format!("read image file failed: {e}")),
        };
        let orig_name = path
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("image.png")
            .to_string();
        let guard = self.inner.lock().unwrap();
        match guard
            .engine
            .add_attachment(&note_id, &orig_name, &mime, &bytes, 0, 0)
        {
            Ok(v) => ok_json(&v),
            Err(e) => err_json(e),
        }
    }

    /// Deletes an attachment record and removes the backing file if unreferenced.
    pub fn delete_attachment_json(&self, att_id: String) -> String {
        let guard = self.inner.lock().unwrap();
        match guard.engine.delete_attachment(&att_id) {
            Ok(()) => ok_json(&true),
            Err(e) => err_json(e),
        }
    }

    /// Exports the full library or a single book as Markdown + attachments + manifest.
    pub fn export_markdown_json(&self, export_dir: String, book_id: String) -> String {
        let bid = if book_id.is_empty() { None } else { Some(book_id.as_str()) };
        let guard = self.inner.lock().unwrap();
        match guard.engine.export_markdown(Path::new(&export_dir), bid) {
            Ok(v) => ok_json(&v),
            Err(e) => err_json(e),
        }
    }

    /// Imports Markdown notes and attachments with duplicate-ID conflict handling.
    pub fn import_markdown_json(
        &self,
        import_dir: String,
        root_mode: String,
        target_book_id: String,
        conflict_mode: String,
    ) -> String {
        let rmode = match root_mode.as_str() {
            "library" => ImportRootMode::Library,
            "single_book" => ImportRootMode::SingleBook,
            _ => ImportRootMode::Auto,
        };
        let cmode = if conflict_mode == "duplicate_copy" {
            ImportConflictMode::DuplicateCopy
        } else {
            ImportConflictMode::Skip
        };
        let bid = if target_book_id.is_empty() {
            None
        } else {
            Some(target_book_id.as_str())
        };
        let guard = self.inner.lock().unwrap();
        match guard
            .engine
            .import_markdown(Path::new(&import_dir), rmode, bid, cmode)
        {
            Ok(v) => ok_json(&v),
            Err(e) => err_json(e),
        }
    }

    /// Imports a Biluo Writing 2.0 `.pmpx` archive from a local file path.
    pub fn import_pmpx_json(
        &self,
        pmpx_path: String,
        target_book_id: String,
        conflict_mode: String,
    ) -> String {
        let cmode = if conflict_mode == "duplicate_copy" {
            ImportConflictMode::DuplicateCopy
        } else {
            ImportConflictMode::Skip
        };
        let bid = if target_book_id.is_empty() {
            None
        } else {
            Some(target_book_id.as_str())
        };
        let guard = self.inner.lock().unwrap();
        match guard
            .engine
            .import_pmpx_file(Path::new(&pmpx_path), bid, cmode)
        {
            Ok(v) => ok_json(&v),
            Err(e) => err_json(e),
        }
    }

    /// Imports a Biluo Writing 2.0 `.pmpx` archive from base64-encoded bytes (for file picker).
    pub fn import_pmpx_base64_json(
        &self,
        archive_base64: String,
        target_book_id: String,
        conflict_mode: String,
    ) -> String {
        let bytes = match base64::engine::general_purpose::STANDARD.decode(&archive_base64) {
            Ok(b) => b,
            Err(e) => return err_json(format!("无效的压缩包数据: {e}")),
        };
        let cmode = if conflict_mode == "duplicate_copy" {
            ImportConflictMode::DuplicateCopy
        } else {
            ImportConflictMode::Skip
        };
        let bid = if target_book_id.is_empty() {
            None
        } else {
            Some(target_book_id.as_str())
        };
        let guard = self.inner.lock().unwrap();
        match guard.engine.import_pmpx_bytes(&bytes, bid, cmode) {
            Ok(v) => ok_json(&v),
            Err(e) => err_json(e),
        }
    }

    /// Registers or rebinds the global shortcut directly via KDE `org.kde.kglobalaccel` on Linux.
    /// Returns `true` if KDE KGlobalAccel accepted the binding, or `false` on non-KDE platforms.
    pub fn register_native_shortcut(&self, shortcut: String) -> bool {
        let mut guard = self.inner.lock().unwrap();
        guard.shortcut_mgr.register(&shortcut).unwrap_or(false)
    }

    /// Stops the native KDE shortcut listener and unregisters the binding.
    pub fn stop_native_shortcut(&self) {
        let mut guard = self.inner.lock().unwrap();
        guard.shortcut_mgr.stop();
    }

    /// Awaits the next native KDE global shortcut trigger without polling or timers.
    /// Resolves to `true` when triggered, or `false` when stopped.
    pub async fn wait_native_shortcut_event(this: Instance<Self>) -> bool {
        let (notify, shutdown) = this.with(|s| {
            let guard = s.inner.lock().unwrap();
            guard.shortcut_mgr.notifier()
        });
        if shutdown.load(Ordering::Relaxed) {
            return false;
        }
        notify.notified().await;
        !shutdown.load(Ordering::Relaxed)
    }

    /// Simple health-check endpoint returning `{ "ok": true }`.
    pub fn ping(&self) -> String {
        to_json(&serde_json::json!({ "ok": true }))
    }
}
