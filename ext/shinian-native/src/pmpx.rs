//! Biluo Writing 2.0 (笔落写作 2.0) `.pmpx` archive importer.
//!
//! Archive format (verified against real Biluo 2.0 exports):
//! - `info.json`: `{ version, createTime, desc, materialCount, attachmentCount, templates }`
//! - `materials/<folder_chain...>/<leaf_folder>_<numeric_id>.pdoc`: UTF-8 JSON document
//!   `{ blocks: [{ type, id, offset, spans: [{ spanType, offset, text, marks }], attributes, inlineAttributes }], invalidBlocks }`
//! - Optional `attachments/...` image files when `attachmentCount > 0`.

use crate::store::{ImportConflictMode, ImportResult, StoreEngine};
use chrono::Utc;
use rusqlite::params;
use serde::Deserialize;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::fs::File;
use std::io::{Cursor, Read, Seek};
use std::path::Path;
use uuid::Uuid;
use zip::ZipArchive;

const MAX_PDOC_BYTES: u64 = 16 * 1024 * 1024;
const MAX_ZIP_IMAGE_BYTES: u64 = 20 * 1024 * 1024;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PmpxInfo {
    #[serde(default)]
    create_time: Option<i64>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PdocFile {
    #[serde(default)]
    blocks: Vec<PdocBlock>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PdocBlock {
    #[serde(rename = "type", default)]
    block_type: String,
    #[serde(default)]
    spans: Vec<PdocSpan>,
    #[serde(default)]
    attributes: serde_json::Map<String, Value>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PdocSpan {
    #[serde(default)]
    span_type: String,
    #[serde(default)]
    text: String,
    #[serde(default)]
    marks: serde_json::Map<String, Value>,
    #[serde(default)]
    src: Option<String>,
    #[serde(default)]
    url: Option<String>,
    #[serde(default)]
    path: Option<String>,
}

struct ConvertedDoc {
    title: String,
    body_json: String,
    body_md: String,
    plain_text: String,
    image_refs: Vec<String>,
}

impl StoreEngine {
    /// Imports a Biluo 2.0 `.pmpx` archive from disk into `target_book_id` (default `"global"`).
    pub fn import_pmpx_file(
        &self,
        pmpx_path: &Path,
        target_book_id: Option<&str>,
        conflict_mode: ImportConflictMode,
    ) -> Result<ImportResult, String> {
        let file = File::open(pmpx_path)
            .map_err(|e| format!("无法打开笔落文件 {}: {e}", pmpx_path.display()))?;
        self.import_pmpx_reader(file, target_book_id, conflict_mode)
    }

    /// Imports a Biluo 2.0 `.pmpx` archive from in-memory bytes (e.g., native file picker).
    pub fn import_pmpx_bytes(
        &self,
        bytes: &[u8],
        target_book_id: Option<&str>,
        conflict_mode: ImportConflictMode,
    ) -> Result<ImportResult, String> {
        self.import_pmpx_reader(Cursor::new(bytes), target_book_id, conflict_mode)
    }

    fn import_pmpx_reader<R: Read + Seek>(
        &self,
        reader: R,
        target_book_id: Option<&str>,
        conflict_mode: ImportConflictMode,
    ) -> Result<ImportResult, String> {
        let mut archive =
            ZipArchive::new(reader).map_err(|e| format!("无法解析 .pmpx 压缩包: {e}"))?;

        let book_id = target_book_id
            .filter(|s| !s.trim().is_empty())
            .unwrap_or("global")
            .to_string();

        // Verify target book exists
        let book_exists: bool = self
            .conn
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM books WHERE id = ?1)",
                params![book_id],
                |r| r.get::<_, i64>(0),
            )
            .map(|v| v != 0)
            .map_err(|e| e.to_string())?;
        if !book_exists {
            return Err(format!("目标书目不存在: {book_id}"));
        }

        // Read optional info.json for default creation timestamp
        let default_ts = archive
            .by_name("info.json")
            .ok()
            .and_then(|f| {
                let mut s = String::new();
                f.take(1024 * 1024).read_to_string(&mut s).ok()?;
                serde_json::from_str::<PmpxInfo>(&s).ok()
            })
            .and_then(|i| i.create_time)
            .unwrap_or_else(|| Utc::now().timestamp_millis());

        // Collect all safe .pdoc entries and index available archive attachments
        let mut pdoc_names: Vec<String> = Vec::new();
        let mut attachment_index: HashMap<String, String> = HashMap::new();
        for idx in 0..archive.len() {
            let entry = archive.by_index(idx).map_err(|e| e.to_string())?;
            if entry.is_dir() {
                continue;
            }
            let raw_name = entry.name().replace('\\', "/");
            if !is_safe_zip_path(&raw_name) {
                continue;
            }
            if raw_name.ends_with(".pdoc") {
                pdoc_names.push(raw_name);
            } else if raw_name.starts_with("attachments/") {
                if let Some(fname) = Path::new(&raw_name).file_name().and_then(|s| s.to_str()) {
                    attachment_index.insert(fname.to_string(), raw_name.clone());
                }
                attachment_index.insert(raw_name.clone(), raw_name);
            }
        }
        pdoc_names.sort();

        if pdoc_names.is_empty() {
            return Err("压缩包内未找到有效的笔落 .pdoc 设定文件".to_string());
        }

        // Parse every .pdoc before starting the SQLite transaction
        struct PreparedNote {
            source_id: String,
            folder_chain: Vec<String>,
            doc: ConvertedDoc,
            timestamp: i64,
        }

        let mut prepared: Vec<PreparedNote> = Vec::with_capacity(pdoc_names.len());
        let mut needed_zip_attachments: HashSet<String> = HashSet::new();

        for (seq, entry_name) in pdoc_names.iter().enumerate() {
            let entry = archive
                .by_name(entry_name)
                .map_err(|e| format!("读取 {entry_name} 失败: {e}"))?;
            if entry.size() > MAX_PDOC_BYTES {
                continue;
            }
            let mut text = String::new();
            entry
                .take(MAX_PDOC_BYTES)
                .read_to_string(&mut text)
                .map_err(|e| format!("解码 {entry_name} 失败: {e}"))?;

            let pdoc: PdocFile = serde_json::from_str(&text)
                .map_err(|e| format!("解析 {entry_name} JSON 失败: {e}"))?;

            let (folder_chain, source_id, title_fallback) = parse_pmpx_entry_path(entry_name);
            let doc = convert_pdoc(&pdoc, title_fallback.as_deref());
            for r in &doc.image_refs {
                if let Some(zip_path) = resolve_zip_attachment(r, &attachment_index) {
                    needed_zip_attachments.insert(zip_path);
                }
            }

            // Preserve deterministic descending ordering across entries
            let ts = default_ts.saturating_sub((pdoc_names.len() - seq) as i64);
            prepared.push(PreparedNote {
                source_id,
                folder_chain,
                doc,
                timestamp: ts,
            });
        }

        // Read referenced binary attachments from ZIP into memory (capped at 20 MB each)
        let mut zip_blobs: HashMap<String, Vec<u8>> = HashMap::new();
        for zip_path in needed_zip_attachments {
            if let Ok(entry) = archive.by_name(&zip_path) {
                if entry.size() <= MAX_ZIP_IMAGE_BYTES {
                    let mut buf = Vec::new();
                    if entry
                        .take(MAX_ZIP_IMAGE_BYTES + 1)
                        .read_to_end(&mut buf)
                        .is_ok()
                        && (buf.len() as u64) <= MAX_ZIP_IMAGE_BYTES
                    {
                        zip_blobs.insert(zip_path, buf);
                    }
                }
            }
        }

        // Batch-insert folders & notes inside a single SQLite transaction for fast 700+ imports
        self.conn
            .execute_batch("BEGIN IMMEDIATE;")
            .map_err(|e| format!("无法开启导入事务: {e}"))?;

        let result = (|| -> Result<ImportResult, String> {
            let mut folder_cache: HashMap<(Option<String>, String), String> = HashMap::new();
            let mut imported = 0usize;
            let mut skipped = 0usize;
            let mut attachments_imported = 0usize;

            for item in prepared {
                let exists: bool = self
                    .conn
                    .query_row(
                        "SELECT EXISTS(SELECT 1 FROM notes WHERE id = ?1)",
                        params![item.source_id],
                        |r| r.get::<_, i64>(0),
                    )
                    .map(|v| v != 0)
                    .map_err(|e| e.to_string())?;

                let final_id = if exists {
                    match conflict_mode {
                        ImportConflictMode::Skip => {
                            skipped += 1;
                            continue;
                        }
                        ImportConflictMode::DuplicateCopy => Uuid::new_v4().to_string(),
                    }
                } else {
                    item.source_id
                };

                let mut cur_parent: Option<String> = None;
                for seg in &item.folder_chain {
                    let key = (cur_parent.clone(), seg.clone());
                    let fid = if let Some(cached) = folder_cache.get(&key) {
                        cached.clone()
                    } else {
                        let ensured = self.ensure_folder(&book_id, cur_parent.as_deref(), seg)?;
                        folder_cache.insert(key, ensured.clone());
                        ensured
                    };
                    cur_parent = Some(fid);
                }

                self.conn
                    .execute(
                        "INSERT INTO notes (id, book_id, folder_id, title, body_json, body_md, plain_text, source_url, source_title, is_starred, created_at, updated_at)
                         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, NULL, NULL, 0, ?8, ?9)",
                        params![
                            final_id,
                            book_id,
                            cur_parent,
                            item.doc.title,
                            item.doc.body_json,
                            item.doc.body_md,
                            item.doc.plain_text,
                            item.timestamp,
                            item.timestamp,
                        ],
                    )
                    .map_err(|e| format!("写入灵感失败: {e}"))?;

                for img_ref in &item.doc.image_refs {
                    if let Some(zip_path) = resolve_zip_attachment(img_ref, &attachment_index) {
                        if let Some(bytes) = zip_blobs.get(&zip_path) {
                            let orig = Path::new(&zip_path)
                                .file_name()
                                .and_then(|s| s.to_str())
                                .unwrap_or("image.png");
                            let mime = guess_mime_by_name(orig);
                            if self
                                .add_attachment(&final_id, orig, mime, bytes, 0, 0)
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
        })();

        match result {
            Ok(res) => {
                self.conn
                    .execute_batch("COMMIT;")
                    .map_err(|e| format!("提交导入事务失败: {e}"))?;
                Ok(res)
            }
            Err(err) => {
                let _ = self.conn.execute_batch("ROLLBACK;");
                Err(err)
            }
        }
    }
}

fn is_safe_zip_path(path: &str) -> bool {
    if path.is_empty() || path.starts_with('/') {
        return false;
    }
    !path.split('/').any(|seg| seg == ".." || seg.contains('\0'))
}

/// Parses `materials/<d1>/<d2>/<leaf>_<digits>.pdoc` into:
/// - folder chain: `["d1", "d2", "leaf"]`
/// - stable ID: `"pmpx-<digits>"`
/// - optional fallback title when filename has no `_<digits>` suffix.
fn parse_pmpx_entry_path(entry_name: &str) -> (Vec<String>, String, Option<String>) {
    let stripped = entry_name
        .strip_prefix("materials/")
        .unwrap_or(entry_name);
    let parts: Vec<&str> = stripped.split('/').filter(|s| !s.is_empty()).collect();
    let Some((file_part, dir_parts)) = parts.split_last() else {
        let hash = sha256_short(entry_name);
        return (Vec::new(), format!("pmpx-{hash}"), None);
    };

    let stem = file_part.strip_suffix(".pdoc").unwrap_or(file_part);
    let mut folders: Vec<String> = dir_parts.iter().map(|s| s.trim().to_string()).filter(|s| !s.is_empty()).collect();

    if let Some((prefix, digits)) = stem.rsplit_once('_') {
        let pref = prefix.trim();
        if !pref.is_empty() && digits.len() >= 4 && digits.chars().all(|c| c.is_ascii_digit()) {
            folders.push(pref.to_string());
            return (folders, format!("pmpx-{digits}"), None);
        }
    }

    let hash = sha256_short(entry_name);
    let title_fallback = if stem.trim().is_empty() {
        None
    } else {
        Some(stem.trim().to_string())
    };
    (folders, format!("pmpx-{hash}"), title_fallback)
}

fn sha256_short(input: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(input.as_bytes());
    let digest = hasher.finalize();
    let hex: String = digest.iter().take(8).map(|b| format!("{b:02x}")).collect();
    hex
}

fn resolve_zip_attachment(raw: &str, index: &HashMap<String, String>) -> Option<String> {
    let cleaned = raw.trim().replace('\\', "/");
    let stripped = cleaned.trim_start_matches("./").trim_start_matches('/');
    if let Some(found) = index.get(stripped) {
        return Some(found.clone());
    }
    if let Some(fname) = Path::new(stripped).file_name().and_then(|s| s.to_str()) {
        if let Some(found) = index.get(fname) {
            return Some(found.clone());
        }
    }
    None
}

fn guess_mime_by_name(name: &str) -> &'static str {
    match Path::new(name)
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| s.to_ascii_lowercase())
        .as_deref()
    {
        Some("jpg") | Some("jpeg") => "image/jpeg",
        Some("webp") => "image/webp",
        Some("gif") => "image/gif",
        Some("svg") => "image/svg+xml",
        Some("bmp") => "image/bmp",
        _ => "image/png",
    }
}

fn convert_pdoc(pdoc: &PdocFile, title_fallback: Option<&str>) -> ConvertedDoc {
    let mut md_lines: Vec<String> = Vec::new();
    let mut plain_lines: Vec<String> = Vec::new();
    let mut doc_nodes: Vec<Value> = Vec::new();
    let mut image_refs: Vec<String> = Vec::new();
    let mut explicit_header_title: Option<String> = None;

    // Pending list grouping for valid ProseMirror bulletList / orderedList nodes
    let mut pending_list_kind: Option<&'static str> = None;
    let mut pending_list_items: Vec<Value> = Vec::new();

    let flush_list = |kind: &mut Option<&'static str>,
                      items: &mut Vec<Value>,
                      nodes: &mut Vec<Value>| {
        if let Some(list_type) = kind.take() {
            if !items.is_empty() {
                nodes.push(json!({
                    "type": list_type,
                    "content": std::mem::take(items),
                }));
            }
        }
    };

    for block in &pdoc.blocks {
        let mut span_md = String::new();
        let mut span_plain = String::new();
        let mut inline_nodes: Vec<Value> = Vec::new();

        for sp in &block.spans {
            // Handle image spans defensively (when attachmentCount > 0)
            if sp.span_type.eq_ignore_ascii_case("image") {
                if let Some(img) = sp
                    .src
                    .as_deref()
                    .or(sp.path.as_deref())
                    .or(sp.url.as_deref())
                {
                    image_refs.push(img.to_string());
                }
                continue;
            }

            if sp.text.is_empty() {
                continue;
            }

            let mut md_chunk = sp.text.clone();
            let mut plain_chunk = sp.text.clone();
            let mut pm_marks: Vec<Value> = Vec::new();

            if sp.marks.get("bold").and_then(|v| v.as_bool()).unwrap_or(false) {
                md_chunk = format!("**{md_chunk}**");
                pm_marks.push(json!({ "type": "bold" }));
            }
            if sp.marks.get("italic").and_then(|v| v.as_bool()).unwrap_or(false) {
                md_chunk = format!("*{md_chunk}*");
                pm_marks.push(json!({ "type": "italic" }));
            }
            if sp.marks.get("underline").and_then(|v| v.as_bool()).unwrap_or(false) {
                pm_marks.push(json!({ "type": "underline" }));
            }
            if sp
                .marks
                .get("strike")
                .or_else(|| sp.marks.get("strikethrough"))
                .and_then(|v| v.as_bool())
                .unwrap_or(false)
            {
                md_chunk = format!("~~{md_chunk}~~");
                pm_marks.push(json!({ "type": "strike" }));
            }
            if let Some(color) = sp.marks.get("color").and_then(|v| v.as_str()) {
                if !color.trim().is_empty() {
                    pm_marks.push(json!({ "type": "textStyle", "attrs": { "color": color } }));
                }
            }
            if let Some(remark) = sp.marks.get("remark").and_then(|v| v.as_object()) {
                if let Some(color) = remark.get("color").and_then(|v| v.as_str()) {
                    if !color.trim().is_empty() {
                        pm_marks.push(json!({ "type": "textStyle", "attrs": { "color": color } }));
                    }
                }
                if let Some(note) = remark.get("note").and_then(|v| v.as_str()) {
                    let trimmed = note.trim();
                    if !trimmed.is_empty() {
                        md_chunk.push_str(&format!("（批注：{trimmed}）"));
                        plain_chunk.push_str(&format!("（批注：{trimmed}）"));
                    }
                }
            }

            if pm_marks.is_empty() {
                inline_nodes.push(json!({ "type": "text", "text": plain_chunk }));
            } else {
                inline_nodes.push(json!({
                    "type": "text",
                    "text": plain_chunk,
                    "marks": pm_marks,
                }));
            }

            span_md.push_str(&md_chunk);
            span_plain.push_str(&plain_chunk);
        }

        // Check block-level image attribute defensively
        if block.block_type.eq_ignore_ascii_case("image") {
            if let Some(img) = block
                .attributes
                .get("src")
                .or_else(|| block.attributes.get("path"))
                .or_else(|| block.attributes.get("url"))
                .and_then(|v| v.as_str())
            {
                image_refs.push(img.to_string());
            }
            continue;
        }

        let trimmed_plain = span_plain.trim();

        if let Some(level_val) = block.attributes.get("header").and_then(|v| v.as_u64()) {
            flush_list(&mut pending_list_kind, &mut pending_list_items, &mut doc_nodes);
            let level = level_val.clamp(1, 6);
            if explicit_header_title.is_none() && !trimmed_plain.is_empty() {
                explicit_header_title = Some(trimmed_plain.to_string());
            }
            md_lines.push(format!("{} {}", "#".repeat(level as usize), span_md));
            plain_lines.push(span_plain);
            let mut node = json!({ "type": "heading", "attrs": { "level": level } });
            if !inline_nodes.is_empty() {
                node["content"] = Value::Array(inline_nodes);
            }
            doc_nodes.push(node);
        } else if let Some(indent) = block.attributes.get("bulletList").and_then(|v| v.as_u64()) {
            if pending_list_kind != Some("bulletList") {
                flush_list(&mut pending_list_kind, &mut pending_list_items, &mut doc_nodes);
                pending_list_kind = Some("bulletList");
            }
            let pad = "  ".repeat((indent as usize).min(4));
            md_lines.push(format!("{pad}- {span_md}"));
            plain_lines.push(span_plain);
            let para = if inline_nodes.is_empty() {
                json!({ "type": "paragraph" })
            } else {
                json!({ "type": "paragraph", "content": inline_nodes })
            };
            pending_list_items.push(json!({ "type": "listItem", "content": [para] }));
        } else if let Some(indent) = block.attributes.get("orderedList").and_then(|v| v.as_u64()) {
            if pending_list_kind != Some("orderedList") {
                flush_list(&mut pending_list_kind, &mut pending_list_items, &mut doc_nodes);
                pending_list_kind = Some("orderedList");
            }
            let pad = "  ".repeat((indent as usize).min(4));
            md_lines.push(format!("{pad}1. {span_md}"));
            plain_lines.push(span_plain);
            let para = if inline_nodes.is_empty() {
                json!({ "type": "paragraph" })
            } else {
                json!({ "type": "paragraph", "content": inline_nodes })
            };
            pending_list_items.push(json!({ "type": "listItem", "content": [para] }));
        } else if block.attributes.contains_key("blockquote") || block.attributes.contains_key("quote") {
            flush_list(&mut pending_list_kind, &mut pending_list_items, &mut doc_nodes);
            md_lines.push(format!("> {span_md}"));
            plain_lines.push(span_plain);
            let para = if inline_nodes.is_empty() {
                json!({ "type": "paragraph" })
            } else {
                json!({ "type": "paragraph", "content": inline_nodes })
            };
            doc_nodes.push(json!({ "type": "blockquote", "content": [para] }));
        } else {
            flush_list(&mut pending_list_kind, &mut pending_list_items, &mut doc_nodes);
            md_lines.push(span_md);
            plain_lines.push(span_plain);
            if inline_nodes.is_empty() {
                doc_nodes.push(json!({ "type": "paragraph" }));
            } else {
                doc_nodes.push(json!({ "type": "paragraph", "content": inline_nodes }));
            }
        }
    }

    flush_list(&mut pending_list_kind, &mut pending_list_items, &mut doc_nodes);
    if doc_nodes.is_empty() {
        doc_nodes.push(json!({ "type": "paragraph" }));
    }

    let plain_text = plain_lines.join("\n").trim().to_string();
    let body_md = md_lines.join("\n").trim().to_string();
    let body_json = json!({
        "type": "doc",
        "content": doc_nodes,
    })
    .to_string();

    let title = explicit_header_title
        .or_else(|| {
            plain_text
                .lines()
                .map(str::trim)
                .find(|l| !l.is_empty())
                .map(|line| truncate_chars(line, 48))
        })
        .or_else(|| title_fallback.map(|s| s.to_string()))
        .unwrap_or_else(|| "无标题".to_string());

    ConvertedDoc {
        title,
        body_json,
        body_md,
        plain_text,
        image_refs,
    }
}

fn truncate_chars(s: &str, max_chars: usize) -> String {
    let mut out = String::new();
    for (idx, ch) in s.chars().enumerate() {
        if idx >= max_chars {
            out.push('…');
            break;
        }
        out.push(ch);
    }
    out
}
