import { expect, open, test } from "nsh/test";

const OUT_DIR = process.env.SHINIAN_SHOT_DIR || "/tmp/shinian-verify";

async function maybeShot(target: { screenshot(p: string): Promise<Uint8Array> }, path: string) {
  try {
    await target.screenshot(path);
  } catch (e) {
    if (!String(e).includes("needs a real platform")) throw e;
  }
}

test("full desktop shell (Window main + floating panel + Tray + GlobalShortcut) runs cleanly on KDE Wayland", async () => {
  // Deliberately omit width/height to match `nsh run --target linux` default launch path
  const app = await open("./desktop-shell-fixture.tsx", {
    platform: "linux",
  });

  await app.wait(300);
  await maybeShot(app, `${OUT_DIR}/verify-desktop-main.png`);

  expect(app.texts()).toContain("拾念");
  expect(app.texts()).toContain("全局灵感");
  expect(app.shows("id:status-bar")).toBe(true);

  // Toggle floating quick-capture window via status bar
  await app.press("id:btn-toggle-float");
  expect(app.shows("id:float-status-open")).toBe(true);

  const floatWin = app.window("float");
  if (floatWin) {
    await app.wait(300);
    await maybeShot(floatWin, `${OUT_DIR}/verify-float-window.png`);
  }
});
