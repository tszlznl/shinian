//! AI-friendly CLI and stdio MCP server for 拾念 (Shinian).
//! Reuses `StoreEngine` directly over the local SQLite WAL + FTS5 database.

use serde_json::{json, Value};
use shinian_native::config::AppConfig;
use shinian_native::store::{CreateNoteInput, Folder, NoteDetail, StoreEngine, UpdateNoteInput};
use std::collections::HashMap;
use std::env;
use std::io::{self, BufRead, Write};
use std::path::PathBuf;

fn resolve_data_dir(custom: Option<String>) -> PathBuf {
    if let Some(dir) = custom {
        return PathBuf::from(dir);
    }
    if let Ok(env_dir) = env::var("SHINIAN_DATA_DIR") {
        let trimmed = env_dir.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed);
        }
    }
    let cfg = AppConfig::load_from(&AppConfig::config_file_path());
    PathBuf::from(cfg.data_dir)
}

fn plain_to_pm_json(plain: &str) -> String {
    let content: Vec<Value> = plain
        .split('\n')
        .map(|line| {
            if line.is_empty() {
                json!({ "type": "paragraph" })
            } else {
                json!({
                    "type": "paragraph",
                    "content": [{ "type": "text", "text": line }]
                })
            }
        })
        .collect();
    let doc = if content.is_empty() {
        json!({ "type": "doc", "content": [{ "type": "paragraph" }] })
    } else {
        json!({ "type": "doc", "content": content })
    };
    doc.to_string()
}

fn derive_title(text: &str) -> String {
    text.lines()
        .map(str::trim)
        .find(|s| !s.is_empty())
        .map(|s| s.chars().take(80).collect::<String>())
        .unwrap_or_else(|| "无标题".to_string())
}

fn build_folder_path_map(folders: &[Folder]) -> HashMap<String, String> {
    let by_id: HashMap<&str, &Folder> = folders.iter().map(|f| (f.id.as_str(), f)).collect();
    let mut out = HashMap::new();
    for f in folders {
        let mut parts = vec![f.name.as_str()];
        let mut cur = f.parent_id.as_deref();
        let mut guard = 0;
        while let Some(pid) = cur {
            guard += 1;
            if guard > 32 {
                break;
            }
            if let Some(parent) = by_id.get(pid) {
                parts.push(parent.name.as_str());
                cur = parent.parent_id.as_deref();
            } else {
                break;
            }
        }
        parts.reverse();
        out.insert(f.id.clone(), parts.join(" > "));
    }
    out
}

fn format_note_context(engine: &StoreEngine, note: &NoteDetail) -> String {
    let book_name = engine
        .list_books()
        .ok()
        .and_then(|bs| bs.into_iter().find(|b| b.id == note.book_id).map(|b| b.name))
        .unwrap_or_else(|| note.book_id.clone());
    let mut path_parts = vec![book_name];
    if let Some(fid) = &note.folder_id {
        if let Ok(crumbs) = engine.get_folder_breadcrumbs(fid) {
            for c in crumbs {
                path_parts.push(c.name);
            }
        }
    }
    let body = if !note.body_md.trim().is_empty() {
        note.body_md.trim()
    } else {
        note.plain_text.trim()
    };
    let mut out = format!("> 位置：{}\n", path_parts.join(" > "));
    if let Some(url) = note.source_url.as_deref().filter(|u| !u.trim().is_empty()) {
        out.push_str(&format!("> 来源：{url}\n"));
    }
    out.push('\n');
    out.push_str(body);
    out.push('\n');
    out
}

