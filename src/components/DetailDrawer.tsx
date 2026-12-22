import { cleanup, effect, Image, openUrl, Picker, signal, Scroll, Text, View } from "nsh";
import {
  Button,
  createRichEditor,
  Input,
  RichEditor,
  setBlockType,
  StarterKit,
  toggleList,
  toggleMark,
  toggleWrap,
  Toolbar as BaseToolbar,
  type RichEditorPastedFiles,
} from "nsh/base";
import { Icon } from "./Icon";
import { focusRingStyle, UiButton, UiFormatToggle, UiIconButton } from "../ui";
import { METRICS, resolveEditorTypography } from "../theme/tokens";
import { bytesToBase64, extractDomain, formatFullTime } from "../utils/format";
import { extractPastedImages } from "../utils/paste";
import type { ShinianStoreState } from "../state/store";

export function DetailDrawer(props: { store: ShinianStoreState }) {
  const { store } = props;
  const t = store.tokens;
  const note = store.selectedNote;

  const titleVal = signal<string>("");
  const sourceUrlVal = signal<string>("");
  const showSourceEditor = signal<boolean>(false);
  const wordCount = signal<number>(0);
  const rev = signal<number>(0);

  const editor = createRichEditor({
    extensions: [StarterKit],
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
    const plain = editor.getText();
    const md = editor.getMarkdown();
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

  store.registerDrawerFlush(() => flushSaveFor(loadedId));

  const offUpdate = editor.on("update", () => {
    if (disposed) return;
    rev.set(rev() + 1);
    wordCount.set(editor.getText().trim().length);
    if (editor.revision <= suppressUntilRev) {
      return;
    }
    if (loadedId && note()?.id === loadedId) {
      scheduleSave();
    }
  });

  cleanup(() => {
    flushSaveFor(loadedId);
    disposed = true;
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
      wordCount.set(cur.plainText.trim().length);
    }
  });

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
          paddingHorizontal: 16,
          borderBottomWidth: METRICS.hairline,
          borderBottomColor: t().separator,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          userSelect: "none",
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={{ fontFamily: METRICS.fontMono, fontSize: METRICS.fontSm, color: t().textMuted }}>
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

      {/* Scrollable Editor + Attachment Gallery */}
      <Scroll style={{ flex: 1, minHeight: 0 }}>
        <View
          style={{
            padding: 20,
            gap: 14,
            maxWidth: store.drawerExpanded() ? 720 : undefined,
            width: "100%",
            alignSelf: "center",
          }}
        >
          {/* Source URL Bar (clean 0.5px hairline border, no colored left stripe) */}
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

          {/* RichEditor Body */}
          <View style={{ minHeight: 220 }}>
            <RichEditor
              testID="drawer-body-editor"
              editor={editor}
              placeholder="开始写作…"
              pasteMaxSize={20 * 1024 * 1024}
              onPasteFiles={handlePasteFiles}
              styles={{
                root: { minHeight: 220 },
                content: {
                  fontFamily: editorType().fontFamily,
                  fontSize: editorType().fontSize,
                  lineHeight: editorType().lineHeight,
                  color: t().text,
                },
                nodes: {
                  paragraph: {
                    marginBottom: editorType().paragraphSpacing,
                    textIndent: editorType().firstLineIndent ? "2em" : 0,
                  },
                },
                placeholder: { color: t().textMuted },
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
              rev.set(rev() + 1);
            }}
            style={{ height: 26, paddingHorizontal: 6, gap: 3 }}
          >
            <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, color: t().textSecondary }}>
              {rev() >= 0 && editor.isActive("heading") ? "标题" : "正文"}
            </Text>
            <Icon name="chevron-down" size={12} color={t().textMuted} />
          </UiButton>
          <UiFormatToggle t={t} compact icon="bold" accessibilityLabel="加粗" pressed={rev() >= 0 && editor.isActive("bold")} onChange={() => { editor.run(toggleMark("bold")); rev.set(rev() + 1); }} />
          <UiFormatToggle t={t} compact icon="italic" accessibilityLabel="斜体" pressed={rev() >= 0 && editor.isActive("italic")} onChange={() => { editor.run(toggleMark("italic")); rev.set(rev() + 1); }} />
          <UiFormatToggle t={t} compact icon="list" accessibilityLabel="无序列表" pressed={rev() >= 0 && editor.isActive("bulletList")} onChange={() => { editor.run(toggleList("bulletList", "listItem")); rev.set(rev() + 1); }} />
          <UiFormatToggle t={t} compact icon="list-todo" accessibilityLabel="待办" pressed={rev() >= 0 && editor.isActive("taskList")} onChange={() => { editor.run(toggleList("taskList", "taskItem")); rev.set(rev() + 1); }} />
          <UiFormatToggle t={t} compact icon="quote" accessibilityLabel="引用" pressed={rev() >= 0 && editor.isActive("blockquote")} onChange={() => { editor.run(toggleWrap("blockquote")); rev.set(rev() + 1); }} />
          <UiIconButton t={t} icon="image" iconSize={13} accessibilityLabel="插入图片" tooltip="插入图片" selected={(note()?.attachments.length ?? 0) > 0} onPress={() => void pickImages()} />
          <UiFormatToggle t={t} compact icon="link" accessibilityLabel="来源链接" pressed={showSourceEditor()} onChange={() => showSourceEditor.set(!showSourceEditor())} />
        </BaseToolbar>
        <Text style={{ fontFamily: METRICS.fontMono, fontSize: METRICS.fontSm, color: t().textMuted }}>
          {`${wordCount()} 字`}
        </Text>
      </View>
    </View>
  );
}
