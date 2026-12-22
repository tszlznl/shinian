//! Integration tests for Biluo Writing 2.0 (`.pmpx`) import.
use shinian_native::store::{ImportConflictMode, StoreEngine};
use std::io::{Cursor, Write};
use std::path::Path;
use tempfile::tempdir;
use zip::write::SimpleFileOptions;
use zip::ZipWriter;

fn build_sample_pmpx() -> Vec<u8> {
    let mut cursor = Cursor::new(Vec::new());
    {
        let mut zip = ZipWriter::new(&mut cursor);
        let opts = SimpleFileOptions::default();

        zip.start_file("info.json", opts).unwrap();
        zip.write_all(
            br#"{"version":1,"createTime":1797943864450,"desc":"","materialCount":2,"attachmentCount":1,"templates":[]}"#,
        )
        .unwrap();

        // Rich nested document with header, bulletList, orderedList, remark mark, and embedded image span
        zip.start_file("materials/tmp/@设定/人设_100001.pdoc", opts)
            .unwrap();
        zip.write_all(
            serde_json::json!({
                "blocks": [
                    {
                        "type": "paragraph",
                        "id": 0,
                        "offset": -1,
                        "spans": [{ "spanType": "text", "offset": 0, "text": "林砚小传", "marks": {} }],
                        "attributes": { "header": 1 },
                        "inlineAttributes": {}
                    },
                    {
                        "type": "paragraph",
                        "id": 1,
                        "offset": 10,
                        "spans": [{
                            "spanType": "text",
                            "offset": 11,
                            "text": "天生拥有音叉共鸣体质",
                            "marks": { "remark": { "note": "伏笔", "color": "#ff4948", "style": 0 } }
                        }],
                        "attributes": { "bulletList": 0 },
                        "inlineAttributes": {}
                    },
                    {
                        "type": "paragraph",
                        "id": 2,
                        "offset": 30,
                        "spans": [{ "spanType": "text", "offset": 31, "text": "第一章出场", "marks": { "bold": true } }],
                        "attributes": { "orderedList": 0 },
                        "inlineAttributes": {}
                    },
                    {
                        "type": "paragraph",
                        "id": 3,
                        "offset": 50,
                        "spans": [{ "spanType": "image", "src": "attachments/ref.png" }],
                        "attributes": {},
                        "inlineAttributes": {}
                    }
                ],
                "invalidBlocks": []
            })
            .to_string()
            .as_bytes(),
        )
        .unwrap();

        // Path traversal attempt must be ignored safely
        zip.start_file("../escape_999999.pdoc", opts).unwrap();
        zip.write_all(br#"{"blocks":[],"invalidBlocks":[]}"#).unwrap();

        // Valid attachment inside ZIP
        zip.start_file("attachments/ref.png", opts).unwrap();
        zip.write_all(b"\x89PNG\r\n\x1a\nfake-pmpx-image").unwrap();

        zip.finish().unwrap();
    }
    cursor.into_inner()
}

#[test]
fn imports_synthetic_pmpx_with_folders_rich_blocks_attachments_and_idempotency() {
    let dir = tempdir().unwrap();
    let engine = StoreEngine::open(dir.path()).unwrap();
    let book = engine.create_book("笔落迁移").unwrap();
    let bytes = build_sample_pmpx();

    let first = engine
        .import_pmpx_bytes(&bytes, Some(&book.id), ImportConflictMode::Skip)
        .unwrap();
    assert_eq!(first.imported, 1);
    assert_eq!(first.skipped, 0);
    assert_eq!(first.attachments_imported, 1);

    // Verify 3-level nested folder chain: tmp -> @设定 -> 人设
    let all_folders = engine.list_all_folders(&book.id).unwrap();
    assert_eq!(all_folders.len(), 3);
    let leaf = all_folders.iter().find(|f| f.name == "人设").unwrap();
    let crumbs: Vec<String> = engine
        .get_folder_breadcrumbs(&leaf.id)
        .unwrap()
        .into_iter()
        .map(|f| f.name)
        .collect();
    assert_eq!(crumbs, vec!["tmp", "@设定", "人设"]);

    // Verify note title, markdown, ProseMirror JSON, remark note, and attachment
    let notes = engine.list_notes(&book.id, Some(&leaf.id), "updated_desc").unwrap();
    assert_eq!(notes.len(), 1);
    assert_eq!(notes[0].title, "林砚小传");
    assert_eq!(notes[0].attachment_count, 1);

    let detail = engine.get_note(&notes[0].id).unwrap().unwrap();
    assert!(detail.body_md.contains("# 林砚小传"));
    assert!(detail.body_md.contains("- 天生拥有音叉共鸣体质（批注：伏笔）"));
    assert!(detail.body_md.contains("1. **第一章出场**"));
    assert!(detail.body_json.contains("\"type\":\"heading\""));
    assert!(detail.body_json.contains("\"type\":\"bulletList\""));
    assert!(detail.body_json.contains("\"type\":\"orderedList\""));
    assert_eq!(detail.attachments.len(), 1);

    // Re-import with Skip -> idempotent (0 imported, 1 skipped)
    let second = engine
        .import_pmpx_bytes(&bytes, Some(&book.id), ImportConflictMode::Skip)
        .unwrap();
    assert_eq!(second.imported, 0);
    assert_eq!(second.skipped, 1);

    // Re-import with DuplicateCopy -> creates a new copy
    let third = engine
        .import_pmpx_bytes(&bytes, Some(&book.id), ImportConflictMode::DuplicateCopy)
        .unwrap();
    assert_eq!(third.imported, 1);
    assert_eq!(
        engine
            .list_notes(&book.id, Some(&leaf.id), "updated_desc")
            .unwrap()
            .len(),
        2
    );
}

#[test]
fn imports_real_biluo_701_pmpx_file_losslessly_and_idempotently() {
    let Some(real_path_str) = std::env::var_os("SHINIAN_TEST_PMPX") else {
        return;
    };
    let real_path = Path::new(&real_path_str);
    if !real_path.exists() {
        return;
    }

    let dir = tempdir().unwrap();
    let engine = StoreEngine::open(dir.path()).unwrap();
    let book = engine.create_book("笔落设定集").unwrap();

    let first = engine
        .import_pmpx_file(real_path, Some(&book.id), ImportConflictMode::Skip)
        .unwrap();
    assert_eq!(first.imported, 701, "must import all 701 Biluo notes");
    assert_eq!(first.skipped, 0);

    // Verify full nested folder tree was reconstructed cleanly (21 unique folders)
    let folders = engine.list_all_folders(&book.id).unwrap();
    assert_eq!(folders.len(), 21, "expected 21 reconstructed folders");

    // Verify deep 5-level folder path: tmp / 剧情 / @开篇灵感 / 我是大反派
    let deep = folders.iter().find(|f| f.name == "我是大反派").unwrap();
    let crumbs: Vec<String> = engine
        .get_folder_breadcrumbs(&deep.id)
        .unwrap()
        .into_iter()
        .map(|f| f.name)
        .collect();
    assert_eq!(crumbs, vec!["tmp", "剧情", "@开篇灵感", "我是大反派"]);
    let deep_notes = engine
        .list_notes(&book.id, Some(&deep.id), "updated_desc")
        .unwrap();
    assert_eq!(deep_notes.len(), 12);

    // Verify FTS5 search hits imported Biluo notes immediately
    let hits = engine.search_notes("剑道亲和", Some(&book.id), "all").unwrap();
    assert!(!hits.is_empty(), "FTS5 must index imported .pmpx notes");

    // Verify 100% idempotency on second import
    let second = engine
        .import_pmpx_file(real_path, Some(&book.id), ImportConflictMode::Skip)
        .unwrap();
    assert_eq!(second.imported, 0);
    assert_eq!(second.skipped, 701);
}