fn export_scope_markdown(
    engine: &StoreEngine,
    book_id: &str,
    folder_id: Option<&str>,
) -> Result<String, String> {
    let books = engine.list_books()?;
    let book_name = books
        .iter()
        .find(|b| b.id == book_id)
        .map(|b| b.name.clone())
        .ok_or_else(|| format!("书目不存在: {book_id}"))?;
    let all_folders = engine.list_all_folders(book_id)?;
    let path_map = build_folder_path_map(&all_folders);

    let mut target_folders: Vec<Option<String>> = Vec::new();
    if let Some(fid) = folder_id {
        target_folders.push(Some(fid.to_string()));
        // Collect all descendant folders recursively
        let mut idx = 0;
        while idx < target_folders.len() {
            let cur = target_folders[idx].clone();
            idx += 1;
            for f in &all_folders {
                if f.parent_id == cur && !target_folders.contains(&Some(f.id.clone())) {
                    target_folders.push(Some(f.id.clone()));
                }
            }
        }
    } else {
        target_folders.push(None);
        for f in &all_folders {
            target_folders.push(Some(f.id.clone()));
        }
    }

    let mut out = format!("# {book_name}\n\n");
    for fid_opt in target_folders {
        let notes = engine.list_notes(book_id, fid_opt.as_deref(), "updated_desc")?;
        if notes.is_empty() {
            continue;
        }
        let section_path = match &fid_opt {
            Some(fid) => format!(
                "{book_name} > {}",
                path_map.get(fid).map(String::as_str).unwrap_or(fid)
            ),
            None => book_name.clone(),
        };
        out.push_str(&format!("## {section_path}\n\n"));
        for summary in notes {
            if let Some(detail) = engine.get_note(&summary.id)? {
                let body = if !detail.body_md.trim().is_empty() {
                    detail.body_md.trim()
                } else {
                    detail.plain_text.trim()
                };
                out.push_str(body);
                out.push_str("\n\n---\n\n");
            }
        }
    }
    Ok(out)
}

fn flag_value(args: &[String], name: &str) -> Option<String> {
    let mut i = 0;
    while i < args.len() {
        if args[i] == name && i + 1 < args.len() {
            return Some(args[i + 1].clone());
        }
        if let Some(rest) = args[i].strip_prefix(&format!("{name}=")) {
            return Some(rest.to_string());
        }
        i += 1;
    }
    None
}

fn has_flag(args: &[String], name: &str) -> bool {
    args.iter().any(|a| a == name)
}

fn positional_args(args: &[String]) -> Vec<String> {
    let value_flags = ["--data-dir", "--book", "--folder", "--sort", "--filter", "--text", "--url", "--limit"];
    let mut out = Vec::new();
    let mut i = 0;
    while i < args.len() {
        let a = &args[i];
        if value_flags.contains(&a.as_str()) {
            i += 2;
            continue;
        }
        if a.starts_with("--") {
            i += 1;
            continue;
        }
        out.push(a.clone());
        i += 1;
    }
    out
}

fn print_help() {
    println!(
        "shinian-cli — AI-friendly CLI & MCP server for 拾念 (Shinian)

USAGE:
  shinian-cli [--data-dir <path>] <command> [options]

COMMANDS:
  books                                     List all books (JSON)
  folders [--book <id>]                     List folder tree with full path (JSON)
  list [--book <id>] [--folder <id>]        List notes (JSON)
  search <query> [--book <id>] [--filter all|clips|images]
                                            Full-text search (FTS5 + CJK fallback)
  get <note-id>                             Read full note + breadcrumb + markdown
  add --text <text> [--book <id>] [--folder <id>] [--url <url>]
                                            Create a new inspiration note
  move <note-id> --book <id> [--folder <id>]
                                            Move note to target book/folder
  star <note-id> [--off]                    Star or unstar a note
  context [--book <id>] [--folder <id>]     Export Markdown context for LLMs
  mcp                                       Run stdio MCP server (JSON-RPC 2.0)"
    );
}

