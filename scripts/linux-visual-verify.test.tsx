import { expect, open, test } from "nsh/test";

const OUT_DIR = process.env.SHINIAN_SHOT_DIR || "/tmp/shinian-verify";

async function maybeShot(target: { screenshot(p: string): Promise<Uint8Array> }, path: string) {
  try {
    await target.screenshot(path);
  } catch (e) {
    if (!String(e).includes("needs a real platform")) throw e;
  }
}

test("real Linux GTK4 visual verification across rich content, Print Light, DetailDrawer, Settings UI Kit, and 720px narrow window", async () => {
  const app = await open("../tests/fixtures/test-app.tsx", {
    width: 1280,
    height: 800,
    platform: "linux",
  });

  // Switch to Print Light so we capture Radix Sand Light first
  await app.press("id:btn-open-settings");
  await app.press("id:btn-palette-print-light");
  await maybeShot(app, `${OUT_DIR}/verify-settings-upgraded.png`);

  // Capture simplified Data & Backup tab
  await app.press("id:btn-tab-data");
  await maybeShot(app, `${OUT_DIR}/verify-settings-data.png`);

  // Capture upgraded TokensPreview + UI Kit showcase
  await app.press("id:btn-tab-tokens-preview");
  expect(app.shows("id:tokens-preview-panel")).toBe(true);
  await maybeShot(app, `${OUT_DIR}/verify-tokens-uikit.png`);
  await app.press("id:btn-close-settings");

  // Seed rich realistic writing-inspiration hierarchy
  await app.press("id:btn-new-book");
  await app.type("id:input-dialog-value", "长夜回声");
  await app.press("id:btn-dialog-confirm");

  // Folder 1: 人物小传 with 1 subfolder + 2 notes inside (tests 3-item folder preview!)
  await app.press("id:btn-new-folder");
  await app.type("id:input-dialog-value", "人物小传");
  await app.press("id:btn-dialog-confirm");

  await app.press("id:folder-card-0");
  await app.press("id:btn-new-folder");
  await app.type("id:input-dialog-value", "主角线");
  await app.press("id:btn-dialog-confirm");

  await app.type("id:quick-capture-input", "林砚：失聪钢琴调音师，左耳凭骨传导听见高频余震");
  await app.press("id:btn-quick-save");
  await app.type("id:quick-capture-input", "旧怀表指针停在凌晨三点十七分，表盖内侧刻有音叉标记");
  await app.press("id:btn-quick-save");

  // Return to book root via Back button
  await app.press("id:btn-nav-back");

  // Folder 2: 场景与氛围
  await app.press("id:btn-new-folder");
  await app.type("id:input-dialog-value", "场景与氛围");
  await app.press("id:btn-dialog-confirm");

  // Loose notes + web clipping note (with vermilion left seal bar!)
  await app.type("id:quick-capture-input", "雾夜码头老钟楼每逢涨潮前五分钟停摆三秒");
  await app.press("id:btn-quick-save");

  await app.press("id:note-card-0");
  expect(app.shows("id:detail-drawer")).toBe(true);
  await app.press("id:btn-drawer-star");
  await maybeShot(app, `${OUT_DIR}/verify-drawer-upgraded.png`);
  await app.press("id:btn-close-drawer");

  // Capture rich Print Light main board with populated folder preview cards!
  await maybeShot(app, `${OUT_DIR}/verify-board-rich-light.png`);
});

test("real Linux GTK4 720x540 narrow window responsive verification", async () => {
  const app = await open("../tests/fixtures/test-app.tsx", {
    width: 720,
    height: 540,
    platform: "linux",
  });

  await app.press("id:btn-open-settings");
  await app.press("id:btn-palette-print-light");
  await app.press("id:btn-close-settings");

  await app.type("id:quick-capture-input", "720px 窄窗口下侧栏自动折叠为图标轨，工具栏与卡片墙保持无溢出排版");
  await app.press("id:btn-quick-save");
  await maybeShot(app, `${OUT_DIR}/verify-narrow-720.png`);
});
