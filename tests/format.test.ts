import { expect, test } from "nsh/test";
import { computeGridColumns, distributeMasonry, extractDomain, formatShortTime } from "../src/utils/format";

test("extractDomain strips protocol and www prefix", () => {
  expect(extractDomain("https://www.watch-archive.org/1930-escapement")).toBe("watch-archive.org");
  expect(extractDomain("http://moeka.app/en")).toBe("moeka.app");
  expect(extractDomain(null)).toBe("");
});

test("computeGridColumns follows layout sheet breakpoints", () => {
  expect(computeGridColumns(1520, false)).toBe(5);
  expect(computeGridColumns(1280, false)).toBe(4);
  expect(computeGridColumns(960, false)).toBe(3);
  expect(computeGridColumns(760, false)).toBe(2);
  expect(computeGridColumns(1280, true)).toBe(2);
});

test("formatShortTime formats MM-DD HH:mm", () => {
  const s = formatShortTime(new Date(2026, 11, 22, 16, 33).getTime());
  expect(s).toBe("12-22 16:33");
});

test("distributeMasonry balances notes under shorter folders and preserves indices", () => {
  const folders = [
    { previews: [{ kind: "note", title: "短", excerpt: "短内容" }] },
    {
      previews: [
        { kind: "note", title: "长1", excerpt: "这是一段比较长的预览文本用于拉高整个文件夹卡片的高度" },
        { kind: "note", title: "长2", excerpt: "这是一段比较长的预览文本用于拉高整个文件夹卡片的高度" },
        { kind: "note", title: "长3", excerpt: "这是一段比较长的预览文本用于拉高整个文件夹卡片的高度" },
      ],
    },
    { previews: [] },
  ];
  const notes = [
    { title: "笔记0", excerpt: "简短", coverPath: null },
    { title: "笔记1", excerpt: "简短", coverPath: null },
  ];

  const cols = distributeMasonry(folders, notes, 2, 12);
  expect(cols.length).toBe(2);
  // First two folders occupy top row left-to-right; third folder lands under the shorter column 0.
  expect(cols[0][0]).toEqual({ kind: "folder", folder: folders[0], index: 0 });
  expect(cols[1][0]).toEqual({ kind: "folder", folder: folders[1], index: 1 });
  expect(cols[0][1]).toEqual({ kind: "folder", folder: folders[2], index: 2 });
  // note 0 fills shorter column 0; once col 0 overtakes col 1, note 1 balances into column 1.
  expect(cols[0][2]).toEqual({ kind: "note", note: notes[0], index: 0 });
  expect(cols[1][1]).toEqual({ kind: "note", note: notes[1], index: 1 });
});