fn mcp_tools() -> Value {
    json!([
        {
            "name": "list_books",
            "description": "List all books (inspiration collections) in the local Shinian library.",
            "inputSchema": { "type": "object", "properties": {} }
        },
        {
            "name": "list_folders",
            "description": "List all nested folders in a book with their full path.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "book_id": { "type": "string", "description": "Book ID (defaults to 'global')." }
                }
            }
        },
        {
            "name": "list_notes",
            "description": "List notes inside a book and optional folder.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "book_id": { "type": "string", "description": "Book ID (defaults to 'global')." },
                    "folder_id": { "type": ["string", "null"], "description": "Folder ID, or null for root." },
                    "sort": { "type": "string", "enum": ["updated_desc", "created_desc", "title_asc"] }
                }
            }
        },
        {
            "name": "search_notes",
            "description": "Search notes across books using SQLite FTS5 (and 1-2 char CJK fallback).",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "query": { "type": "string", "description": "Search keyword or phrase." },
                    "book_id": { "type": "string", "description": "Optional book ID scope." },
                    "filter": { "type": "string", "enum": ["all", "clips", "images"] }
                },
                "required": ["query"]
            }
        },
        {
            "name": "get_note",
            "description": "Read a single note's full Markdown, plain text, source URL, and breadcrumb path.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "id": { "type": "string", "description": "Note ID." }
                },
                "required": ["id"]
            }
        },
        {
            "name": "create_note",
            "description": "Create a new writing inspiration note in the local Shinian library.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "text": { "type": "string", "description": "Note body text (plain text or Markdown)." },
                    "book_id": { "type": "string", "description": "Target book ID (defaults to 'global')." },
                    "folder_id": { "type": ["string", "null"], "description": "Optional target folder ID." },
                    "source_url": { "type": ["string", "null"], "description": "Optional source URL." }
                },
                "required": ["text"]
            }
        },
        {
            "name": "move_note",
            "description": "Move a note to another book and/or folder.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "id": { "type": "string", "description": "Note ID." },
                    "book_id": { "type": "string", "description": "Target book ID." },
                    "folder_id": { "type": ["string", "null"], "description": "Target folder ID, or null for root." }
                },
                "required": ["id", "book_id"]
            }
        },
        {
            "name": "set_note_starred",
            "description": "Star or unstar a note.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "id": { "type": "string", "description": "Note ID." },
                    "starred": { "type": "boolean", "description": "Whether the note should be starred." }
                },
                "required": ["id", "starred"]
            }
        },
        {
            "name": "export_context",
            "description": "Export a book or folder subtree as clean Markdown context suitable for LLM prompts.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "book_id": { "type": "string", "description": "Book ID (defaults to 'global')." },
                    "folder_id": { "type": ["string", "null"], "description": "Optional folder ID subtree." }
                }
            }
        }
    ])
}

fn call_mcp_tool(engine: &StoreEngine, name: &str, args: &Value) -> Result<Value, String> {
    match name {
        "list_books" => Ok(json!(engine.list_books()?)),
        "list_folders" => {
            let book_id = args.get("book_id").and_then(Value::as_str).unwrap_or("global");
            let folders = engine.list_all_folders(book_id)?;
            let paths = build_folder_path_map(&folders);
            let enriched: Vec<Value> = folders
                .into_iter()
                .map(|f| {
                    let path = paths.get(&f.id).cloned().unwrap_or_else(|| f.name.clone());
                    json!({ "id": f.id, "bookId": f.book_id, "parentId": f.parent_id, "name": f.name, "path": path })
                })
                .collect();
            Ok(json!(enriched))
        }
        "list_notes" => {
            let book_id = args.get("book_id").and_then(Value::as_str).unwrap_or("global");
            let folder_id = args.get("folder_id").and_then(Value::as_str);
            let sort = args.get("sort").and_then(Value::as_str).unwrap_or("updated_desc");
            Ok(json!(engine.list_notes(book_id, folder_id, sort)?))
        }
        "search_notes" => {
            let query = args.get("query").and_then(Value::as_str).unwrap_or("");
            let book_id = args.get("book_id").and_then(Value::as_str);
            let filter = args.get("filter").and_then(Value::as_str).unwrap_or("all");
            Ok(json!(engine.search_notes(query, book_id, filter)?))
        }
        "get_note" => {
            let id = args.get("id").and_then(Value::as_str).ok_or("missing required param: id")?;
            let note = engine.get_note(id)?.ok_or_else(|| format!("笔记不存在: {id}"))?;
            let context = format_note_context(engine, &note);
            Ok(json!({ "note": note, "contextMarkdown": context }))
        }
        "create_note" => {
            let text = args
                .get("text")
                .and_then(Value::as_str)
                .ok_or("missing required param: text")?;
            let book_id = args.get("book_id").and_then(Value::as_str).unwrap_or("global");
            let folder_id = args.get("folder_id").and_then(Value::as_str).map(String::from);
            let source_url = args.get("source_url").and_then(Value::as_str).map(String::from);
            let note = engine.create_note(CreateNoteInput {
                book_id: book_id.to_string(),
                folder_id,
                title: derive_title(text),
                body_json: plain_to_pm_json(text),
                body_md: text.to_string(),
                plain_text: text.to_string(),
                source_url,
                source_title: None,
            })?;
            Ok(json!(note))
        }
        "move_note" => {
            let id = args.get("id").and_then(Value::as_str).ok_or("missing required param: id")?;
            let book_id = args
                .get("book_id")
                .and_then(Value::as_str)
                .ok_or("missing required param: book_id")?;
            let folder_id = args.get("folder_id").and_then(Value::as_str);
            engine.move_note(id, book_id, folder_id)?;
            Ok(json!({ "ok": true, "id": id, "bookId": book_id, "folderId": folder_id }))
        }
        "set_note_starred" => {
            let id = args.get("id").and_then(Value::as_str).ok_or("missing required param: id")?;
            let starred = args
                .get("starred")
                .and_then(Value::as_bool)
                .ok_or("missing required param: starred")?;
            let note = engine.update_note(UpdateNoteInput {
                id: id.to_string(),
                title: None,
                body_json: None,
                body_md: None,
                plain_text: None,
                source_url: None,
                source_title: None,
                is_starred: Some(starred),
            })?;
            Ok(json!(note))
        }
        "export_context" => {
            let book_id = args.get("book_id").and_then(Value::as_str).unwrap_or("global");
            let folder_id = args.get("folder_id").and_then(Value::as_str);
            let md = export_scope_markdown(engine, book_id, folder_id)?;
            Ok(json!({ "markdown": md }))
        }
        other => Err(format!("Unknown tool: {other}")),
    }
}

