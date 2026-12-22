import { cleanup, effect, Image, keymap, openUrl, Picker, signal, Scroll, Text, View } from "nsh";
import {
  addColumnAfter,
  addRowAfter,
  Button,
  command,
  createRichEditor,
  deleteColumn,
  deleteRow,
  deleteTable,
  Details,
  Editor,
  Input,
  insertTable,
  markdown,
  redo,
  RichEditor,
  setBlockType,
  StarterKit,
  TableKit,
  toggleList,
  toggleMark,
  toggleWrap,
  Toolbar as BaseToolbar,
  undo,
  type EditorRef,
  type EditorSearchResult,
  type RichEditorPastedFiles,
} from "nsh/base";
import { Menu } from "nsh/desktop";
import { Icon } from "./Icon";
import { focusRingStyle, UiButton, UiFormatToggle, UiIconButton } from "../ui";
import { METRICS, resolveEditorTypography } from "../theme/tokens";
import { bytesToBase64, extractDomain, formatFullTime } from "../utils/format";
import { extractPastedImages } from "../utils/paste";
import type { ShinianStoreState } from "../state/store";

type DrawerEditorMode = "rich" | "source";

function uriToLocalPath(uri: string): string {
  if (uri.startsWith("file://")) {
    try {
      return decodeURIComponent(uri.slice(7));
    } catch {
      return uri.slice(7);
    }
  }
  return uri;
}

function guessImageMime(path: string): string | null {
  const lower = path.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".svg")) return "image/svg+xml";
  return null;
}

