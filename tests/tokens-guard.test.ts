import { expect, test } from "nsh/test";
import {
  PALETTES,
  TOKEN_MANIFEST,
  resolveTokens,
  type LightPaletteId,
  type DarkPaletteId,
} from "../src/theme/tokens";

test("tokens: all 5 Moeka palettes have identical token keys", () => {
  const ids = Object.keys(PALETTES);
  expect(ids.sort()).toEqual([
    "kraft-dark",
    "milky-dark",
    "newspaper-dark",
    "newspaper-light",
    "print-light",
  ]);
  const baseline = Object.keys(PALETTES["print-light"]).sort();
  for (const id of ids) {
    const keys = Object.keys(PALETTES[id as keyof typeof PALETTES]).sort();
    expect(keys).toEqual(baseline);
  }
});

test("tokens: every color token in PALETTES is registered in TOKEN_MANIFEST", () => {
  const paletteKeys = Object.keys(PALETTES["print-light"]).sort();
  const manifestColorKeys = TOKEN_MANIFEST.filter((m) => m.group === "color")
    .map((m) => m.key)
    .sort();
  expect(manifestColorKeys).toEqual(paletteKeys);
});

test("tokens: resolveTokens selects independent lightPalette and darkPalette by appearance", () => {
  const light = resolveTokens("light", "print-light" as LightPaletteId, "milky-dark" as DarkPaletteId, false);
  const dark = resolveTokens("dark", "print-light" as LightPaletteId, "kraft-dark" as DarkPaletteId, false);
  const sysDark = resolveTokens("system", "print-light" as LightPaletteId, "milky-dark" as DarkPaletteId, true);
  expect(light.bg).toBe("#f9f9f8");
  expect(light.seal).toBe("#e54666");
  expect(dark.bg).toBe("#111110");
  expect(sysDark.bg).toBe("#111113");
});
