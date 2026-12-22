import { expect, open, test } from "nsh/test";

test("cross-book FTS5 search overlay, settings theme switcher, and floating capture toggle work", async () => {
  const app = await open("./fixtures/test-app.tsx", {
    width: 1280,
    height: 800,
    platform: "linux",
  });

  // Seed a note via quick capture
  await app.type("id:quick-capture-input", "黄铜音叉在雾夜码头发出共振");
  await app.press("id:btn-quick-save");

  // Open cross-book search overlay and search 2-char Chinese "音叉"
  await app.press("id:btn-open-search");
  expect(app.shows("id:search-overlay")).toBe(true);
  await app.type("id:search-overlay-input", "音叉");
  expect(app.texts().join(" ")).toContain("黄铜音叉");
  await app.press("id:btn-close-search");
  expect(app.shows("id:search-overlay")).toBe(false);

  // Open settings modal, check dataDir, switch palette and open TokensPreview
  await app.press("id:btn-open-settings");
  expect(app.shows("id:settings-modal")).toBe(true);
  await app.press("id:btn-palette-kraft-dark");
  await app.press("id:btn-tab-tokens-preview");
  expect(app.shows("id:tokens-preview-panel")).toBe(true);
  await app.press("id:btn-close-settings");
  expect(app.shows("id:settings-modal")).toBe(false);

  // Toggle floating quick-capture window via statusbar button
  await app.press("id:btn-toggle-float");
  expect(app.shows("id:float-status-open")).toBe(true);
});
