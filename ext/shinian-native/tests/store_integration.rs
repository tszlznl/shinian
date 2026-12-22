//! Integration tests for `shinian-native` storage engine (written first under TDD).
use shinian_native::store::{
    BookDeleteMode, CreateNoteInput, ImportConflictMode, ImportRootMode, StoreEngine,
    UpdateNoteInput,
};
use tempfile::tempdir;

#[test]
fn initializes_global_book_and_supports_book_crud_and_ordering() {
    let dir = tempdir().unwrap();
    let engine = StoreEngine::open(dir.path()).unwrap();

    let books = engine.list_books().unwrap();
    assert_eq!(books.len(), 1);
    assert_eq!(books[0].id, "global");
    assert!(books[0].is_system);

    let b1 = engine.create_book("长夜回声").unwrap();
    let b2 = engine.create_book("山海拾遗录").unwrap();
    assert!(!b1.is_system);

    engine.rename_book(&b1.id, "长夜回声·修订").unwrap();
    engine.reorder_books(&[b2.id.clone(), b1.id.clone()]).unwrap();
    let after = engine.list_books().unwrap();
    assert_eq!(after[0].id, "global");
    assert_eq!(after[1].id, b2.id);
    assert_eq!(after[2].name, "长夜回声·修订");

    // System global book cannot be deleted.
    assert!(engine.delete_book("global", BookDeleteMode::MoveToGlobal).is_err());
}

#[test]
fn prevents_folder_cycles_and_computes_breadcrumbs_and_previews() {
    let dir = tempdir().unwrap();
    let engine = StoreEngine::open(dir.path()).unwrap();
    let book = engine.create_book("长夜回声").unwrap();

    let f_root = engine.create_folder(&book.id, None, "场景与氛围").unwrap();
    let f_child = engine
        .create_folder(&book.id, Some(&f_root.id), "雨夜码头")
        .unwrap();
    let f_grand = engine
        .create_folder(&book.id, Some(&f_child.id), "灯塔细节")
        .unwrap();

    // Moving a folder into itself or its descendant must fail.
    assert!(engine.move_folder(&f_root.id, &book.id, Some(&f_root.id)).is_err());
    assert!(engine.move_folder(&f_root.id, &book.id, Some(&f_grand.id)).is_err());

    let crumbs = engine.get_folder_breadcrumbs(&f_grand.id).unwrap();
    let names: Vec<&str> = crumbs.iter().map(|f| f.name.as_str()).collect();
    assert_eq!(names, vec!["场景与氛围", "雨夜码头", "灯塔细节"]);

    // Add 4 notes inside f_root; folder preview caps at 3 items (subfolders first).
    for i in 1..=4 {
        engine
            .create_note(CreateNoteInput {
                book_id: book.id.clone(),
                folder_id: Some(f_root.id.clone()),
                title: format!("灵感 {i}"),
                body_json: "{}".into(),
                body_md: format!("内容 {i}"),
                plain_text: format!("内容 {i}"),
                source_url: None,
                source_title: None,
            })
            .unwrap();
    }
    let cards = engine.list_folder_cards(&book.id, None).unwrap();
    assert_eq!(cards.len(), 1);
    assert_eq!(cards[0].item_count, 5); // 1 subfolder + 4 direct notes
    assert_eq!(cards[0].previews.len(), 3);
    assert_eq!(cards[0].previews[0].kind, "folder");
    assert_eq!(cards[0].previews[0].title, "雨夜码头");
}

#[test]
fn searches_chinese_1_2_and_3_plus_chars_and_filters_media_clips() {
    let dir = tempdir().unwrap();
    let engine = StoreEngine::open(dir.path()).unwrap();
    let book = engine.create_book("长夜回声").unwrap();

    let n1 = engine
        .create_note(CreateNoteInput {
            book_id: book.id.clone(),
            folder_id: None,
            title: "失聪调音师林砚".into(),
            body_json: "{}".into(),
            body_md: "随身带着磨损发亮的黄铜音叉。".into(),
            plain_text: "随身带着磨损发亮的黄铜音叉。".into(),
            source_url: None,
            source_title: None,
        })
        .unwrap();
    let n2 = engine
        .create_note(CreateNoteInput {
            book_id: "global".into(),
            folder_id: None,
            title: "机械表擒纵结构".into(),
            body_json: "{}".into(),
            body_md: "每秒摆动五次。".into(),
            plain_text: "每秒摆动五次。".into(),
            source_url: Some("https://watch-archive.org/1930".into()),
            source_title: Some("Watch Archive".into()),
        })
        .unwrap();

    // 1-char, 2-char (LIKE fallback) and 3+-char (FTS5 trigram) queries all hit.
    assert_eq!(engine.search_notes("砚", None, "all").unwrap().len(), 1);
    assert_eq!(engine.search_notes("林砚", None, "all").unwrap()[0].id, n1.id);
    assert_eq!(engine.search_notes("黄铜音叉", None, "all").unwrap()[0].id, n1.id);

    // Book scope & clips filter
    assert_eq!(engine.search_notes("擒纵", Some(&book.id), "all").unwrap().len(), 0);
    assert_eq!(engine.search_notes("擒纵", None, "clips").unwrap()[0].id, n2.id);

    // Media & clips cross-book virtual view
    let clips = engine.list_media_and_clips().unwrap();
    assert_eq!(clips.len(), 1);
    assert_eq!(clips[0].id, n2.id);

    // Updating note updates FTS index
    engine
        .update_note(UpdateNoteInput {
            id: n1.id.clone(),
            title: Some("林砚·修订".into()),
            body_json: None,
            body_md: Some("改为银质怀表".into()),
            plain_text: Some("改为银质怀表".into()),
            source_url: None,
            source_title: None,
            is_starred: Some(true),
        })
        .unwrap();
    assert_eq!(engine.search_notes("黄铜音叉", None, "all").unwrap().len(), 0);
    assert_eq!(engine.search_notes("银质怀表", None, "all").unwrap()[0].id, n1.id);
}

