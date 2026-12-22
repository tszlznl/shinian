import type { AppearanceMode, DarkPaletteId, LightPaletteId } from "../services/nativeStore";
export type { AppearanceMode, DarkPaletteId, LightPaletteId };

export type PaletteId = LightPaletteId | DarkPaletteId;

/**
 * Semantic color contract mapped strictly to Radix UI Colors v3 (12-step scale):
 *  - Step 1: bg (app canvas)
 *  - Step 2: sidebar / surface (subtle background & card plane)
 *  - Step 3: fill / accentSoft (UI element background & selected tint)
 *  - Step 4: fillHover / accentSoftHover (hovered UI element background)
 *  - Step 6: separator (0.5px subtle border & divider)
 *  - Step 7: borderStrong (0.5px interactive border & modal frame)
 *  - Step 8: focusRing (keyboard focus ring & active border)
 *  - Step 9: accent / seal / danger (solid fills)
 *  - Step 10: accentHover (hovered solid button fill)
 *  - Step 11: textSecondary / accentText / link / folder / success (low-contrast text & icons)
 *  - Step 12: text (high-contrast primary text)
 */
export interface ColorTokens {
  bg: string;
  sidebar: string;
  surface: string;
  fill: string;
  fillHover: string;
  elevated: string;
  separator: string;
  borderStrong: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  seal: string;
  sealText: string;
  accent: string;
  accentHover: string;
  accentText: string;
  accentSoft: string;
  accentSoftHover: string;
  onAccent: string;
  focusRing: string;
  folder: string;
  link: string;
  success: string;
  danger: string;
  scrim: string;
}

