import { cleanup, keymap, Picker, signal, Text, View } from "nsh";
import {
  Button,
  createRichEditor,
  Input,
  markdown,
  RichEditor,
  setBlockType,
  setMark,
  StarterKit,
  toggleList,
  toggleMark,
  toggleWrap,
  Toolbar as BaseToolbar,
  unsetMark,
  type RichEditorPastedFiles,
} from "nsh/base";
import { Icon } from "./Icon";
import { focusRingStyle, UiButton, UiFormatToggle, UiIconButton } from "../ui";
import { EDITOR_TEXT_SWATCHES, METRICS } from "../theme/tokens";
import { bytesToBase64 } from "../utils/format";
import { extractPastedImages } from "../utils/paste";
import type { DraftAttachment, ShinianStoreState } from "../state/store";

export function QuickCaptureDock(props: {
  store: ShinianStoreState;
  hidden?: () => boolean;
}) {
  const { store } = props;
  const t = store.tokens;

  const editor = createRichEditor({
    extensions: [StarterKit],
    plugins: [
      markdown({
        blockRules: true,
        inlineRules: true,
        paste: true,
        copyAsMarkdown: true,
      }),
    ],
  });

  const draftAttachments = signal<DraftAttachment[]>([]);
  const showLinkRow = signal<boolean>(false);
  const sourceUrl = signal<string>("");
  const showColorRow = signal<boolean>(false);
  const expanded = signal<boolean>(false);
  const rev = signal<number>(0);

  editor.on("update", () => rev.set(rev() + 1));

  const unbindModEnter = keymap.bind(
    "mod+enter",
    () => {
      if (props.hidden?.() || !editor.isFocused) return;
      handleSave();
    },
    { when: "always", overFocused: true, scope: "app" },
  );

  cleanup(() => {
    unbindModEnter();
    editor.dispose();
  });

  function handlePasteFiles(e: { paste: RichEditorPastedFiles }) {
    const images = extractPastedImages(e.paste, store.showToast);
    if (images.length > 0) {
      draftAttachments.set([...draftAttachments(), ...images]);
    }
  }

  async function pickLocalImages() {
    try {
      const picked = await Picker.pickImages({ multiple: true });
      const next = [...draftAttachments()];
      for (const item of picked) {
        const buf = new Uint8Array(await item.file.arrayBuffer());
        next.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
          name: item.file.name || "photo.png",
          mime: item.file.type || "image/png",
          dataBase64: bytesToBase64(buf),
        });
      }
      draftAttachments.set(next);
    } catch {
      // Picker cancelled
    }
  }

  function handleSave() {
    const plain = editor.getText();
    const md = editor.getMarkdown();
    const json = JSON.stringify(editor.getJSON());
    const saved = store.createQuickNote({
      bodyJson: json,
      bodyMd: md,
      plainText: plain,
      sourceUrl: sourceUrl().trim() || null,
      draftAttachments: draftAttachments(),
    });
    if (!saved) {
      store.showToast("请先输入内容或添加图片");
      return;
    }
    editor.setContent("", "text");
    draftAttachments.set([]);
    sourceUrl.set("");
    showLinkRow.set(false);
    showColorRow.set(false);
  }

  function removeDraftAtt(id: string) {
    draftAttachments.set(draftAttachments().filter((a) => a.id !== id));
  }

  return (
    <View
      testID="quick-capture-dock"
      onKeyDown={(e) => {
        if ((e.modifiers.control || e.modifiers.platform) && e.key === "Enter") {
          handleSave();
        }
      }}
      style={{
        display: props.hidden?.() ? "none" : "flex",
        flexDirection: "column",
        paddingHorizontal: METRICS.space4,
        paddingVertical: 10,
        borderTopWidth: METRICS.hairline,
        borderTopColor: t().separator,
        backgroundColor: t().surface,
        gap: 8,
      }}
    >
      {/* Editor Box (outer radius 6, padding 8 -> inner chip radius 4) */}
      <View
        style={{
          borderRadius: METRICS.radiusSm,
          backgroundColor: t().bg,
          borderWidth: METRICS.hairline,
          borderColor: t().borderStrong,
          paddingHorizontal: 10,
          paddingVertical: 8,
          minHeight: expanded() ? 140 : 48,
          gap: 6,
        }}
      >
        <RichEditor
          testID="quick-capture-input"
          editor={editor}
          placeholder="记录灵感…"
          pasteMaxSize={20 * 1024 * 1024}
          onPasteFiles={handlePasteFiles}
          styles={{
            root: { minHeight: expanded() ? 116 : 30 },
            content: { fontSize: METRICS.fontBase, lineHeight: 20, color: t().text },
            placeholder: { color: t().textMuted },
          }}
        />

        {draftAttachments().length > 0 && (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {draftAttachments().map((att) => (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                  borderRadius: METRICS.radiusInner,
                  backgroundColor: t().fill,
                  borderWidth: METRICS.hairline,
                  borderColor: t().separator,
                }}
              >
                <Icon name="image" size={12} color={t().textSecondary} />
                <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, color: t().textSecondary }}>{att.name}</Text>
                <Button
                  accessibilityLabel={`移除 ${att.name}`}
                  hitSlop={4}
                  onPress={() => removeDraftAtt(att.id)}
                  focusVisibleStyle={focusRingStyle(t())}
                  style={{ borderRadius: METRICS.radiusInner }}
                >
                  <Icon name="x" size={12} color={t().textMuted} />
                </Button>
              </View>
            ))}
          </View>
        )}

        {showLinkRow() && (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              paddingTop: 6,
              borderTopWidth: METRICS.hairline,
              borderTopColor: t().separator,
            }}
          >
            <Icon name="link" size={13} color={t().link} />
            <Input
              testID="quick-source-url"
              value={sourceUrl()}
              onChange={(e) => sourceUrl.set(e.value)}
              placeholder="来源网址"
              style={{ flex: 1, height: 24, fontSize: METRICS.fontSm, color: t().text }}
            />
          </View>
        )}

        {showColorRow() && (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              paddingTop: 6,
              borderTopWidth: METRICS.hairline,
              borderTopColor: t().separator,
            }}
          >
            <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, color: t().textMuted }}>字色</Text>
            {EDITOR_TEXT_SWATCHES.map((sw) => (
              <Button
                accessibilityLabel={sw.label}
                onPress={() => {
                  if (sw.color) {
                    editor.run(setMark("textStyle", { color: sw.color }));
                  } else {
                    editor.run(unsetMark("textStyle"));
                  }
                  showColorRow.set(false);
                }}
                hoverStyle={{ backgroundColor: t().fillHover }}
                focusVisibleStyle={focusRingStyle(t())}
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 2,
                  borderRadius: METRICS.radiusInner,
                  backgroundColor: t().fill,
                }}
              >
                <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, color: sw.color || t().text }}>{sw.label}</Text>
              </Button>
            ))}
          </View>
        )}
      </View>

      {/* Bottom Formatting Toolbar & Save */}
      <View
        style={{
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
            tooltip="标题或正文"
            onPress={() => {
              const isH = editor.isActive("heading");
              editor.run(isH ? setBlockType("paragraph") : setBlockType("heading", { level: 2 }));
              rev.set(rev() + 1);
            }}
            style={{ height: 28, paddingHorizontal: 8, gap: 4 }}
          >
            <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, color: t().textSecondary }}>
              {rev() >= 0 && editor.isActive("heading") ? "标题" : "正文"}
            </Text>
            <Icon name="chevron-down" size={12} color={t().textMuted} />
          </UiButton>

          <UiFormatToggle t={t} icon="bold" accessibilityLabel="加粗" pressed={rev() >= 0 && editor.isActive("bold")} onChange={() => { editor.run(toggleMark("bold")); rev.set(rev() + 1); }} />
          <UiFormatToggle t={t} icon="italic" accessibilityLabel="斜体" pressed={rev() >= 0 && editor.isActive("italic")} onChange={() => { editor.run(toggleMark("italic")); rev.set(rev() + 1); }} />
          <UiFormatToggle t={t} icon="underline" accessibilityLabel="下划线" pressed={rev() >= 0 && editor.isActive("underline")} onChange={() => { editor.run(toggleMark("underline")); rev.set(rev() + 1); }} />
          <UiFormatToggle t={t} icon="strikethrough" accessibilityLabel="删除线" pressed={rev() >= 0 && editor.isActive("strike")} onChange={() => { editor.run(toggleMark("strike")); rev.set(rev() + 1); }} />
          <UiFormatToggle t={t} icon="list" accessibilityLabel="无序列表" pressed={rev() >= 0 && editor.isActive("bulletList")} onChange={() => { editor.run(toggleList("bulletList", "listItem")); rev.set(rev() + 1); }} />
          <UiFormatToggle t={t} icon="list-ordered" accessibilityLabel="有序列表" pressed={rev() >= 0 && editor.isActive("orderedList")} onChange={() => { editor.run(toggleList("orderedList", "listItem")); rev.set(rev() + 1); }} />
          <UiFormatToggle t={t} icon="list-todo" accessibilityLabel="待办" pressed={rev() >= 0 && editor.isActive("taskList")} onChange={() => { editor.run(toggleList("taskList", "taskItem")); rev.set(rev() + 1); }} />
          <UiFormatToggle t={t} icon="quote" accessibilityLabel="引用" pressed={rev() >= 0 && editor.isActive("blockquote")} onChange={() => { editor.run(toggleWrap("blockquote")); rev.set(rev() + 1); }} />
          <UiFormatToggle t={t} icon="palette" accessibilityLabel="字色" pressed={showColorRow()} onChange={() => showColorRow.set(!showColorRow())} />
          <UiIconButton t={t} icon="image" accessibilityLabel="插入图片" tooltip="插入图片" selected={draftAttachments().length > 0} onPress={() => void pickLocalImages()} />
          <UiFormatToggle t={t} icon="link" accessibilityLabel="来源网址" pressed={showLinkRow()} onChange={() => showLinkRow.set(!showLinkRow())} />
        </BaseToolbar>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <UiIconButton
            t={t}
            icon={expanded() ? "minimize-2" : "maximize-2"}
            accessibilityLabel={expanded() ? "收起输入区" : "展开输入区"}
            tooltip={expanded() ? "收起" : "展开"}
            onPress={() => expanded.set(!expanded())}
          />
          <UiButton
            t={t}
            testID="btn-quick-save"
            variant="primary"
            size="sm"
            accessibilityLabel="保存"
            tooltip="保存 (Ctrl+Enter)"
            onPress={handleSave}
            style={{ paddingHorizontal: 14 }}
          >
            <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, fontWeight: "500", color: t().onAccent }}>保存</Text>
          </UiButton>
        </View>
      </View>
    </View>
  );
}