fn run_mcp(engine: &StoreEngine) -> Result<(), String> {
    let stdin = io::stdin();
    let stdout = io::stdout();
    let mut out = io::BufWriter::new(stdout.lock());

    for line_res in stdin.lock().lines() {
        let line = line_res.map_err(|e| e.to_string())?;
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let req: Value = match serde_json::from_str(trimmed) {
            Ok(v) => v,
            Err(e) => {
                let err = json!({
                    "jsonrpc": "2.0",
                    "id": Value::Null,
                    "error": { "code": -32700, "message": format!("Parse error: {e}") }
                });
                writeln!(out, "{err}").map_err(|e| e.to_string())?;
                out.flush().map_err(|e| e.to_string())?;
                continue;
            }
        };

        let id = req.get("id").cloned();
        let method = req.get("method").and_then(Value::as_str).unwrap_or("");
        let params = req.get("params").cloned().unwrap_or_else(|| json!({}));

        // Notifications have no id and require no response.
        if id.is_none() {
            continue;
        }
        let req_id = id.unwrap();

        let resp = match method {
            "initialize" => {
                let proto = params
                    .get("protocolVersion")
                    .and_then(Value::as_str)
                    .unwrap_or("2024-11-05");
                json!({
                    "jsonrpc": "2.0",
                    "id": req_id,
                    "result": {
                        "protocolVersion": proto,
                        "capabilities": { "tools": {} },
                        "serverInfo": {
                            "name": "shinian-mcp",
                            "version": env!("CARGO_PKG_VERSION")
                        }
                    }
                })
            }
            "ping" => json!({ "jsonrpc": "2.0", "id": req_id, "result": {} }),
            "tools/list" => json!({
                "jsonrpc": "2.0",
                "id": req_id,
                "result": { "tools": mcp_tools() }
            }),
            "tools/call" => {
                let name = params.get("name").and_then(Value::as_str).unwrap_or("");
                let args = params.get("arguments").cloned().unwrap_or_else(|| json!({}));
                match call_mcp_tool(engine, name, &args) {
                    Ok(val) => {
                        let text = if let Some(md) = val.get("markdown").and_then(Value::as_str) {
                            md.to_string()
                        } else {
                            serde_json::to_string_pretty(&val).unwrap_or_else(|_| val.to_string())
                        };
                        json!({
                            "jsonrpc": "2.0",
                            "id": req_id,
                            "result": {
                                "content": [{ "type": "text", "text": text }],
                                "isError": false
                            }
                        })
                    }
                    Err(e) => json!({
                        "jsonrpc": "2.0",
                        "id": req_id,
                        "result": {
                            "content": [{ "type": "text", "text": e }],
                            "isError": true
                        }
                    }),
                }
            }
            _ => json!({
                "jsonrpc": "2.0",
                "id": req_id,
                "error": { "code": -32601, "message": format!("Method not found: {method}") }
            }),
        };

        writeln!(out, "{resp}").map_err(|e| e.to_string())?;
        out.flush().map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn run() -> Result<(), String> {
    let raw_args: Vec<String> = env::args().skip(1).collect();
    if raw_args.is_empty() || has_flag(&raw_args, "--help") || has_flag(&raw_args, "-h") {
        print_help();
        return Ok(());
    }
    let data_dir = resolve_data_dir(flag_value(&raw_args, "--data-dir"));
    let engine = StoreEngine::open(&data_dir)?;
    let pos = positional_args(&raw_args);
    let cmd = pos.first().map(String::as_str).unwrap_or("");

    match cmd {
        "books" => {
            let val = engine.list_books()?;
            println!("{}", serde_json::to_string_pretty(&val).map_err(|e| e.to_string())?);
        }
        "folders" => {
            let book_id = flag_value(&raw_args, "--book").unwrap_or_else(|| "global".to_string());
            let folders = engine.list_all_folders(&book_id)?;
            let paths = build_folder_path_map(&folders);
            let enriched: Vec<Value> = folders
                .into_iter()
                .map(|f| {
                    let path = paths.get(&f.id).cloned().unwrap_or_else(|| f.name.clone());
                    json!({ "id": f.id, "bookId": f.book_id, "parentId": f.parent_id, "name": f.name, "path": path })
                })
                .collect();
            println!("{}", serde_json::to_string_pretty(&enriched).map_err(|e| e.to_string())?);
        }
        "list" => {
            let book_id = flag_value(&raw_args, "--book").unwrap_or_else(|| "global".to_string());
            let folder_id = flag_value(&raw_args, "--folder");
            let sort = flag_value(&raw_args, "--sort").unwrap_or_else(|| "updated_desc".to_string());
            let notes = engine.list_notes(&book_id, folder_id.as_deref(), &sort)?;
            println!("{}", serde_json::to_string_pretty(&notes).map_err(|e| e.to_string())?);
        }
        "search" => {
            let query = pos.get(1).ok_or("missing query: shinian-cli search <query>")?;
            let book_id = flag_value(&raw_args, "--book");
            let filter = flag_value(&raw_args, "--filter").unwrap_or_else(|| "all".to_string());
            let notes = engine.search_notes(query, book_id.as_deref(), &filter)?;
            println!("{}", serde_json::to_string_pretty(&notes).map_err(|e| e.to_string())?);
        }
        "get" => {
            let id = pos.get(1).ok_or("missing note id: shinian-cli get <note-id>")?;
            let note = engine.get_note(id)?.ok_or_else(|| format!("笔记不存在: {id}"))?;
            let context = format_note_context(&engine, &note);
            println!(
                "{}",
                serde_json::to_string_pretty(&json!({ "note": note, "contextMarkdown": context }))
                    .map_err(|e| e.to_string())?
            );
        }
        "add" => {
            let text = flag_value(&raw_args, "--text").ok_or("missing --text <content>")?;
            let book_id = flag_value(&raw_args, "--book").unwrap_or_else(|| "global".to_string());
            let folder_id = flag_value(&raw_args, "--folder");
            let source_url = flag_value(&raw_args, "--url");
            let note = engine.create_note(CreateNoteInput {
                book_id,
                folder_id,
                title: derive_title(&text),
                body_json: plain_to_pm_json(&text),
                body_md: text.clone(),
                plain_text: text,
                source_url,
                source_title: None,
            })?;
            println!("{}", serde_json::to_string_pretty(&note).map_err(|e| e.to_string())?);
        }
        "move" => {
            let id = pos.get(1).ok_or("missing note id: shinian-cli move <note-id> --book <id>")?;
            let book_id = flag_value(&raw_args, "--book").ok_or("missing --book <id>")?;
            let folder_id = flag_value(&raw_args, "--folder");
            engine.move_note(id, &book_id, folder_id.as_deref())?;
            println!("{}", json!({ "ok": true, "id": id, "bookId": book_id, "folderId": folder_id }));
        }
        "star" => {
            let id = pos.get(1).ok_or("missing note id: shinian-cli star <note-id> [--off]")?;
            let starred = !has_flag(&raw_args, "--off");
            let note = engine.update_note(UpdateNoteInput {
                id: id.clone(),
                title: None,
                body_json: None,
                body_md: None,
                plain_text: None,
                source_url: None,
                source_title: None,
                is_starred: Some(starred),
            })?;
            println!("{}", serde_json::to_string_pretty(&note).map_err(|e| e.to_string())?);
        }
        "context" => {
            let book_id = flag_value(&raw_args, "--book").unwrap_or_else(|| "global".to_string());
            let folder_id = flag_value(&raw_args, "--folder");
            let md = export_scope_markdown(&engine, &book_id, folder_id.as_deref())?;
            print!("{md}");
        }
        "mcp" => run_mcp(&engine)?,
        other => return Err(format!("未知命令: {other}（使用 --help 查看用法）")),
    }
    Ok(())
}

fn main() {
    if let Err(err) = run() {
        eprintln!("error: {err}");
        std::process::exit(1);
    }
}