export const PALETTES: Record<PaletteId, ColorTokens> = {
  /** Sand (Light) + Ruby (Light) */
  "print-light": {
    bg: "#f9f9f8",             // sand-2
    sidebar: "#f1f0ef",        // sand-3
    surface: "#fdfdfc",        // sand-1
    fill: "#f1f0ef",           // sand-3
    fillHover: "#e9e8e6",      // sand-4
    elevated: "#fdfdfc",       // sand-1
    separator: "#dad9d6",      // sand-6
    borderStrong: "#cfceca",   // sand-7
    text: "#21201c",           // sand-12
    textSecondary: "#63635e",  // sand-11
    textMuted: "#82827c",      // sand-10
    seal: "#e54666",           // ruby-9
    sealText: "#ffffff",
    accent: "#e54666",         // ruby-9
    accentHover: "#dc3b5d",    // ruby-10
    accentText: "#ca244d",     // ruby-11
    accentSoft: "#feeaed",     // ruby-3
    accentSoftHover: "#ffdce1",// ruby-4
    onAccent: "#ffffff",
    focusRing: "#e592a3",      // ruby-8
    folder: "#ab6400",         // amber-11
    link: "#0d74ce",           // blue-11
    success: "#208368",        // jade-11
    danger: "#e5484d",         // red-9
    scrim: "rgba(33, 32, 28, 0.28)",
  },
  /** Slate (Light) + Indigo (Light) */
  "newspaper-light": {
    bg: "#f9f9fb",             // slate-2
    sidebar: "#f0f0f3",        // slate-3
    surface: "#fcfcfd",        // slate-1
    fill: "#f0f0f3",           // slate-3
    fillHover: "#e8e8ec",      // slate-4
    elevated: "#fcfcfd",       // slate-1
    separator: "#d9d9e0",      // slate-6
    borderStrong: "#cdced6",   // slate-7
    text: "#1c2024",           // slate-12
    textSecondary: "#60646c",  // slate-11
    textMuted: "#80838d",      // slate-10
    seal: "#e54666",           // ruby-9
    sealText: "#ffffff",
    accent: "#3e63dd",         // indigo-9
    accentHover: "#3358d4",    // indigo-10
    accentText: "#3a5bc7",     // indigo-11
    accentSoft: "#edf2fe",     // indigo-3
    accentSoftHover: "#e1e9ff",// indigo-4
    onAccent: "#ffffff",
    focusRing: "#8da4ef",      // indigo-8
    folder: "#ab6400",         // amber-11
    link: "#0d74ce",           // blue-11
    success: "#208368",        // jade-11
    danger: "#e5484d",         // red-9
    scrim: "rgba(28, 32, 36, 0.28)",
  },
  /** Slate (Dark) + Indigo (Dark) */
  "milky-dark": {
    bg: "#111113",             // slateDark-1
    sidebar: "#18191b",        // slateDark-2
    surface: "#18191b",        // slateDark-2
    fill: "#212225",           // slateDark-3
    fillHover: "#272a2d",      // slateDark-4
    elevated: "#212225",       // slateDark-3
    separator: "#363a3f",      // slateDark-6
    borderStrong: "#43484e",   // slateDark-7
    text: "#edeef0",           // slateDark-12
    textSecondary: "#b0b4ba",  // slateDark-11
    textMuted: "#777b84",      // slateDark-10
    seal: "#e54666",           // rubyDark-9
    sealText: "#ffffff",
    accent: "#3e63dd",         // indigoDark-9
    accentHover: "#5472e4",    // indigoDark-10
    accentText: "#9eb1ff",     // indigoDark-11
    accentSoft: "#182449",     // indigoDark-3
    accentSoftHover: "#1d2e62",// indigoDark-4
    onAccent: "#ffffff",
    focusRing: "#435db1",      // indigoDark-8
    folder: "#ffca16",         // amberDark-11
    link: "#70b8ff",           // blueDark-11
    success: "#1fd8a4",        // jadeDark-11
    danger: "#e5484d",         // redDark-9
    scrim: "rgba(0, 0, 0, 0.56)",
  },
  /** Sand (Dark) + Bronze (Dark) */
  "kraft-dark": {
    bg: "#111110",             // sandDark-1
    sidebar: "#191918",        // sandDark-2
    surface: "#191918",        // sandDark-2
    fill: "#222221",           // sandDark-3
    fillHover: "#2a2a28",      // sandDark-4
    elevated: "#222221",       // sandDark-3
    separator: "#3b3a37",      // sandDark-6
    borderStrong: "#494844",   // sandDark-7
    text: "#eeeeec",           // sandDark-12
    textSecondary: "#b5b3ad",  // sandDark-11
    textMuted: "#7c7b74",      // sandDark-10
    seal: "#e54666",           // rubyDark-9
    sealText: "#ffffff",
    accent: "#a18072",         // bronzeDark-9
    accentHover: "#ae8c7e",    // bronzeDark-10
    accentText: "#d4b3a5",     // bronzeDark-11
    accentSoft: "#262220",     // bronzeDark-3
    accentSoftHover: "#302a27",// bronzeDark-4
    onAccent: "#ffffff",
    focusRing: "#6f5f58",      // bronzeDark-8
    folder: "#ffca16",         // amberDark-11
    link: "#70b8ff",           // blueDark-11
    success: "#1fd8a4",        // jadeDark-11
    danger: "#e5484d",         // redDark-9
    scrim: "rgba(0, 0, 0, 0.56)",
  },
  /** Mauve (Dark) + Ruby (Dark) */
  "newspaper-dark": {
    bg: "#121113",             // mauveDark-1
    sidebar: "#1a191b",        // mauveDark-2
    surface: "#1a191b",        // mauveDark-2
    fill: "#232225",           // mauveDark-3
    fillHover: "#2b292d",      // mauveDark-4
    elevated: "#232225",       // mauveDark-3
    separator: "#3c393f",      // mauveDark-6
    borderStrong: "#49474e",   // mauveDark-7
    text: "#eeeef0",           // mauveDark-12
    textSecondary: "#b5b2bc",  // mauveDark-11
    textMuted: "#7c7a85",      // mauveDark-10
    seal: "#e54666",           // rubyDark-9
    sealText: "#ffffff",
    accent: "#e54666",         // rubyDark-9
    accentHover: "#ec5a72",    // rubyDark-10
    accentText: "#ff949d",     // rubyDark-11
    accentSoft: "#3a141e",     // rubyDark-3
    accentSoftHover: "#4e1325",// rubyDark-4
    onAccent: "#ffffff",
    focusRing: "#b3445a",      // rubyDark-8
    folder: "#ffca16",         // amberDark-11
    link: "#70b8ff",           // blueDark-11
    success: "#1fd8a4",        // jadeDark-11
    danger: "#e5484d",         // redDark-9
    scrim: "rgba(0, 0, 0, 0.56)",
  },
};