#[test]
fn deduplicates_attachments_by_sha256_and_cleans_up_orphans_on_delete() {
    let dir = tempdir().unwrap();
    let engine = StoreEngine::open(dir.path()).unwrap();

    let n1 = engine
        .create_note(CreateNoteInput {
            book_id: "global".into(),
            folder_id: None,
            title: "图1".into(),
            body_json: "{}".into(),
            body_md: "".into(),
            plain_text: "".into(),
            source_url: None,
            source_title: None,
        })
        .unwrap();
    let n2 = engine
        .create_note(CreateNoteInput {
            book_id: "global".into(),
            folder_id: None,
            title: "图2".into(),
            body_json: "{}".into(),
            body_md: "".into(),
            plain_text: "".into(),
            source_url: None,
            source_title: None,
        })
        .unwrap();

    let png_bytes = b"\x89PNG\r\n\x1a\nfake-png-content-for-test";
    let a1 = engine
        .add_attachment(&n1.id, "fog.png", "image/png", png_bytes, 1280, 720)
        .unwrap();
    let a2 = engine
        .add_attachment(&n2.id, "fog-copy.png", "image/png", png_bytes, 1280, 720)
        .unwrap();

    // Same bytes -> identical rel_path via SHA256 dedup
    assert_eq!(a1.rel_path, a2.rel_path);
    let abs_path = dir.path().join(&a1.rel_path);
    assert!(abs_path.exists());

    // Reject > 20 MB image
    let huge = vec![0u8; 20 * 1024 * 1024 + 1];
    assert!(engine.add_attachment(&n1.id, "huge.png", "image/png", &huge, 1, 1).is_err());

    // Deleting n1 keeps the shared file because n2 still references it
    engine.delete_note(&n1.id).unwrap();
    assert!(abs_path.exists());

    // Deleting n2 drops refcount to 0 and cleans up the disk file
    engine.delete_note(&n2.id).unwrap();
    assert!(!abs_path.exists());
}

#[test]
fn deletes_non_empty_book_safely_with_move_to_global_or_cascade() {
    let dir = tempdir().unwrap();
    let engine = StoreEngine::open(dir.path()).unwrap();

    let b1 = engine.create_book("书A").unwrap();
    let f1 = engine.create_folder(&b1.id, None, "大纲").unwrap();
    let note_a = engine
        .create_note(CreateNoteInput {
            book_id: b1.id.clone(),
            folder_id: Some(f1.id.clone()),
            title: "保留灵感".into(),
            body_json: "{}".into(),
            body_md: "不能丢".into(),
            plain_text: "不能丢".into(),
            source_url: None,
            source_title: None,
        })
        .unwrap();

    // MoveToGlobal preserves the note in global inbox
    engine.delete_book(&b1.id, BookDeleteMode::MoveToGlobal).unwrap();
    let moved = engine.get_note(&note_a.id).unwrap().unwrap();
    assert_eq!(moved.book_id, "global");
    assert_eq!(moved.folder_id, None);

    // Cascade deletes everything including attachments
    let b2 = engine.create_book("书B").unwrap();
    let note_b = engine
        .create_note(CreateNoteInput {
            book_id: b2.id.clone(),
            folder_id: None,
            title: "彻底删".into(),
            body_json: "{}".into(),
            body_md: "".into(),
            plain_text: "".into(),
            source_url: None,
            source_title: None,
        })
        .unwrap();
    let att = engine
        .add_attachment(&note_b.id, "b.png", "image/png", b"unique-b-bytes", 10, 10)
        .unwrap();
    let abs = dir.path().join(&att.rel_path);
    assert!(abs.exists());

    engine.delete_book(&b2.id, BookDeleteMode::Cascade).unwrap();
    assert!(engine.get_note(&note_b.id).unwrap().is_none());
    assert!(!abs.exists());
}

