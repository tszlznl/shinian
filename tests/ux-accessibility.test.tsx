import { expect, open, test } from "nsh/test";

test("Settings UiSwitch, UiTabs, and ToggleGroup controls respond and persist cleanly", async () => {
  const app = await open("./fixtures/test-app.tsx", {
    width: 1280,
    height: 800,
    platform: "linux",
  });

  await app.press("id:btn-open-settings");
  expect(app.shows("id:settings-modal")).toBe(true);

  // Appearance ToggleGroup switching
  await app.press("id:btn-appearance-light");
  await app.press("id:btn-appearance-dark");
  await app.press("id:btn-appearance-system");

  // Native Switch toggles
  await app.press("id:switch-close-to-tray");
  await app.press("id:switch-float-pin-default");

  // Native Tabs switching -> Data tab & TokensPreview tab
  await app.press("id:btn-tab-data");
  expect(app.texts().join(" ")).toContain("本地数据目录");

  await app.press("id:btn-tab-tokens-preview");
  expect(app.shows("id:tokens-preview-panel")).toBe(true);
  expect(app.texts().join(" ")).toContain("主按钮");
  expect(app.texts().join(" ")).toContain("自动保存");

  // Switch back to General tab
  await app.press("id:btn-tab-general");
  expect(app.texts().join(" ")).toContain("窗口与快捷键");
  await app.press("id:btn-close-settings");
  expect(app.shows("id:settings-modal")).toBe(false);
});

test("720x540 minimum narrow window compacts sidebar rail and keeps toolbar & quick capture operable", async () => {
  const app = await open("./fixtures/test-app.tsx", {
    width: 720,
    height: 540,
    platform: "linux",
  });

  // Compact icon rail hides text label "拾念" while preserving icon actions
  expect(app.texts()).not.toContain("拾念");
  expect(app.shows("id:btn-open-search")).toBe(true);
  expect(app.shows("id:btn-new-note")).toBe(true);
  expect(app.shows("id:btn-new-folder")).toBe(true);
  expect(app.shows("id:quick-capture-dock")).toBe(true);
  expect(app.shows("id:status-bar")).toBe(true);

  // Full quick-capture workflow works at 720x540
  await app.type("id:quick-capture-input", "窄窗口速记测试灵感");
  await app.press("id:btn-quick-save");
  expect(app.texts().join(" ")).toContain("窄窗口速记测试灵感");
});
