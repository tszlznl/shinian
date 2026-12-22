import type { RichEditorPastedFiles } from "nsh/base";
import { bytesToBase64 } from "./format";
import type { DraftAttachment } from "../state/store";

const EXT_TO_MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  bmp: "image/bmp",
  svg: "image/svg+xml",
};

export function inferImageMimeFromPath(filePath: string): string | null {
  const dot = filePath.lastIndexOf(".");
  if (dot < 0) return null;
  const ext = filePath.slice(dot + 1).toLowerCase();
  return EXT_TO_MIME[ext] ?? null;
}

export function extractPastedImages(
  paste: RichEditorPastedFiles,
  onToast: (msg: string) => void,
): DraftAttachment[] {
  const result: DraftAttachment[] = [];
  if (paste.tooLarge.length > 0) {
    onToast("部分图片超过 20 MB 上限已跳过");
  }

  let skippedNonImage = 0;
  for (const f of paste.files) {
    if (f.mime.startsWith("image/")) {
      result.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        name: f.name || "clipboard.png",
        mime: f.mime,
        dataBase64: bytesToBase64(f.data),
      });
    } else {
      skippedNonImage += 1;
    }
  }

  for (const uri of paste.uris) {
    if (!uri.startsWith("file://")) continue;
    const cleanPath = decodeURIComponent(uri.replace(/^file:\/\//, ""));
    const mime = inferImageMimeFromPath(cleanPath);
    if (!mime) {
      skippedNonImage += 1;
      continue;
    }
    const fname = cleanPath.split("/").pop() || "image.png";
    result.push({
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      name: fname,
      mime,
      dataBase64: "",
      filePath: cleanPath,
    });
  }

  if (skippedNonImage > 0) {
    onToast(`已跳过 ${skippedNonImage} 个非图片文件`);
  }
  return result;
}
