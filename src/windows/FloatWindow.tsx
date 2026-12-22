import { cleanup, Image, keymap, Picker, signal, Text, View } from "nsh";
import appIcon from "../../assets/app-icon-128.png";
import { currentWindow, isAvailable } from "nsh/desktop";
import {
  Button,
  createRichEditor,
  markdown,
  RichEditor,
  StarterKit,
  toggleList,
  toggleMark,
  toggleWrap,
  Toolbar as BaseToolbar,
  type RichEditorPastedFiles,
} from "nsh/base";
import { Icon } from "../components/Icon";
import { focusRingStyle, UiButton, UiFormatToggle, UiIconButton } from "../ui";
import { METRICS } from "../theme/tokens";
import { bytesToBase64 } from "../utils/format";
import { extractPastedImages } from "../utils/paste";
import type { DraftAttachment, ShinianStoreState } from "../state/store";

export function FloatWindowContent(props: { store: ShinianStoreState }) {
  const { store } = props;
  const t = store.tokens;
  const win = isAvailable ? currentWindow() : null;
  const bounds = () => {
    const sz = win?.state()?.contentBounds.size;
    if (sz && sz.width > 100 && sz.height > 100) return sz;
    return { width: 420, height: 250 };
  };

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

  const targetBookId = signal<string>("global");
  const draftAttachments = signal<DraftAttachment[]>([]);
  const rev = signal<number>(0);

  editor.on("update", () => rev.set(rev() + 1));

  const unbindModEnter = keymap.bind(
    "mod+enter",
    () => {
      if (!editor.isFocused) return;
      handleSave();
    },
    { when: "always", overFocused: true, scope: "app" },
  );

  cleanup(() => {
    unbindModEnter();
    editor.dispose();
  });

  const effectiveBook = () =>
    store.books().find((b) => b.id === targetBookId()) ??
    store.books().find((b) => b.id === "global") ??
    null;

  function cycleTargetBook() {
    const list = store.books();
    if (list.length === 0) return;
    const curId = effectiveBook()?.id ?? "global";
    const idx = list.findIndex((b) => b.id === curId);
    const next = list[(idx + 1) % list.length];
    targetBookId.set(next.id);
  }

  const targetBookName = () => effectiveBook()?.name ?? "全局灵感";

  function handlePasteFiles(e: { paste: RichEditorPastedFiles }) {
    const images = extractPastedImages(e.paste, store.showToast);
    if (images.length > 0) {
      draftAttachments.set([...draftAttachments(), ...images]);
    }
  }

  async function pickImage() {
    try {
      const picked = await Picker.pickImages({ multiple: true });
      const next = [...draftAttachments()];
      for (const item of picked) {
        const buf = new Uint8Array(await item.file.arrayBuffer());
        next.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
          name: item.file.name || "image.png",
          mime: item.file.type || "image/png",
          dataBase64: bytesToBase64(buf),
        });
      }
      draftAttachments.set(next);
    } catch {
      // Cancelled
    }
  }

  function handleSave() {
    const plain = editor.getText();
    const md = editor.getMarkdown();
    const json = JSON.stringify(editor.getJSON());
    const resolvedBookId = effectiveBook()?.id ?? "global";
    try {
      const saved = store.createQuickNote({
        bookId: resolvedBookId,
        folderId: null,
        bodyJson: json,
        bodyMd: md,
        plainText: plain,
        draftAttachments: draftAttachments(),
      });
      if (!saved) return;
      editor.setContent("", "text");
      draftAttachments.set([]);
      store.showToast(`已保存到「${targetBookName()}」`);
      if (!store.floatPinned()) {
        store.floatOpen.set(false);
      }
    } catch (e) {
      store.showToast(e instanceof Error ? e.message : "保存失败");
    }
  }

  return (
    <View
      testID="float-window"
      onKeyDown={(e) => {
        if ((e.modifiers.control || e.modifiers.platform) && e.key === "Enter") {
          handleSave();
        } else if (e.key === "Escape") {
          store.floatOpen.set(false);
        }
      }}
      style={{
        width: bounds().width,
        height: bounds().height,
        minWidth: 0,
        minHeight: 0,
        backgroundColor: t().surface,
        borderWidth: METRICS.hairline,
        borderColor: t().borderStrong,
        overflow: "hidden",
        flexDirection: "column",
      }}
    >
      {/* Top Drag Header */}
      <View
        desktop={{ windowDrag: true }}
        style={{
          height: 36,
          paddingHorizontal: 10,
          backgroundColor: t().sidebar,
          borderBottomWidth: METRICS.hairline,
          borderBottomColor: t().separator,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          userSelect: "none",
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Image
            src={appIcon}
            accessibilityLabel="拾念"
            style={{
              width: 20,
              height: 20,
              borderRadius: METRICS.radiusInner,
            }}
          />
          <UiButton
            t={t}
            variant="secondary"
            size="sm"
            accessibilityLabel={`目标书目 ${targetBookName()}`}
            onPress={cycleTargetBook}
            style={{ height: 24, paddingHorizontal: 8, gap: 4 }}
          >
            <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, color: t().textSecondary }}>
              {targetBookName()}
            </Text>
            <Icon name="chevron-down" size={12} color={t().textMuted} />
          </UiButton>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
          <UiIconButton
            t={t}
            icon="pin"
            iconSize={13}
            accessibilityLabel={store.floatPinned() ? "取消置顶" : "保持置顶"}
            tooltip={store.floatPinned() ? "取消置顶" : "保持置顶"}
            selected={store.floatPinned()}
            onPress={() => store.floatPinned.set(!store.floatPinned())}
          />
          <UiIconButton
            t={t}
            icon="x"
            iconSize={13}
            accessibilityLabel="关闭"
            tooltip="关闭 (Esc)"
            onPress={() => store.floatOpen.set(false)}
          />
        </View>
      </View>

      {/* Compact Editor Area */}
      <View style={{ flex: 1, minHeight: 0, padding: 12, gap: 6, backgroundColor: t().bg }}>
        <RichEditor
          testID="float-capture-input"
          editor={editor}
          placeholder="记录灵感…"
          pasteMaxSize={20 * 1024 * 1024}
          onPasteFiles={handlePasteFiles}
          styles={{
            root: { flex: 1 },
            content: { fontSize: METRICS.fontBase, lineHeight: 20, color: t().text },
            placeholder: { color: t().textMuted },
          }}
        />
        {draftAttachments().length > 0 && (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {draftAttachments().map((a) => (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                  paddingHorizontal: 6,
                  paddingVertical: 2,
                  borderRadius: METRICS.radiusInner,
                  backgroundColor: t().fill,
                }}
              >
                <Icon name="image" size={12} color={t().textSecondary} />
                <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, color: t().textSecondary }}>{a.name}</Text>
                <Button
                  accessibilityLabel={`移除 ${a.name}`}
                  hitSlop={4}
                  onPress={() =>
                    draftAttachments.set(draftAttachments().filter((x) => x.id !== a.id))
                  }
                  focusVisibleStyle={focusRingStyle(t())}
                  style={{ borderRadius: METRICS.radiusInner }}
                >
                  <Icon name="x" size={12} color={t().textMuted} />
                </Button>
              </View>
            ))}
          </View>
        )}
      </View>

      {/* Bottom Action Bar */}
      <View
        style={{
          height: 38,
          paddingHorizontal: 10,
          borderTopWidth: METRICS.hairline,
          borderTopColor: t().separator,
          backgroundColor: t().surface,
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
          <UiFormatToggle t={t} compact icon="bold" accessibilityLabel="加粗" pressed={rev() >= 0 && editor.isActive("bold")} onChange={() => { editor.run(toggleMark("bold")); rev.set(rev() + 1); }} />
          <UiFormatToggle t={t} compact icon="list" accessibilityLabel="无序列表" pressed={rev() >= 0 && editor.isActive("bulletList")} onChange={() => { editor.run(toggleList("bulletList", "listItem")); rev.set(rev() + 1); }} />
          <UiFormatToggle t={t} compact icon="quote" accessibilityLabel="引用" pressed={rev() >= 0 && editor.isActive("blockquote")} onChange={() => { editor.run(toggleWrap("blockquote")); rev.set(rev() + 1); }} />
          <UiIconButton t={t} icon="image" iconSize={13} accessibilityLabel="插入图片" tooltip="插入图片" selected={draftAttachments().length > 0} onPress={() => void pickImage()} />
        </BaseToolbar>

        <UiButton
          t={t}
          testID="btn-float-save"
          variant="primary"
          size="sm"
          accessibilityLabel="保存"
          onPress={handleSave}
          style={{ height: 26, paddingHorizontal: 12 }}
        >
          <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, fontWeight: "500", color: t().onAccent }}>保存</Text>
        </UiButton>
      </View>
    </View>
  );
}
