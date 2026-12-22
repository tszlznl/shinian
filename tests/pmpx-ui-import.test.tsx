import { expect, open, test } from "nsh/test";

test("Settings unified import imports real Biluo 2.0 701-note .pmpx archive and shows nested folders", async () => {
  const pmpxPath = process.env.SHINIAN_TEST_PMPX;
  if (!pmpxPath) return;

  const app = await open("./fixtures/test-app.tsx", {
    width: 1280,
    height: 800,
    platform: "linux",
  });

  await app.press("id:btn-open-settings");
  await app.press("id:btn-tab-data");
  await app.type("id:input-import-path", pmpxPath);
  await app.press("id:btn-start-import");

  expect(app.texts().join(" ")).toContain("已导入 701 条");

  // Close settings and verify top-level reconstructed folder "tmp" appears on board
  await app.press("id:btn-close-settings");
  expect(app.texts()).toContain("tmp");

  // Open tmp folder -> nested Biluo subfolders appear
  await app.press("id:folder-card-0");
  expect(app.texts().join(" ")).toContain("@设定");
  expect(app.texts().join(" ")).toContain("剧情");
  expect(app.texts().join(" ")).toContain("灵感锦囊");
});
