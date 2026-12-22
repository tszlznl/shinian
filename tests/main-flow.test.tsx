import { expect, open, test } from "nsh/test";

test("main workbench renders Moeka seal, global inbox, books, folders, quick capture, and drawer", async () => {
  const app = await open("./fixtures/test-app.tsx", {
    width: 1280,
    height: 800,
    platform: "linux",
  });

  // Initial state shows brand seal, 全局灵感, 图片与剪藏, and quick-capture dock
  expect(app.texts()).toContain("拾念");
  expect(app.texts()).toContain("全局灵感");
  expect(app.texts()).toContain("图片与剪藏");
  expect(app.shows("id:quick-capture-dock")).toBe(true);

  // Create a new book "长夜回声"
  await app.press("id:btn-new-book");
  await app.type("id:input-dialog-value", "长夜回声");
  await app.press("id:btn-dialog-confirm");
  expect(app.texts()).toContain("长夜回声");

  // Switch to the new book and create a folder "人物小传"
  await app.press("id:sidebar >> 长夜回声");
  await app.press("id:btn-new-folder");
  await app.type("id:input-dialog-value", "人物小传");
  await app.press("id:btn-dialog-confirm");
  expect(app.texts()).toContain("人物小传");

  // Quick-capture a note with source URL via bottom dock
  await app.type("id:quick-capture-input", "失聪调音师林砚：左耳靠骨传导辨音");
  await app.press("id:btn-quick-save");
  expect(app.texts().join(" ")).toContain("失聪调音师林砚");

  // Click the note card -> right DetailDrawer opens & QuickCaptureDock hides
  await app.press("id:note-card-0");
  expect(app.shows("id:detail-drawer")).toBe(true);
  expect(app.shows("id:quick-capture-dock")).toBe(false);

  // Close drawer -> QuickCaptureDock returns
  await app.press("id:btn-close-drawer");
  expect(app.shows("id:detail-drawer")).toBe(false);
  expect(app.shows("id:quick-capture-dock")).toBe(true);

  // Toggle Grid/List view mode
  await app.press("id:btn-toggle-view");
  expect(app.shows("id:notes-list-view")).toBe(true);
  await app.press("id:btn-toggle-view");
  expect(app.shows("id:notes-grid-view")).toBe(true);

  // Switch to 图片与剪藏 virtual view -> 新建文件夹 hidden
  await app.press("id:nav-media-clips");
  expect(app.shows("id:btn-new-folder")).toBe(false);
});