export function DetailDrawer(props: { store: ShinianStoreState }) {
  const { store } = props;
  const t = store.tokens;
  const note = store.selectedNote;

  const titleVal = signal<string>("");
  const sourceUrlVal = signal<string>("");
  const showSourceEditor = signal<boolean>(false);
  const wordCount = signal<number>(0);
  const rev = signal<number>(0);

  // CommaHash-inspired live rich / raw Markdown source modes + Find & Replace
  const editorMode = signal<DrawerEditorMode>("rich");
  const sourceDraft = signal<string>("");
  const showFind = signal<boolean>(false);
  const findQuery = signal<string>("");
  const replaceDraft = signal<string>("");
  const findResult = signal<EditorSearchResult>({ count: 0, current: null });
  const dropActive = signal<boolean>(false);
  let sourceEditorRef: EditorRef | undefined;

  const editor = createRichEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3, 4] },
      }),
      TableKit.configure({
        table: { resizable: true, fullWidth: true },
      }),
      Details,
    ],
    plugins: [
      markdown({
        blockRules: true,
        inlineRules: true,
        paste: true,
        copyAsMarkdown: true,
      }),
    ],
  });

  let loadedId: string | null = null;
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  let dirty = false;
  let disposed = false;
  let suppressUntilRev = -1;

  function clearPendingTimer() {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
  }

  function flushSaveFor(targetId: string | null) {
    clearPendingTimer();
    if (disposed || !targetId || !dirty) return;
    dirty = false;

    if (editorMode() === "source") {
      const md = sourceDraft();
      editor.setContent(md, "markdown");
      suppressUntilRev = editor.revision;
    }

    const plain = editor.getText();
    const md = editorMode() === "source" ? sourceDraft() : editor.getMarkdown();
    const json = JSON.stringify(editor.getJSON());
    const firstLine = plain
      .split(/\r?\n/)
      .map((s) => s.trim())
      .find((s) => s.length > 0);
    const derivedTitle = firstLine ? firstLine.slice(0, 80) : titleVal();
    wordCount.set(plain.trim().length);
    store.saveNoteUpdate({
      id: targetId,
      title: derivedTitle,
      bodyJson: json,
      bodyMd: md,
      plainText: plain,
      sourceUrl: sourceUrlVal().trim() || null,
    });
  }

  function scheduleSave() {
    if (disposed || !loadedId) return;
    dirty = true;
    clearPendingTimer();
    const targetId = loadedId;
    saveTimer = setTimeout(() => {
      flushSaveFor(targetId);
    }, 350);
  }

  function switchEditorMode(next: DrawerEditorMode) {
    if (next === editorMode()) return;
    if (next === "source") {
      const md = editor.getMarkdown();
      sourceDraft.set(md);
      editorMode.set("source");
    } else {
      const md = sourceDraft();
      editor.setContent(md, "markdown");
      suppressUntilRev = editor.revision;
      wordCount.set(editor.getText().trim().length);
      showFind.set(false);
      findQuery.set("");
      editorMode.set("rich");
      if (dirty) scheduleSave();
    }
  }

  store.registerDrawerFlush(() => flushSaveFor(loadedId));

  const offRevision = editor.on("revision", ({ revision }) => {
    if (disposed) return;
    rev.set(revision);
  });

  const offUpdate = editor.on("update", () => {
    if (disposed) return;
    rev.set(editor.revision);
    wordCount.set(editor.getText().trim().length);
    if (editor.revision <= suppressUntilRev) {
      return;
    }
    if (loadedId && note()?.id === loadedId) {
      scheduleSave();
    }
  });

  const unbindFind = keymap.bind(
    "mod+f",
    () => {
      if (!note()) return;
      if (editorMode() !== "source") {
        switchEditorMode("source");
      }
      showFind.set(true);
    },
    { when: "always", overFocused: true },
  );

  cleanup(() => {
    flushSaveFor(loadedId);
    disposed = true;
    unbindFind();
    offRevision();
    offUpdate();
    store.registerDrawerFlush(null);
    editor.dispose();
  });

  effect(() => {
    const cur = note();
    if (!cur) {
      flushSaveFor(loadedId);
      loadedId = null;
      return;
    }
    if (cur.id !== loadedId) {
      flushSaveFor(loadedId);
      loadedId = cur.id;
      dirty = false;
      titleVal.set(cur.title);
      sourceUrlVal.set(cur.sourceUrl ?? "");
      showSourceEditor.set(Boolean(cur.sourceUrl));
      showFind.set(false);
      findQuery.set("");

      let restored = false;
      if (cur.bodyJson && cur.bodyJson !== "{}") {
        try {
          editor.setContent(JSON.parse(cur.bodyJson));
          restored = true;
        } catch {
          restored = false;
        }
      }
      if (!restored) {
        editor.setContent(cur.bodyMd || cur.plainText || "", "markdown");
      }
      suppressUntilRev = editor.revision;
      sourceDraft.set(cur.bodyMd || editor.getMarkdown());
      wordCount.set(cur.plainText.trim().length);
    }
  });

  function isActive(name: string, attrs?: Record<string, unknown>): boolean {
    rev();
    try {
      return editor.isActive(name, attrs ?? null);
    } catch {
      return false;
    }
  }

  function hasSelection(): boolean {
    rev();
    try {
      const sel = editor.selection;
      return Boolean(sel && typeof sel.from === "number" && typeof sel.to === "number" && sel.to > sel.from);
    } catch {
      return false;
    }
  }

  const canUndo = () => {
    rev();
    return editor.undoDepth > 0;
  };
  const canRedo = () => {
    rev();
    return editor.redoDepth > 0;
  };

  function handlePasteFiles(e: { paste: RichEditorPastedFiles }) {
    const cur = note();
    if (!cur) return;
    const images = extractPastedImages(e.paste, store.showToast);
    for (const img of images) {
      if (img.filePath) {
        store.addNoteAttachmentFile(cur.id, img.filePath, img.mime);
      } else {
        store.addNoteAttachmentBase64(cur.id, img.name, img.mime, img.dataBase64);
      }
    }
  }

  function handleDroppedUris(uris: string[]) {
    const cur = note();
    if (!cur) return;
    let added = 0;
    for (const uri of uris) {
      const localPath = uriToLocalPath(uri);
      const mime = guessImageMime(localPath);
      if (!mime) continue;
      store.addNoteAttachmentFile(cur.id, localPath, mime);
      added++;
    }
    if (added > 0) {
      store.showToast(`已附加 ${added} 张图片`);
    }
  }

  async function pickImages() {
    const cur = note();
    if (!cur) return;
    try {
      const picked = await Picker.pickImages({ multiple: true });
      for (const item of picked) {
        const buf = new Uint8Array(await item.file.arrayBuffer());
        store.addNoteAttachmentBase64(
          cur.id,
          item.file.name || "photo.png",
          item.file.type || "image/png",
          bytesToBase64(buf),
        );
      }
    } catch {
      // Cancelled
    }
  }

  function openInsertMenu() {
    const inTable = isActive("table");
    Menu.popup([
      {
        label: "插入 3×3 表格",
        onSelect: () => {
          editor.run(insertTable({ rows: 3, cols: 3, withHeaderRow: true }));
          rev.set(editor.revision);
        },
      },
      {
        label: "待办清单",
        onSelect: () => {
          editor.run(command("toggleTaskList"));
          rev.set(editor.revision);
        },
      },
      {
        label: "代码块",
        onSelect: () => {
          editor.run(command("toggleCodeBlock"));
          rev.set(editor.revision);
        },
      },
      {
        label: "分割线",
        onSelect: () => {
          editor.run(command("setHorizontalRule"));
          rev.set(editor.revision);
        },
      },
      { type: "separator" },
      { label: "插入图片…", onSelect: () => void pickImages() },
      {
        label: showSourceEditor() ? "隐藏来源链接" : "添加来源链接",
        onSelect: () => showSourceEditor.set(!showSourceEditor()),
      },
      ...(inTable
        ? [
            { type: "separator" as const },
            { label: "下方插入行", onSelect: () => editor.run(addRowAfter()) },
            { label: "右侧插入列", onSelect: () => editor.run(addColumnAfter()) },
            { label: "删除当前行", onSelect: () => editor.run(deleteRow()) },
            { label: "删除当前列", onSelect: () => editor.run(deleteColumn()) },
            { label: "删除表格", destructive: true, onSelect: () => editor.run(deleteTable()) },
          ]
        : []),
    ]);
  }

  const domain = () => extractDomain(sourceUrlVal());
  const editorType = () =>
    resolveEditorTypography(
      store.config().editorFont,
      store.config().editorFontSize,
      store.config().editorLineHeight,
      store.config().editorParagraphSpacing,
      store.config().editorFirstLineIndent,
    );

  return (
    <View
      testID="detail-drawer"
      style={{
        width: "100%",
        flex: 1,
        minWidth: 0,
        backgroundColor: t().surface,
        flexDirection: "column",
      }}
    >
      {/* Drawer Header */}
      <View
        style={{
          height: 44,
          paddingHorizontal: 14,
          borderBottomWidth: METRICS.hairline,
          borderBottomColor: t().separator,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          userSelect: "none",
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1, minWidth: 0 }}>
          <Text style={{ fontFamily: METRICS.fontMono, fontSize: METRICS.fontSm, color: t().textMuted, numberOfLines: 1 }}>
            {note() ? formatFullTime(note()!.createdAt) : ""}
          </Text>
          {Boolean(note()?.isStarred) && (
            <View
              testID="drawer-starred-badge"
              style={{
                paddingHorizontal: 6,
                paddingVertical: 1,
                borderRadius: METRICS.radiusInner,
                backgroundColor: t().accentSoft,
              }}
            >
              <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, color: t().accentText }}>已星标</Text>
            </View>
          )}
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
          <UiButton
            t={t}
            testID="btn-drawer-mode"
            variant={editorMode() === "source" ? "secondary" : "ghost"}
            size="sm"
            accessibilityLabel={editorMode() === "source" ? "切换富文本视图" : "切换 Markdown 源码"}
            tooltip={editorMode() === "source" ? "返回富文本" : "Markdown 源码与查找"}
            onPress={() => switchEditorMode(editorMode() === "source" ? "rich" : "source")}
            style={{ height: 26, paddingHorizontal: 8, gap: 4 }}
          >
            <Icon name="code" size={13} color={editorMode() === "source" ? t().accentText : t().textMuted} />
            <Text
              style={{
                fontFamily: METRICS.fontSans,
                fontSize: METRICS.fontSm,
                color: editorMode() === "source" ? t().accentText : t().textSecondary,
              }}
            >
              {editorMode() === "source" ? "源码" : "富文本"}
            </Text>
          </UiButton>
          <UiIconButton
            t={t}
            testID="btn-drawer-copy-ai"
            icon="copy"
            accessibilityLabel="复制给 AI"
            tooltip="复制给 AI"
            onPress={() => {
              const cur = note();
              if (!cur) return;
              flushSaveFor(loadedId);
              void store.copyNoteForAi(cur.id);
            }}
          />
          <UiIconButton
            t={t}
            testID="btn-drawer-star"
            icon="star"
            accessibilityLabel={note()?.isStarred ? "取消星标" : "加星标"}
            tooltip={note()?.isStarred ? "取消星标" : "加星标"}
            color={note()?.isStarred ? t().folder : t().textMuted}
            selected={Boolean(note()?.isStarred)}
            onPress={() => {
              const cur = note();
              if (!cur) return;
              flushSaveFor(loadedId);
              store.saveNoteUpdate({ id: cur.id, isStarred: !cur.isStarred });
            }}
          />
          <UiIconButton
            t={t}
            testID="btn-drawer-move"
            icon="folder-input"
            accessibilityLabel="移动"
            tooltip="移动到"
            onPress={() => {
              const cur = note();
              if (!cur) return;
              flushSaveFor(loadedId);
              store.moveDialog.set({
                kind: "note",
                id: cur.id,
                title: cur.title || "无标题",
                currentBookId: cur.bookId,
                currentParentId: cur.folderId,
              });
            }}
          />
          <UiIconButton
            t={t}
            icon={store.drawerExpanded() ? "minimize-2" : "maximize-2"}
            accessibilityLabel={store.drawerExpanded() ? "恢复宽度" : "全宽编辑"}
            tooltip={store.drawerExpanded() ? "恢复宽度" : "全宽编辑"}
            onPress={() => store.drawerExpanded.set(!store.drawerExpanded())}
          />
          <UiIconButton
            t={t}
            icon="trash-2"
            variant="danger"
            accessibilityLabel="删除"
            tooltip="删除"
            onPress={() => {
              const cur = note();
              if (!cur) return;
              store.requestDeleteNote(cur.id, cur.title);
            }}
          />
          <UiIconButton
            t={t}
            testID="btn-close-drawer"
            icon="x"
            accessibilityLabel="关闭"
            tooltip="关闭 (Esc)"
            onPress={() => store.closeNoteDrawer()}
          />
        </View>
      </View>

      {/* Inline Find & Replace bar (Source mode, Ctrl+F) */}
      {editorMode() === "source" && showFind() && (
        <View
          testID="drawer-find-bar"
          style={{
            paddingHorizontal: 14,
            paddingVertical: 8,
            borderBottomWidth: METRICS.hairline,
            borderBottomColor: t().separator,
            backgroundColor: t().sidebar,
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 6,
          }}
        >
          <View
            style={{
              flex: 1,
              minWidth: 120,
              height: 28,
              paddingHorizontal: 8,
              borderRadius: METRICS.radiusSm,
              backgroundColor: t().surface,
              borderWidth: METRICS.hairline,
              borderColor: t().borderStrong,
              justifyContent: "center",
            }}
          >
            <Input
              testID="drawer-find-input"
              value={findQuery()}
              onChange={(e) => findQuery.set(e.value)}
              onSubmit={() => sourceEditorRef?.run("findNext")}
              placeholder="查找…"
              autoFocus
              style={{ fontSize: METRICS.fontSm, color: t().text }}
            />
          </View>
          <View
            style={{
              flex: 1,
              minWidth: 100,
              height: 28,
              paddingHorizontal: 8,
              borderRadius: METRICS.radiusSm,
              backgroundColor: t().surface,
              borderWidth: METRICS.hairline,
              borderColor: t().borderStrong,
              justifyContent: "center",
            }}
          >
            <Input
              testID="drawer-replace-input"
              value={replaceDraft()}
              onChange={(e) => replaceDraft.set(e.value)}
              placeholder="替换为…"
              style={{ fontSize: METRICS.fontSm, color: t().text }}
            />
          </View>
          <UiIconButton
            t={t}
            icon="chevron-up"
            iconSize={13}
            accessibilityLabel="上一处"
            tooltip="上一处"
            onPress={() => sourceEditorRef?.run("findPrevious")}
          />
          <UiIconButton
            t={t}
            icon="chevron-down"
            iconSize={13}
            accessibilityLabel="下一处"
            tooltip="下一处"
            onPress={() => sourceEditorRef?.run("findNext")}
          />
          <UiButton
            t={t}
            size="sm"
            variant="secondary"
            disabled={findResult().count === 0}
            onPress={() => sourceEditorRef?.replace(replaceDraft())}
          >
            <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, color: t().text }}>替换</Text>
          </UiButton>
          <UiButton
            t={t}
            size="sm"
            variant="secondary"
            disabled={findResult().count === 0}
            onPress={() => void sourceEditorRef?.replaceAll(replaceDraft())}
          >
            <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, color: t().text }}>全部</Text>
          </UiButton>
          <Text style={{ fontFamily: METRICS.fontMono, fontSize: METRICS.fontSm, color: t().textMuted }}>
            {findResult().count > 0
              ? `${(findResult().current ?? 0) + 1}/${findResult().count}`
              : findQuery().trim()
                ? "0"
                : ""}
          </Text>
          <UiIconButton
            t={t}
            icon="x"
            iconSize={13}
            accessibilityLabel="关闭查找"
            onPress={() => {
              showFind.set(false);
              findQuery.set("");
            }}
          />
        </View>
      )}

      {/* Body: Source Mode OR Scrollable Live Rich Editor */}
      {editorMode() === "source" ? (
        <View style={{ flex: 1, minHeight: 0 }}>
          <Editor
            testID="drawer-source-editor"
            ref={(r) => {
              sourceEditorRef = r;
            }}
            value={sourceDraft()}
            language="markdown"
            softWrap
            lineNumbers
            folding
            activeLine
            fontSize={editorType().fontSize}
            lineHeight={editorType().lineHeight}
            search={findQuery().trim() ? { query: findQuery() } : null}
            accessibilityLabel="Markdown 源码编辑器"
            onChange={({ value }) => {
              sourceDraft.set(value);
              wordCount.set(value.trim().length);
              scheduleSave();
            }}
            onSearchChange={({ result }) => findResult.set(result)}
            onFindWithSelection={({ query }) => {
              findQuery.set(query);
              showFind.set(true);
            }}
            style={{ flex: 1, minHeight: 0 }}
          />
        </View>
      ) : (
        <Scroll style={{ flex: 1, minHeight: 0 }}>
          <View
            onFileDragEnter={() => dropActive.set(true)}
            onFileDragLeave={() => dropActive.set(false)}
            onFileDrop={(e) => {
              dropActive.set(false);
              if (e.uris.length > 0) handleDroppedUris(e.uris);
            }}
            style={{
              padding: 20,
              gap: 14,
              maxWidth: store.drawerExpanded() ? 720 : undefined,
              width: "100%",
              alignSelf: "center",
              backgroundColor: dropActive() ? t().accentSoft : undefined,
            }}
          >
            {/* Source URL Bar */}
            {showSourceEditor() && (
              <View
                style={{
                  padding: 10,
                  borderRadius: METRICS.radiusSm,
                  backgroundColor: t().fill,
                  borderWidth: METRICS.hairline,
                  borderColor: t().separator,
                  gap: 6,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Icon name="link" size={13} color={t().link} />
                    <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, fontWeight: "500", color: t().textSecondary }}>
                      来源链接
                    </Text>
                  </View>
                  {domain() !== "" && (
                    <Button
                      role="link"
                      accessibilityLabel={`打开 ${domain()}`}
                      onPress={() => void openUrl(sourceUrlVal())}
                      hoverStyle={{ opacity: 0.8 }}
                      focusVisibleStyle={focusRingStyle(t())}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 4,
                        borderRadius: METRICS.radiusInner,
                        paddingHorizontal: 4,
                        paddingVertical: 1,
                      }}
                    >
                      <Text style={{ fontFamily: METRICS.fontMono, fontSize: METRICS.fontSm, color: t().link }}>
                        {domain()}
                      </Text>
                      <Icon name="external-link" size={12} color={t().link} />
                    </Button>
                  )}
                </View>
                <Input
                  testID="drawer-source-url-input"
                  value={sourceUrlVal()}
                  onChange={(e) => {
                    sourceUrlVal.set(e.value);
                    scheduleSave();
                  }}
                  placeholder="https://"
                  style={{ fontSize: METRICS.fontSm, color: t().text }}
                />
              </View>
            )}

            {/* Live Markdown RichEditor with Floating Selection Bubble Menu */}
            <View style={{ minHeight: 260 }}>
              <RichEditor
                testID="drawer-body-editor"
                editor={editor}
                placeholder="开始写作…（支持 # 标题、- 列表、**加粗**、粘贴 Markdown 与拖入图片）"
                pasteMaxSize={20 * 1024 * 1024}
                onPasteFiles={handlePasteFiles}
                onFileDragEnter={() => dropActive.set(true)}
                onFileDragLeave={() => dropActive.set(false)}
                onFileDrop={(e) => {
                  dropActive.set(false);
                  if (e.uris.length > 0) handleDroppedUris(e.uris);
                }}
                bubbleMenu={
                  hasSelection() ? (
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 2,
                        padding: 4,
                        borderRadius: METRICS.radiusCard,
                        backgroundColor: t().elevated,
                        borderWidth: METRICS.hairline,
                        borderColor: t().borderStrong,
                      }}
                    >
                      <UiFormatToggle
                        t={t}
                        icon="bold"
                        accessibilityLabel="粗体"
                        pressed={isActive("bold")}
                        onChange={() => editor.run(toggleMark("bold"))}
                      />
                      <UiFormatToggle
                        t={t}
                        icon="italic"
                        accessibilityLabel="斜体"
                        pressed={isActive("italic")}
                        onChange={() => editor.run(toggleMark("italic"))}
                      />
                      <UiFormatToggle
                        t={t}
                        icon="underline"
                        accessibilityLabel="下划线"
                        pressed={isActive("underline")}
                        onChange={() => editor.run(toggleMark("underline"))}
                      />
                      <UiFormatToggle
                        t={t}
                        icon="strikethrough"
                        accessibilityLabel="删除线"
                        pressed={isActive("strike")}
                        onChange={() => editor.run(toggleMark("strike"))}
                      />
                      <UiFormatToggle
                        t={t}
                        icon="highlighter"
                        accessibilityLabel="高亮"
                        pressed={isActive("highlight")}
                        onChange={() => editor.run(command("toggleHighlight"))}
                      />
                      <UiFormatToggle
                        t={t}
                        icon="code"
                        accessibilityLabel="行内代码"
                        pressed={isActive("code")}
                        onChange={() => editor.run(command("toggleCode"))}
                      />
                    </View>
                  ) : undefined
                }
                styles={{
                  root: { minHeight: 260 },
                  content: {
                    fontFamily: editorType().fontFamily,
                    fontSize: editorType().fontSize,
                    lineHeight: editorType().lineHeight,
                    color: t().text,
                  },
                  placeholder: { color: t().textMuted },
                  nodes: {
                    paragraph: {
                      marginBottom: editorType().paragraphSpacing,
                      textIndent: editorType().firstLineIndent ? "2em" : 0,
                    },
                    heading: {
                      fontWeight: "600",
                      color: t().text,
                      marginTop: 12,
                      marginBottom: 6,
                    },
                    blockquote: {
                      backgroundColor: t().fill,
                      borderRadius: METRICS.radiusSm,
                      paddingHorizontal: 12,
                      paddingVertical: 8,
                      color: t().textSecondary,
                      marginVertical: 6,
                    },
                    codeBlock: {
                      backgroundColor: t().fill,
                      borderRadius: METRICS.radiusSm,
                      padding: 12,
                      fontFamily: METRICS.fontMono,
                      fontSize: METRICS.fontSm,
                      color: t().text,
                      marginVertical: 6,
                    },
                    table: {
                      borderRadius: METRICS.radiusSm,
                      borderWidth: METRICS.hairline,
                      borderColor: t().separator,
                      marginVertical: 8,
                    },
                    tableHeader: {
                      backgroundColor: t().fill,
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                      fontSize: METRICS.fontSm,
                      fontWeight: "600",
                      color: t().textSecondary,
                    },
                    tableCell: {
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                      fontSize: METRICS.fontSm,
                      color: t().text,
                    },
                  },
                  marks: {
                    bold: { fontWeight: "600", color: t().text },
                    strike: { color: t().textMuted },
                    code: {
                      backgroundColor: t().fill,
                      borderRadius: METRICS.radiusInner,
                      paddingHorizontal: 4,
                      fontFamily: METRICS.fontMono,
                      fontSize: METRICS.fontSm,
                      color: t().text,
                    },
                    highlight: {
                      backgroundColor: t().accentSoft,
                      color: t().accentText,
                      borderRadius: METRICS.radiusInner,
                      paddingHorizontal: 2,
                    },
                    link: { color: t().link },
                  },
                }}
              />
            </View>

            {/* Attachment Gallery */}
            {(note()?.attachments.length ?? 0) > 0 && (
              <View
                style={{
                  paddingTop: 12,
                  borderTopWidth: METRICS.hairline,
                  borderTopColor: t().separator,
                  gap: 8,
                }}
              >
                <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, fontWeight: "500", color: t().textMuted }}>
                  {`图片 (${note()?.attachments.length ?? 0})`}
                </Text>
                <View style={{ gap: 8 }}>
                  {(note()?.attachments ?? []).map((att) => (
                    <View
                      style={{
                        padding: 8,
                        borderRadius: METRICS.radiusCard,
                        backgroundColor: t().fill,
                        borderWidth: METRICS.hairline,
                        borderColor: t().separator,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 10,
                      }}
                    >
                      <Button
                        accessibilityLabel={`查看图片 ${att.origName}`}
                        onPress={() => store.lightboxPath.set(att.absPath)}
                        focusVisibleStyle={focusRingStyle(t())}
                        style={{ borderRadius: METRICS.radiusInner }}
                      >
                        <Image
                          src={att.absPath}
                          style={{
                            width: 64,
                            height: 44,
                            borderRadius: METRICS.radiusInner,
                            objectFit: "cover",
                          }}
                        />
                      </Button>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, fontWeight: "500", color: t().text, numberOfLines: 1 }}>
                          {att.origName}
                        </Text>
                      </View>
                      <UiIconButton
                        t={t}
                        icon="trash-2"
                        iconSize={13}
                        accessibilityLabel={`删除 ${att.origName}`}
                        tooltip="删除"
                        onPress={() => store.deleteNoteAttachment(att.id)}
                      />
                    </View>
                  ))}
                </View>
              </View>
            )}
          </View>
        </Scroll>
      )}

      {/* Bottom Formatting Toolbar & Word Count */}
      <View
        style={{
          height: 40,
          paddingHorizontal: 14,
          borderTopWidth: METRICS.hairline,
          borderTopColor: t().separator,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          userSelect: "none",
        }}
      >
        {editorMode() === "source" ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <UiButton
              t={t}
              testID="btn-drawer-toggle-find"
              variant={showFind() ? "secondary" : "ghost"}
              size="sm"
              accessibilityLabel="查找与替换"
              tooltip="查找与替换 (Ctrl+F)"
              onPress={() => showFind.set(!showFind())}
              style={{ height: 26, paddingHorizontal: 8, gap: 4 }}
            >
              <Icon name="search" size={13} color={t().textSecondary} />
              <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, color: t().textSecondary }}>
                查找替换
              </Text>
            </UiButton>
          </View>
        ) : (
          <BaseToolbar
            axis="horizontal"
            accessibilityLabel="格式工具栏"
            style={{ flexDirection: "row", alignItems: "center", gap: 2 }}
          >
            <UiButton
              t={t}
              variant="ghost"
              size="sm"
              accessibilityLabel="切换标题与正文"
              onPress={() => {
                const isH = editor.isActive("heading");
                editor.run(isH ? setBlockType("paragraph") : setBlockType("heading", { level: 2 }));
                rev.set(editor.revision);
              }}
              style={{ height: 26, paddingHorizontal: 6, gap: 3 }}
            >
              <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, color: t().textSecondary }}>
                {isActive("heading") ? "标题" : "正文"}
              </Text>
              <Icon name="chevron-down" size={12} color={t().textMuted} />
            </UiButton>

            <UiFormatToggle
              t={t}
              icon="bold"
              accessibilityLabel="粗体"
              tooltip="粗体 (Ctrl+B)"
              pressed={isActive("bold")}
              onChange={() => editor.run(toggleMark("bold"))}
            />
            <UiFormatToggle
              t={t}
              icon="italic"
              accessibilityLabel="斜体"
              tooltip="斜体 (Ctrl+I)"
              pressed={isActive("italic")}
              onChange={() => editor.run(toggleMark("italic"))}
            />
            <UiFormatToggle
              t={t}
              icon="highlighter"
              accessibilityLabel="高亮"
              tooltip="高亮"
              pressed={isActive("highlight")}
              onChange={() => editor.run(command("toggleHighlight"))}
            />
            <UiFormatToggle
              t={t}
              icon="list"
              accessibilityLabel="无序列表"
              tooltip="无序列表"
              pressed={isActive("bulletList")}
              onChange={() => editor.run(toggleList("bulletList", "listItem"))}
            />
            <UiFormatToggle
              t={t}
              icon="list-ordered"
              accessibilityLabel="有序列表"
              tooltip="有序列表"
              pressed={isActive("orderedList")}
              onChange={() => editor.run(toggleList("orderedList", "listItem"))}
            />
            <UiFormatToggle
              t={t}
              icon="list-todo"
              accessibilityLabel="待办清单"
              tooltip="待办清单"
              pressed={isActive("taskList")}
              onChange={() => editor.run(command("toggleTaskList"))}
            />
            <UiFormatToggle
              t={t}
              icon="quote"
              accessibilityLabel="引用"
              tooltip="引用"
              pressed={isActive("blockquote")}
              onChange={() => editor.run(toggleWrap("blockquote"))}
            />

            <UiIconButton
              t={t}
              testID="btn-drawer-insert"
              icon="plus"
              iconSize={14}
              accessibilityLabel="插入块或媒体"
              tooltip="插入表格 / 代码块 / 分割线 / 图片"
              onPress={openInsertMenu}
            />
            <UiIconButton
              t={t}
              icon="undo"
              iconSize={13}
              accessibilityLabel="撤销"
              tooltip="撤销 (Ctrl+Z)"
              disabled={!canUndo()}
              onPress={() => editor.run(undo())}
            />
            <UiIconButton
              t={t}
              icon="redo"
              iconSize={13}
              accessibilityLabel="重做"
              tooltip="重做 (Ctrl+Y)"
              disabled={!canRedo()}
              onPress={() => editor.run(redo())}
            />
          </BaseToolbar>
        )}

        <Text style={{ fontFamily: METRICS.fontMono, fontSize: METRICS.fontSm, color: t().textMuted }}>
          {`${wordCount()} 字`}
        </Text>
      </View>
    </View>
  );
}