export const EDITOR_TEXT_SWATCHES: { id: string; label: string; color: string | null }[] = [
  { id: "default", label: "默认", color: null },
  { id: "ruby", label: "绯红", color: "#ca244d" },
  { id: "amber", label: "琥珀", color: "#ab6400" },
  { id: "blue", label: "靛蓝", color: "#0d74ce" },
  { id: "jade", label: "翠绿", color: "#208368" },
];

/**
 * Unified geometry, concentric radius scale, hairline border, motion, and 3-size typography:
 *  - Typography (exactly 3 sizes, min 12px): fontSm = 12, fontBase = 13, fontLg = 16
 *  - Concentric radii: Panel(10) -> Card(8) -> Control(6) -> Inner(4)
 *  - Hairline borders: 0.5px
 *  - Motion: 250ms ease-out (applied sparingly)
 */
export const METRICS = {
  sidebarWidth: 192,
  sidebarRailWidth: 56,
  topbarHeight: 38,
  statusBarHeight: 28,
  drawerWidth: 448,
  controlHeight: 32,
  breadcrumbHeight: 28,
  hairline: 0.5,
  space1: 4,
  space2: 8,
  space3: 12,
  space4: 16,
  space5: 20,
  gridGap: 12,
  radiusInner: 4,
  radiusSm: 6,
  radiusMd: 6,
  radiusCard: 8,
  radiusPanel: 10,
  fontSm: 12,
  fontBase: 13,
  fontLg: 16,
  motionDuration: 250,
  motionEasing: "ease-out" as const,
  fontSerif: "'LXGW WenKai Screen', 'LXGW Neo ZhiSong', 'Noto Serif SC', serif",
  fontSans: "'HarmonyOS Sans SC', 'OPPO Sans', 'HarmonyOS Sans', sans-serif",
  fontMono: "'JetBrains Mono', monospace",
} as const;

export const EDITOR_FONT_OPTIONS = [
  { id: "wenkai" as const, label: "霞鹜文楷", family: "'LXGW WenKai Screen', 'LXGW Neo ZhiSong', serif" },
  { id: "harmony" as const, label: "鸿蒙黑体", family: "'HarmonyOS Sans SC', 'OPPO Sans', 'HarmonyOS Sans', sans-serif" },
  { id: "zhisong" as const, label: "霞鹜新致宋", family: "'LXGW Neo ZhiSong', 'LXGW WenKai Screen', serif" },
] as const;

export const EDITOR_FONT_SIZE_OPTIONS = [
  { id: "sm" as const, label: "14", size: 14 },
  { id: "md" as const, label: "16", size: 16 },
  { id: "lg" as const, label: "18", size: 18 },
  { id: "xl" as const, label: "20", size: 20 },
] as const;

export const EDITOR_LINE_HEIGHT_OPTIONS = [
  { id: "compact" as const, label: "紧凑", multiplier: 1.5 },
  { id: "normal" as const, label: "标准", multiplier: 1.75 },
  { id: "relaxed" as const, label: "宽松", multiplier: 2.0 },
] as const;

export const EDITOR_PARAGRAPH_SPACING_OPTIONS = [
  { id: "compact" as const, label: "紧凑", marginBottom: 4 },
  { id: "normal" as const, label: "标准", marginBottom: 10 },
  { id: "relaxed" as const, label: "宽松", marginBottom: 18 },
] as const;

