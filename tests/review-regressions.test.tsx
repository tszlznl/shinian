import { expect, open, test } from "nsh/test";

test("MoveDialog opens and moves a note across books", async () => {
  const app = await open("./fixtures/test-app.tsx", {
    width: 1280,
    height: 800,
    platform: "linux",
  });

  // Create book "目标书目"
  await app.press("id:btn-new-book");
  await app.type("id:input-dialog-value", "目标书目");
  await app.press("id:btn-dialog-confirm");

  // Go back to 全局灵感 and create a note
  await app.press("id:nav-global");
  await app.type("id:quick-capture-input", "待移动的灵感卡片");
  await app.press("id:btn-quick-save");

  // Open DetailDrawer and click move button -> MoveDialog MUST render!
  await app.press("id:note-card-0");
  await app.press("id:btn-drawer-move");
  expect(app.shows("id:move-dialog")).toBe(true);

  // Choose 目标书目 inside move-dialog and confirm
  await app.press("id:move-dialog >> 目标书目");
  await app.press("id:btn-move-confirm");
  expect(app.shows("id:move-dialog")).toBe(false);

  // Switch to 目标书目 and confirm the note moved there
  await app.press("id:sidebar >> 目标书目");
  expect(app.texts().join(" ")).toContain("待移动的灵感卡片");
});

test("DetailDrawer reacts to live updates, flushes edits on direct note switch, and preserves QuickCapture draft", async () => {
  const app = await open("./fixtures/test-app.tsx", {
    width: 1280,
    height: 800,
    platform: "linux",
  });

  // Create two notes
  await app.type("id:quick-capture-input", "第一条灵感正文");
  await app.press("id:btn-quick-save");
  await app.type("id:quick-capture-input", "第二条灵感正文");
  await app.press("id:btn-quick-save");

  // Type an unsaved draft into QuickCaptureDock BEFORE opening drawer
  await app.type("id:quick-capture-input", "未保存的草稿片段");

  // Open note-card-0 (second note, newest first)
  await app.press("id:note-card-0");
  expect(app.shows("id:detail-drawer")).toBe(true);
  expect(app.shows("id:quick-capture-dock")).toBe(false);

  // Toggle star inside DetailDrawer -> star state indicator must update live
  await app.press("id:btn-drawer-star");
  expect(app.shows("id:drawer-starred-badge")).toBe(true);

  // Edit body of note 0 then immediately switch to note-card-1 (without closing drawer)
  await app.type("id:drawer-body-editor", "已修改正文");
  await app.press("id:note-card-1");

  // Note 1 should NOT be starred, and Note 0's edit must have been flushed cleanly to Note 0
  expect(app.shows("id:drawer-starred-badge")).toBe(false);
  expect(app.texts().join(" ")).toContain("已修改正文");

  // Close drawer -> QuickCaptureDock returns WITH the unsaved draft intact
  await app.press("id:btn-close-drawer");
  expect(app.shows("id:quick-capture-dock")).toBe(true);
  await app.press("id:btn-quick-save");
  expect(app.texts().join(" ")).toContain("未保存的草稿片段");
});