#[test]
fn exports_and_reimports_markdown_idempotently_with_attachments() {
    let src_dir = tempdir().unwrap();
    let export_dir = tempdir().unwrap();
    let engine = StoreEngine::open(src_dir.path()).unwrap();

    let book = engine.create_book("长夜回声").unwrap();
    let folder = engine.create_folder(&book.id, None, "人物小传").unwrap();
    let note = engine
        .create_note(CreateNoteInput {
            book_id: book.id.clone(),
            folder_id: Some(folder.id.clone()),
            title: "林砚小传".into(),
            body_json: "{}".into(),
            body_md: "左耳靠骨传导辨音。".into(),
            plain_text: "左耳靠骨传导辨音。".into(),
            source_url: Some("https://example.com/ref".into()),
            source_title: Some("参考".into()),
        })
        .unwrap();
    engine
        .add_attachment(&note.id, "ref.png", "image/png", b"img-bytes-123", 100, 80)
        .unwrap();

    let exp = engine.export_markdown(export_dir.path(), None).unwrap();
    assert_eq!(exp.notes_exported, 1);
    assert_eq!(exp.attachments_exported, 1);
    assert!(export_dir.path().join("shinian-export.json").exists());

    // Re-importing into same DB with Skip should skip duplicate ID
    let imp_skip = engine
        .import_markdown(
            export_dir.path(),
            ImportRootMode::Auto,
            None,
            ImportConflictMode::Skip,
        )
        .unwrap();
    assert_eq!(imp_skip.skipped, 1);
    assert_eq!(imp_skip.imported, 0);

    // Importing into a fresh DB restores book, folder, note, source_url, and attachment
    let fresh_dir = tempdir().unwrap();
    let fresh = StoreEngine::open(fresh_dir.path()).unwrap();
    let imp_fresh = fresh
        .import_markdown(
            export_dir.path(),
            ImportRootMode::Auto,
            None,
            ImportConflictMode::Skip,
        )
        .unwrap();
    assert_eq!(imp_fresh.imported, 1);
    let hits = fresh.search_notes("骨传导", None, "all").unwrap();
    assert_eq!(hits.len(), 1);
    assert_eq!(hits[0].source_url.as_deref(), Some("https://example.com/ref"));
    let restored = fresh.get_note(&hits[0].id).unwrap().unwrap();
    assert_eq!(restored.attachments.len(), 1);
    assert!(fresh_dir.path().join(&restored.attachments[0].rel_path).exists());

    // Re-importing with DuplicateCopy creates a new UUID copy
    let imp_copy = fresh
        .import_markdown(
            export_dir.path(),
            ImportRootMode::Auto,
            None,
            ImportConflictMode::DuplicateCopy,
        )
        .unwrap();
    assert_eq!(imp_copy.imported, 1);
    assert_eq!(fresh.search_notes("骨传导", None, "all").unwrap().len(), 2);
}

#[test]
fn empty_query_search_respects_book_scope_and_filter() {
    let dir = tempdir().unwrap();
    let engine = StoreEngine::open(dir.path()).unwrap();
    let book = engine.create_book("书目一").unwrap();
    engine
        .create_note(CreateNoteInput {
            book_id: book.id.clone(),
            folder_id: None,
            title: "书内笔记".into(),
            body_json: "{}".into(),
            body_md: "内容".into(),
            plain_text: "内容".into(),
            source_url: None,
            source_title: None,
        })
        .unwrap();
    engine
        .create_note(CreateNoteInput {
            book_id: "global".into(),
            folder_id: None,
            title: "全局笔记".into(),
            body_json: "{}".into(),
            body_md: "内容".into(),
            plain_text: "内容".into(),
            source_url: None,
            source_title: None,
        })
        .unwrap();

    let scoped = engine.search_notes("", Some(&book.id), "all").unwrap();
    assert_eq!(scoped.len(), 1);
    assert_eq!(scoped[0].title, "书内笔记");
}