export function resolveEditorTypography(
  fontId: string,
  sizeId: string,
  lineHeightId: string,
  paragraphSpacingId = "normal",
  firstLineIndent = false,
): {
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  paragraphSpacing: number;
  firstLineIndent: boolean;
} {
  const font = EDITOR_FONT_OPTIONS.find((f) => f.id === fontId) ?? EDITOR_FONT_OPTIONS[0];
  const sz = EDITOR_FONT_SIZE_OPTIONS.find((s) => s.id === sizeId) ?? EDITOR_FONT_SIZE_OPTIONS[1];
  const lh = EDITOR_LINE_HEIGHT_OPTIONS.find((l) => l.id === lineHeightId) ?? EDITOR_LINE_HEIGHT_OPTIONS[1];
  const ps =
    EDITOR_PARAGRAPH_SPACING_OPTIONS.find((p) => p.id === paragraphSpacingId) ??
    EDITOR_PARAGRAPH_SPACING_OPTIONS[1];
  return {
    fontFamily: font.family,
    fontSize: sz.size,
    lineHeight: Math.round(sz.size * lh.multiplier),
    paragraphSpacing: ps.marginBottom,
    firstLineIndent,
  };
}

export const PALETTE_META: {
  id: PaletteId;
  mode: "light" | "dark";
  label: string;
  dots: [string, string, string];
}[] = [
  { id: "print-light", mode: "light", label: "暖沙", dots: ["#f9f9f8", "#e54666", "#21201c"] },
  { id: "newspaper-light", mode: "light", label: "青灰", dots: ["#f9f9fb", "#3e63dd", "#1c2024"] },
  { id: "milky-dark", mode: "dark", label: "青石", dots: ["#111113", "#3e63dd", "#edeef0"] },
  { id: "kraft-dark", mode: "dark", label: "暖褐", dots: ["#111110", "#a18072", "#eeeeec"] },
  { id: "newspaper-dark", mode: "dark", label: "墨紫", dots: ["#121113", "#e54666", "#eeeef0"] },
];

export interface TokenManifestEntry {
  key: keyof ColorTokens;
  group: "color";
  use: string;
}

export const TOKEN_MANIFEST: TokenManifestEntry[] = [
  { key: "bg", group: "color", use: "画布背景 Step 1/2" },
  { key: "sidebar", group: "color", use: "侧栏与顶栏 Step 2/3" },
  { key: "surface", group: "color", use: "卡片平面 Step 1/2" },
  { key: "fill", group: "color", use: "控件底色 Step 3" },
  { key: "fillHover", group: "color", use: "控件悬停 Step 4" },
  { key: "elevated", group: "color", use: "浮层底面 Step 1/3" },
  { key: "separator", group: "color", use: "发丝分隔线 Step 6" },
  { key: "borderStrong", group: "color", use: "控件边框 Step 7" },
  { key: "text", group: "color", use: "主文字 Step 12" },
  { key: "textSecondary", group: "color", use: "次文字 Step 11" },
  { key: "textMuted", group: "color", use: "弱文字 Step 10" },
  { key: "seal", group: "color", use: "印章主色 Step 9" },
  { key: "sealText", group: "color", use: "印章文字" },
  { key: "accent", group: "color", use: "主强调色 Step 9" },
  { key: "accentHover", group: "color", use: "主强调悬停 Step 10" },
  { key: "accentText", group: "color", use: "强调文字 Step 11" },
  { key: "accentSoft", group: "color", use: "选中底色 Step 3" },
  { key: "accentSoftHover", group: "color", use: "选中悬停 Step 4" },
  { key: "onAccent", group: "color", use: "主按钮文字" },
  { key: "focusRing", group: "color", use: "焦点边框 Step 8" },
  { key: "folder", group: "color", use: "文件夹琥珀 Step 11" },
  { key: "link", group: "color", use: "链接蓝 Step 11" },
  { key: "success", group: "color", use: "成功绿 Step 11" },
  { key: "danger", group: "color", use: "警示红 Step 9" },
  { key: "scrim", group: "color", use: "遮罩层" },
];

export function resolveTokens(
  appearance: AppearanceMode,
  lightPalette: LightPaletteId,
  darkPalette: DarkPaletteId,
  systemDark: boolean,
): ColorTokens {
  const isDark = appearance === "dark" || (appearance === "system" && systemDark);
  const id: PaletteId = isDark ? darkPalette : lightPalette;
  return PALETTES[id] ?? PALETTES["print-light"];
}
