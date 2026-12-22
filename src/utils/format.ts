import { Buffer } from "buffer";

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

export function formatShortTime(ms: number): string {
  const d = new Date(ms);
  return `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function formatFullTime(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function formatHms(ms: number): string {
  const d = new Date(ms);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

export function extractDomain(url: string | null | undefined): string {
  if (!url) return "";
  try {
    const u = new URL(url);
    return u.hostname.replace(/^www\./, "");
  } catch {
    return url.slice(0, 32);
  }
}

export function bytesToBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64");
}

export function computeGridColumns(width: number, drawerOpen: boolean): number {
  const effective = drawerOpen ? Math.max(400, width - 448) : width;
  if (effective >= 1480) return 5;
  if (effective >= 1120) return 4;
  if (effective >= 880) return 3;
  if (effective >= 560) return 2;
  return 1;
}

export function computeColumnsForBoardWidth(boardWidth: number): number {
  if (boardWidth >= 1260) return 5;
  if (boardWidth >= 920) return 4;
  if (boardWidth >= 660) return 3;
  if (boardWidth >= 420) return 2;
  return 1;
}

export interface MasonryFolderLike {
  previews: ReadonlyArray<{ kind: string; title: string; excerpt: string }>;
}

export interface MasonryNoteLike {
  title: string;
  excerpt: string;
  coverPath: string | null;
}

export type MasonryItem<F, N> =
  | { kind: "folder"; folder: F; index: number }
  | { kind: "note"; note: N; index: number };

function estimateFolderHeight(folder: MasonryFolderLike): number {
  // Base padding (24) + header (22) + header gap (8)
  let h = 54;
  const shown = folder.previews.slice(0, 3);
  if (shown.length === 0) {
    return h + 32;
  }
  for (let i = 0; i < shown.length; i++) {
    const p = shown[i];
    if (i > 0) h += 6;
    if (p.kind === "folder") {
      h += 30;
    } else {
      const text = p.excerpt || p.title || "";
      const lines = text.length > 22 ? 2 : 1;
      h += 30 + lines * 18;
    }
  }
  return h;
}

function estimateNoteHeight(note: MasonryNoteLike): number {
  // Base padding (24) + footer (22) + inner gap (8)
  let h = 54;
  if (note.coverPath) {
    h += 96;
  }
  const text = note.excerpt && note.excerpt.trim().length > 0 ? note.excerpt : note.title;
  if (text) {
    const lines = Math.min(4, Math.max(1, Math.ceil(text.length / 22)));
    h += lines * 20;
  }
  return h;
}

export function distributeMasonry<F extends MasonryFolderLike, N extends MasonryNoteLike>(
  folders: readonly F[],
  notes: readonly N[],
  columnCount: number,
  gap = 12,
): Array<Array<MasonryItem<F, N>>> {
  const count = Math.max(1, Math.floor(columnCount));
  const columns: Array<Array<MasonryItem<F, N>>> = Array.from({ length: count }, () => []);
  const heights = new Array<number>(count).fill(0);

  // Place folders left-to-right across the top rows first, then balance into shortest column.
  for (let i = 0; i < folders.length; i++) {
    const folder = folders[i];
    const col = i < count ? i : indexOfMin(heights);
    columns[col].push({ kind: "folder", folder, index: i });
    heights[col] += estimateFolderHeight(folder) + gap;
  }

  for (let i = 0; i < notes.length; i++) {
    const note = notes[i];
    const col = indexOfMin(heights);
    columns[col].push({ kind: "note", note, index: i });
    heights[col] += estimateNoteHeight(note) + gap;
  }

  return columns;
}

function indexOfMin(values: readonly number[]): number {
  let minIdx = 0;
  for (let i = 1; i < values.length; i++) {
    if (values[i] < values[minIdx]) minIdx = i;
  }
  return minIdx;
}