#[test]
fn switch_data_dir_refuses_overwrite_on_migrate_copy_and_migrates_cleanly() {
    use shinian_native::ShinianStore;

    let src_dir = tempdir().unwrap();
    let occupied_dir = tempdir().unwrap();
    let empty_target = tempdir().unwrap();

    // Seed occupied_dir with an existing shinian.db
    let _existing = StoreEngine::open(occupied_dir.path()).unwrap();

    // Open ShinianStore at src_dir and create a note + attachment
    let store = ShinianStore::open_at(src_dir.path().to_string_lossy().to_string());
    let created_raw = store.create_note_json(
        serde_json::json!({
            "bookId": "global",
            "folderId": null,
            "title": "迁移测试灵感",
            "bodyJson": "{}",
            "bodyMd": "迁移内容",
            "plainText": "迁移内容",
            "sourceUrl": null,
            "sourceTitle": null
        })
        .to_string(),
    );
    let created: serde_json::Value = serde_json::from_str(&created_raw).unwrap();
    let note_id = created["data"]["id"].as_str().unwrap().to_string();
    let att_raw = store.add_attachment_base64_json(
        note_id.clone(),
        "m.png".into(),
        "image/png".into(),
        "iVBORw0KGgo=".into(),
        1,
        1,
    );
    let att: serde_json::Value = serde_json::from_str(&att_raw).unwrap();
    let rel_path = att["data"]["relPath"].as_str().unwrap().to_string();

    // migrate_copy into occupied_dir MUST fail without overwriting
    let err_raw = store.switch_data_dir(
        occupied_dir.path().to_string_lossy().to_string(),
        "migrate_copy".into(),
    );
    let err_val: serde_json::Value = serde_json::from_str(&err_raw).unwrap();
    assert!(
        err_val.get("error").is_some(),
        "migrate_copy must refuse overwriting existing shinian.db: {err_raw}"
    );

    // migrate_copy into empty_target succeeds and preserves both DB note & attachment file
    let ok_raw = store.switch_data_dir(
        empty_target.path().to_string_lossy().to_string(),
        "migrate_copy".into(),
    );
    let ok_val: serde_json::Value = serde_json::from_str(&ok_raw).unwrap();
    assert!(ok_val["ok"].as_bool().unwrap_or(false), "migrate_copy failed: {ok_raw}");
    assert!(empty_target.path().join("shinian.db").exists());
    assert!(empty_target.path().join(&rel_path).exists());

    let fetched_raw = store.get_note_json(note_id);
    let fetched: serde_json::Value = serde_json::from_str(&fetched_raw).unwrap();
    assert_eq!(fetched["data"]["title"].as_str(), Some("迁移测试灵感"));
}

#[test]
fn clears_source_url_and_source_title_with_json_null() {
    use shinian_native::ShinianStore;

    let dir = tempdir().unwrap();
    let store = ShinianStore::open_at(dir.path().to_string_lossy().to_string());
    let created_raw = store.create_note_json(
        serde_json::json!({
            "bookId": "global",
            "folderId": null,
            "title": "网页摘录",
            "bodyJson": "{}",
            "bodyMd": "正文",
            "plainText": "正文",
            "sourceUrl": "https://example.com/article",
            "sourceTitle": "示例文章"
        })
        .to_string(),
    );
    let created: serde_json::Value = serde_json::from_str(&created_raw).unwrap();
    let id = created["data"]["id"].as_str().unwrap().to_string();
    assert_eq!(created["data"]["sourceUrl"].as_str(), Some("https://example.com/article"));

    // Explicit JSON null must clear sourceUrl & sourceTitle
    let updated_raw = store.update_note_json(
        serde_json::json!({
            "id": id,
            "sourceUrl": null,
            "sourceTitle": null
        })
        .to_string(),
    );
    let updated: serde_json::Value = serde_json::from_str(&updated_raw).unwrap();
    assert!(
        updated["data"]["sourceUrl"].is_null(),
        "sourceUrl should be cleared on null, got: {updated_raw}"
    );
    assert!(
        updated["data"]["sourceTitle"].is_null(),
        "sourceTitle should be cleared on null, got: {updated_raw}"
    );
}

#[test]
fn import_markdown_blocks_path_traversal_attachments() {
    let vault_dir = tempdir().unwrap();
    let import_dir = tempdir().unwrap();
    let secret_dir = tempdir().unwrap();

    // Place a secret file outside import_dir
    let secret_file = secret_dir.path().join("secret.png");
    std::fs::write(&secret_file, b"top-secret-bytes").unwrap();

    // Write a malicious markdown file referencing both an absolute path and a relative ../ traversal
    let abs_ref = secret_file.to_string_lossy().to_string();
    let md = format!(
        "# 恶意测试\n\n<!-- shinian-attachments -->\n![abs]({abs_ref})\n![rel](../{}/secret.png)\n",
        secret_dir.path().file_name().unwrap().to_string_lossy()
    );
    std::fs::write(import_dir.path().join("evil.md"), md).unwrap();

    let engine = StoreEngine::open(vault_dir.path()).unwrap();
    let res = engine
        .import_markdown(
            import_dir.path(),
            ImportRootMode::SingleBook,
            Some("global"),
            ImportConflictMode::Skip,
        )
        .unwrap();
    assert_eq!(res.imported, 1);
    assert_eq!(
        res.attachments_imported, 0,
        "import_markdown must reject attachment paths escaping import_dir"
    );
}



