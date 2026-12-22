import { Clipboard, effect, Picker, Scroll, signal, Text, View } from "nsh";
import { Button, Dialog, Input, ToggleGroup } from "nsh/base";
import { TokensPreview } from "../components/TokensPreview";
import { bytesToBase64 } from "../utils/format";
import {
  focusRingStyle,
  UiButton,
  UiIconButton,
  UiSegmentToggle,
  UiSwitch,
  UiTab,
  UiTabs,
} from "../ui";
import {
  EDITOR_FONT_OPTIONS,
  EDITOR_FONT_SIZE_OPTIONS,
  EDITOR_LINE_HEIGHT_OPTIONS,
  EDITOR_PARAGRAPH_SPACING_OPTIONS,
  METRICS,
  PALETTE_META,
} from "../theme/tokens";
import type {
  AppearanceMode,
  DarkPaletteId,
  EditorFontId,
  EditorFontSizeId,
  EditorLineHeightId,
  EditorParagraphSpacingId,
  LightPaletteId,
} from "../services/nativeStore";
import type { ShinianStoreState } from "../state/store";

type SettingsTab = "general" | "data" | "tokens";

export function SettingsModal(props: { store: ShinianStoreState }) {
  const { store } = props;
  const t = store.tokens;

  const activeTab = signal<SettingsTab>("general");
  const dataDirInput = signal<string>(store.config().dataDir);
  const dataDirError = signal<string | null>(null);
  const shortcutInput = signal<string>(store.config().globalShortcut);

  const exportPathInput = signal<string>("");
  const importPathInput = signal<string>("");
  const keepDuplicateCopy = signal<boolean>(false);
  const ioFeedback = signal<string | null>(null);

  effect(() => {
    if (store.settingsOpen()) {
      dataDirInput.set(store.config().dataDir);
      shortcutInput.set(store.config().globalShortcut);
      dataDirError.set(null);
      ioFeedback.set(null);
    }
  });

  function handleSwitchDir(mode: "use_existing" | "migrate_copy") {
    const nextDir = dataDirInput().trim();
    if (!nextDir) {
      dataDirError.set("请输入目录路径");
      return;
    }
    const err = store.switchDataDir(nextDir, mode);
    if (err) {
      dataDirError.set(err);
    } else {
      dataDirError.set(null);
    }
  }

  function handleExport(bookOnly: boolean) {
    const dir = exportPathInput().trim();
    if (!dir) {
      ioFeedback.set("请先输入导出目录路径");
      return;
    }
    try {
      const view = store.activeView();
      const bid = bookOnly && view.kind === "book" ? view.bookId : null;
      const res = store.exportMarkdown(dir, bid);
      ioFeedback.set(`已导出 ${res.notesExported} 条灵感与 ${res.attachmentsExported} 张图片`);
    } catch (e) {
      ioFeedback.set(`导出失败：${e instanceof Error ? e.message : String(e)}`);
    }
  }

  function handleImport() {
    const target = importPathInput().trim();
    if (!target) {
      ioFeedback.set("请先输入目录或 .pmpx 文件路径");
      return;
    }
    try {
      const view = store.activeView();
      const targetBook = view.kind === "book" ? view.bookId : "global";
      const conflict = keepDuplicateCopy() ? "duplicate_copy" : "skip";
      const res = target.toLowerCase().endsWith(".pmpx")
        ? store.importPmpx(target, targetBook, conflict)
        : store.importMarkdown(target, "auto", targetBook, conflict);
      ioFeedback.set(`已导入 ${res.imported} 条，跳过重复 ${res.skipped} 条`);
    } catch (e) {
      ioFeedback.set(`导入失败：${e instanceof Error ? e.message : String(e)}`);
    }
  }

  async function handlePickPmpx() {
    try {
      const picked = await Picker.pickFiles({
        multiple: false,
        filters: [{ name: "笔落写作设定包", extensions: ["pmpx"] }],
      });
      const first = picked[0];
      if (!first || !first.file) {
        if (first?.status === "tooLarge") {
          ioFeedback.set("文件过大，无法读取");
        }
        return;
      }
      const buf = new Uint8Array(await first.file.arrayBuffer());
      const view = store.activeView();
      const targetBook = view.kind === "book" ? view.bookId : "global";
      const conflict = keepDuplicateCopy() ? "duplicate_copy" : "skip";
      const res = store.importPmpxBase64(bytesToBase64(buf), targetBook, conflict);
      ioFeedback.set(`已从 ${first.name} 导入 ${res.imported} 条，跳过重复 ${res.skipped} 条`);
    } catch (e) {
      if (e instanceof Error && e.message) {
        ioFeedback.set(`导入失败：${e.message}`);
      }
    }
  }

  const lightPalettes = PALETTE_META.filter((p) => p.mode === "light");
  const darkPalettes = PALETTE_META.filter((p) => p.mode === "dark");
  const dirChanged = () => dataDirInput().trim() !== store.config().dataDir;

  const cliBinPath = () => {
    const dir = store.config().dataDir;
    const m = dir.match(/^(\/(?:home|Users)\/[^/]+\/)/);
    return m ? `${m[1]}.local/bin/shinian-cli` : "shinian-cli";
  };

  const mcpConfigJson = () =>
    JSON.stringify(
      {
        mcpServers: {
          shinian: {
            command: cliBinPath(),
            args: ["mcp"],
          },
        },
      },
      null,
      2,
    );

  const cliUsageSnippet = () =>
    [
      `${cliBinPath()} books`,
      `${cliBinPath()} search "关键词"`,
      `${cliBinPath()} context --book global`,
      `${cliBinPath()} add --text "新灵感"`,
    ].join("\n");

  async function copyMcpConfig() {
    await Clipboard.writeText(mcpConfigJson());
    ioFeedback.set("已复制 MCP 配置");
    store.showToast("已复制 MCP 配置");
  }

  async function copyCliPath() {
    await Clipboard.writeText(cliBinPath());
    ioFeedback.set("已复制 CLI 路径");
    store.showToast("已复制 CLI 路径");
  }

  async function copyCliUsage() {
    await Clipboard.writeText(cliUsageSnippet());
    ioFeedback.set("已复制 CLI 常用命令");
    store.showToast("已复制 CLI 常用命令");
  }

  return (
    <Dialog
      open={store.settingsOpen()}
      animation="fade"
      accessibilityLabel="设置"
      onOpenChange={(e) => {
        if (!e.open) store.settingsOpen.set(false);
      }}
      backdropStyle={{ backgroundColor: t().scrim }}
      style={{ alignItems: "center", justifyContent: "center", paddingTop: 44, paddingBottom: 20, paddingHorizontal: 16 }}
    >
      {store.settingsOpen() && (
        <View
          testID="settings-modal"
          style={{
            width: 580,
            maxWidth: "100%",
            height: 490,
            maxHeight: "100%",
            borderRadius: METRICS.radiusPanel,
            backgroundColor: t().surface,
            borderWidth: METRICS.hairline,
            borderColor: t().borderStrong,
            overflow: "hidden",
            flexDirection: "column",
          }}
        >
          {/* Clean Header with 3 Focused Tabs */}
          <View
            style={{
              height: 48,
              paddingHorizontal: 16,
              borderBottomWidth: METRICS.hairline,
              borderBottomColor: t().separator,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              userSelect: "none",
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
              <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontLg, fontWeight: "600", color: t().text }}>设置</Text>
              <UiTabs t={t} accessibilityLabel="设置分类">
                <UiTab
                  t={t}
                  testID="btn-tab-general"
                  label="外观与窗口"
                  selected={activeTab() === "general"}
                  onPress={() => activeTab.set("general")}
                />
                <UiTab
                  t={t}
                  testID="btn-tab-data"
                  label="数据与备份"
                  selected={activeTab() === "data"}
                  onPress={() => activeTab.set("data")}
                />
                <UiTab
                  t={t}
                  testID="btn-tab-tokens-preview"
                  label="外观预览"
                  selected={activeTab() === "tokens"}
                  onPress={() => activeTab.set("tokens")}
                />
              </UiTabs>
            </View>

            <UiIconButton
              t={t}
              testID="btn-close-settings"
              icon="x"
              accessibilityLabel="关闭设置"
              tooltip="关闭 (Esc)"
              onPress={() => store.settingsOpen.set(false)}
            />
          </View>

          {/* Body */}
          {activeTab() === "tokens" ? (
            <TokensPreview tokens={t} />
          ) : activeTab() === "data" ? (
            <Scroll style={{ flex: 1, minHeight: 0 }}>
              <View style={{ padding: 16, gap: 14 }}>
                {/* Data Directory */}
                <SectionCard title="本地数据目录" t={t}>
                  <View style={{ gap: 8 }}>
                    <View
                      style={{
                        height: 32,
                        paddingHorizontal: 10,
                        borderRadius: METRICS.radiusSm,
                        backgroundColor: t().surface,
                        borderWidth: METRICS.hairline,
                        borderColor: t().borderStrong,
                        justifyContent: "center",
                      }}
                    >
                      <Input
                        testID="input-data-dir"
                        value={dataDirInput()}
                        onChange={(e) => dataDirInput.set(e.value)}
                        placeholder="数据目录路径"
                        style={{ fontSize: METRICS.fontSm, color: t().text }}
                      />
                    </View>
                    {dirChanged() && (
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <UiButton t={t} size="sm" variant="primary" onPress={() => handleSwitchDir("migrate_copy")}>
                          <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, fontWeight: "500", color: t().onAccent }}>
                            迁移到新目录
                          </Text>
                        </UiButton>
                        <UiButton t={t} size="sm" variant="secondary" onPress={() => handleSwitchDir("use_existing")}>
                          <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, color: t().text }}>打开已有库</Text>
                        </UiButton>
                      </View>
                    )}
                    {Boolean(dataDirError()) && (
                      <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, color: t().danger }}>{dataDirError()}</Text>
                    )}
                  </View>
                </SectionCard>

                {/* Markdown Export */}
                <SectionCard title="导出 Markdown" t={t}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <View
                      style={{
                        flex: 1,
                        height: 32,
                        paddingHorizontal: 10,
                        borderRadius: METRICS.radiusSm,
                        backgroundColor: t().surface,
                        borderWidth: METRICS.hairline,
                        borderColor: t().borderStrong,
                        justifyContent: "center",
                      }}
                    >
                      <Input
                        value={exportPathInput()}
                        onChange={(e) => exportPathInput.set(e.value)}
                        placeholder="导出目录路径"
                        style={{ fontSize: METRICS.fontSm, color: t().text }}
                      />
                    </View>
                    <UiButton t={t} size="sm" variant="primary" onPress={() => handleExport(false)}>
                      <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, fontWeight: "500", color: t().onAccent }}>导出全部</Text>
                    </UiButton>
                    <UiButton t={t} size="sm" variant="secondary" onPress={() => handleExport(true)}>
                      <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, color: t().text }}>当前书目</Text>
                    </UiButton>
                  </View>
                </SectionCard>

                {/* Unified Import (Markdown folder or Biluo 2.0 .pmpx) */}
                <SectionCard title="导入" t={t}>
                  <View style={{ gap: 10 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <View
                        style={{
                          flex: 1,
                          height: 32,
                          paddingHorizontal: 10,
                          borderRadius: METRICS.radiusSm,
                          backgroundColor: t().surface,
                          borderWidth: METRICS.hairline,
                          borderColor: t().borderStrong,
                          justifyContent: "center",
                        }}
                      >
                        <Input
                          testID="input-import-path"
                          value={importPathInput()}
                          onChange={(e) => importPathInput.set(e.value)}
                          placeholder="Markdown 目录或笔落 .pmpx 文件"
                          style={{ fontSize: METRICS.fontSm, color: t().text }}
                        />
                      </View>
                      <UiButton
                        t={t}
                        testID="btn-pick-pmpx"
                        size="sm"
                        variant="secondary"
                        onPress={() => void handlePickPmpx()}
                      >
                        <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, color: t().text }}>选择文件</Text>
                      </UiButton>
                      <UiButton
                        t={t}
                        testID="btn-start-import"
                        size="sm"
                        variant="primary"
                        onPress={handleImport}
                      >
                        <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, fontWeight: "500", color: t().onAccent }}>导入</Text>
                      </UiButton>
                    </View>
                    <UiSwitch
                      t={t}
                      label="遇到重复灵感时保留副本"
                      checked={keepDuplicateCopy()}
                      onChange={(checked) => keepDuplicateCopy.set(checked)}
                    />
                  </View>
                </SectionCard>

                {/* CLI & stdio MCP Server */}
                <SectionCard title="CLI 与 MCP" t={t}>
                  <View style={{ gap: 10 }}>
                    <View
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 8,
                        borderRadius: METRICS.radiusSm,
                        backgroundColor: t().surface,
                        borderWidth: METRICS.hairline,
                        borderColor: t().separator,
                        gap: 4,
                      }}
                    >
                      <Text
                        style={{
                          fontFamily: METRICS.fontMono,
                          fontSize: METRICS.fontSm,
                          color: t().text,
                          numberOfLines: 1,
                        }}
                      >
                        {cliBinPath()}
                      </Text>
                      <Text
                        style={{
                          fontFamily: METRICS.fontMono,
                          fontSize: METRICS.fontSm,
                          color: t().textMuted,
                          numberOfLines: 1,
                        }}
                      >
                        books  folders  list  search  get  add  context  mcp
                      </Text>
                    </View>

                    <View
                      style={{
                        padding: 10,
                        borderRadius: METRICS.radiusSm,
                        backgroundColor: t().surface,
                        borderWidth: METRICS.hairline,
                        borderColor: t().separator,
                      }}
                    >
                      <Text
                        style={{
                          fontFamily: METRICS.fontMono,
                          fontSize: METRICS.fontSm,
                          lineHeight: 18,
                          color: t().textSecondary,
                        }}
                      >
                        {mcpConfigJson()}
                      </Text>
                    </View>

                    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                      <UiButton
                        t={t}
                        testID="btn-copy-mcp-config"
                        size="sm"
                        variant="primary"
                        onPress={() => void copyMcpConfig()}
                      >
                        <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, fontWeight: "500", color: t().onAccent }}>
                          复制 MCP 配置
                        </Text>
                      </UiButton>
                      <UiButton
                        t={t}
                        testID="btn-copy-cli-path"
                        size="sm"
                        variant="secondary"
                        onPress={() => void copyCliPath()}
                      >
                        <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, color: t().text }}>
                          复制 CLI 路径
                        </Text>
                      </UiButton>
                      <UiButton
                        t={t}
                        testID="btn-copy-cli-usage"
                        size="sm"
                        variant="secondary"
                        onPress={() => void copyCliUsage()}
                      >
                        <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, color: t().text }}>
                          复制命令示例
                        </Text>
                      </UiButton>
                    </View>
                  </View>
                </SectionCard>

                {Boolean(ioFeedback()) && (
                  <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, color: t().accentText }}>{ioFeedback()}</Text>
                )}
              </View>
            </Scroll>
          ) : (
            <Scroll style={{ flex: 1, minHeight: 0 }}>
              <View style={{ padding: 16, gap: 14 }}>
                {/* Appearance & Palettes */}
                <SectionCard title="外观" t={t}>
                  <View style={{ gap: 12 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                      <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontBase, color: t().textSecondary }}>模式</Text>
                      <ToggleGroup axis="horizontal" style={{ flexDirection: "row", gap: 6 }}>
                        {(
                          [
                            { id: "system", label: "跟随系统" },
                            { id: "light", label: "浅色" },
                            { id: "dark", label: "深色" },
                          ] as { id: AppearanceMode; label: string }[]
                        ).map((opt) => (
                          <UiSegmentToggle
                            t={t}
                            testID={`btn-appearance-${opt.id}`}
                            label={opt.label}
                            pressed={store.config().appearance === opt.id}
                            onChange={() => store.updateConfig({ appearance: opt.id })}
                          />
                        ))}
                      </ToggleGroup>
                    </View>

                    <View style={{ gap: 6 }}>
                      <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, color: t().textMuted }}>浅色主题</Text>
                      <View style={{ flexDirection: "row", gap: 8 }}>
                        {lightPalettes.map((p) => {
                          const active = () => store.config().lightPalette === p.id;
                          return (
                            <Button
                              testID={`btn-palette-${p.id}`}
                              selected={active()}
                              accessibilityLabel={p.label}
                              onPress={() =>
                                store.updateConfig({
                                  lightPalette: p.id as LightPaletteId,
                                  appearance: "light",
                                })
                              }
                              hoverStyle={{ backgroundColor: active() ? t().accentSoftHover : t().fillHover }}
                              activeStyle={{ opacity: 0.86 }}
                              focusVisibleStyle={focusRingStyle(t())}
                              style={{
                                flex: 1,
                                paddingHorizontal: 10,
                                paddingVertical: 8,
                                borderRadius: METRICS.radiusSm,
                                backgroundColor: active() ? t().accentSoft : t().surface,
                                borderWidth: METRICS.hairline,
                                borderColor: active() ? t().focusRing : t().borderStrong,
                                flexDirection: "row",
                                alignItems: "center",
                                justifyContent: "space-between",
                              }}
                            >
                              <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontBase, fontWeight: active() ? "500" : "400", color: t().text }}>
                                {p.label}
                              </Text>
                              <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                                {p.dots.map((dot) => (
                                  <View
                                    style={{
                                      width: 10,
                                      height: 10,
                                      borderRadius: 5,
                                      backgroundColor: dot,
                                      borderWidth: METRICS.hairline,
                                      borderColor: t().borderStrong,
                                    }}
                                  />
                                ))}
                              </View>
                            </Button>
                          );
                        })}
                      </View>
                    </View>

                    <View style={{ gap: 6 }}>
                      <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, color: t().textMuted }}>深色主题</Text>
                      <View style={{ flexDirection: "row", gap: 8 }}>
                        {darkPalettes.map((p) => {
                          const active = () => store.config().darkPalette === p.id;
                          return (
                            <Button
                              testID={`btn-palette-${p.id}`}
                              selected={active()}
                              accessibilityLabel={p.label}
                              onPress={() =>
                                store.updateConfig({
                                  darkPalette: p.id as DarkPaletteId,
                                  appearance: "dark",
                                })
                              }
                              hoverStyle={{ backgroundColor: active() ? t().accentSoftHover : t().fillHover }}
                              activeStyle={{ opacity: 0.86 }}
                              focusVisibleStyle={focusRingStyle(t())}
                              style={{
                                flex: 1,
                                paddingHorizontal: 10,
                                paddingVertical: 8,
                                borderRadius: METRICS.radiusSm,
                                backgroundColor: active() ? t().accentSoft : t().surface,
                                borderWidth: METRICS.hairline,
                                borderColor: active() ? t().focusRing : t().borderStrong,
                                flexDirection: "row",
                                alignItems: "center",
                                justifyContent: "space-between",
                              }}
                            >
                              <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontBase, fontWeight: active() ? "500" : "400", color: t().text }}>
                                {p.label}
                              </Text>
                              <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                                {p.dots.map((dot) => (
                                  <View
                                    style={{
                                      width: 10,
                                      height: 10,
                                      borderRadius: 5,
                                      backgroundColor: dot,
                                      borderWidth: METRICS.hairline,
                                      borderColor: t().borderStrong,
                                    }}
                                  />
                                ))}
                              </View>
                            </Button>
                          );
                        })}
                      </View>
                    </View>
                  </View>
                </SectionCard>

                {/* Editor Font & Format */}
                <SectionCard title="字体与格式" t={t}>
                  <View style={{ gap: 12 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                      <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontBase, color: t().textSecondary }}>
                        字体
                      </Text>
                      <ToggleGroup
                        accessibilityLabel="编辑字体"
                        style={{
                          flexDirection: "row",
                          gap: 2,
                          padding: 2,
                          borderRadius: METRICS.radiusCard,
                          backgroundColor: t().fill,
                          borderWidth: METRICS.hairline,
                          borderColor: t().separator,
                        }}
                      >
                        {EDITOR_FONT_OPTIONS.map((opt) => (
                          <UiSegmentToggle
                            t={t}
                            testID={`btn-editor-font-${opt.id}`}
                            label={opt.label}
                            pressed={store.config().editorFont === opt.id}
                            onChange={() => store.updateConfig({ editorFont: opt.id as EditorFontId })}
                          />
                        ))}
                      </ToggleGroup>
                    </View>

                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                      <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontBase, color: t().textSecondary }}>
                        字号
                      </Text>
                      <ToggleGroup
                        accessibilityLabel="编辑字号"
                        style={{
                          flexDirection: "row",
                          gap: 2,
                          padding: 2,
                          borderRadius: METRICS.radiusCard,
                          backgroundColor: t().fill,
                          borderWidth: METRICS.hairline,
                          borderColor: t().separator,
                        }}
                      >
                        {EDITOR_FONT_SIZE_OPTIONS.map((opt) => (
                          <UiSegmentToggle
                            t={t}
                            testID={`btn-editor-size-${opt.id}`}
                            label={opt.label}
                            pressed={store.config().editorFontSize === opt.id}
                            onChange={() => store.updateConfig({ editorFontSize: opt.id as EditorFontSizeId })}
                          />
                        ))}
                      </ToggleGroup>
                    </View>

                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                      <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontBase, color: t().textSecondary }}>
                        行距
                      </Text>
                      <ToggleGroup
                        accessibilityLabel="行距格式"
                        style={{
                          flexDirection: "row",
                          gap: 2,
                          padding: 2,
                          borderRadius: METRICS.radiusCard,
                          backgroundColor: t().fill,
                          borderWidth: METRICS.hairline,
                          borderColor: t().separator,
                        }}
                      >
                        {EDITOR_LINE_HEIGHT_OPTIONS.map((opt) => (
                          <UiSegmentToggle
                            t={t}
                            testID={`btn-editor-lh-${opt.id}`}
                            label={opt.label}
                            pressed={store.config().editorLineHeight === opt.id}
                            onChange={() => store.updateConfig({ editorLineHeight: opt.id as EditorLineHeightId })}
                          />
                        ))}
                      </ToggleGroup>
                    </View>

                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                      <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontBase, color: t().textSecondary }}>
                        段间距
                      </Text>
                      <ToggleGroup
                        accessibilityLabel="段间距"
                        style={{
                          flexDirection: "row",
                          gap: 2,
                          padding: 2,
                          borderRadius: METRICS.radiusCard,
                          backgroundColor: t().fill,
                          borderWidth: METRICS.hairline,
                          borderColor: t().separator,
                        }}
                      >
                        {EDITOR_PARAGRAPH_SPACING_OPTIONS.map((opt) => (
                          <UiSegmentToggle
                            t={t}
                            testID={`btn-editor-ps-${opt.id}`}
                            label={opt.label}
                            pressed={store.config().editorParagraphSpacing === opt.id}
                            onChange={() =>
                              store.updateConfig({ editorParagraphSpacing: opt.id as EditorParagraphSpacingId })
                            }
                          />
                        ))}
                      </ToggleGroup>
                    </View>

                    <UiSwitch
                      t={t}
                      testID="switch-editor-indent"
                      label="首行缩进（两字符）"
                      checked={store.config().editorFirstLineIndent}
                      onChange={(checked) => store.updateConfig({ editorFirstLineIndent: checked })}
                    />
                  </View>
                </SectionCard>

                {/* Window & Global Shortcut */}
                <SectionCard title="窗口与快捷键" t={t}>
                  <View style={{ gap: 12 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                      <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontBase, color: t().textSecondary }}>悬浮窗快捷键</Text>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                        <View
                          style={{
                            width: 128,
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
                            value={shortcutInput()}
                            onChange={(e) => shortcutInput.set(e.value)}
                            onSubmit={() => {
                              store.updateConfig({ globalShortcut: shortcutInput().trim() || "Alt+Shift+X" });
                              store.showToast("已更新快捷键");
                            }}
                            style={{ fontSize: METRICS.fontSm, color: t().text }}
                          />
                        </View>
                        <UiButton
                          t={t}
                          size="sm"
                          variant="secondary"
                          onPress={() => {
                            store.updateConfig({ globalShortcut: shortcutInput().trim() || "Alt+Shift+X" });
                            store.showToast("已更新快捷键");
                          }}
                        >
                          <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, color: t().text }}>应用</Text>
                        </UiButton>
                      </View>
                    </View>

                    {store.shortcutRegistered() === false && (
                      <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, color: t().textMuted }}>
                        未获得系统快捷键授权，可通过托盘或状态栏打开悬浮窗
                      </Text>
                    )}

                    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 18 }}>
                      <UiSwitch
                        t={t}
                        testID="switch-close-to-tray"
                        label="关闭时最小化到托盘"
                        checked={store.config().closeToTray}
                        onChange={(checked) => store.updateConfig({ closeToTray: checked })}
                      />
                      <UiSwitch
                        t={t}
                        testID="switch-float-pin-default"
                        label="悬浮窗保持置顶"
                        checked={store.config().floatPinDefault}
                        onChange={(checked) => store.updateConfig({ floatPinDefault: checked })}
                      />
                    </View>
                  </View>
                </SectionCard>
              </View>
            </Scroll>
          )}
        </View>
      )}
    </Dialog>
  );
}

function SectionCard(props: {
  title: string;
  t: ShinianStoreState["tokens"];
  children: any;
}) {
  return (
    <View
      style={{
        padding: 12,
        borderRadius: METRICS.radiusCard,
        backgroundColor: props.t().bg,
        borderWidth: METRICS.hairline,
        borderColor: props.t().separator,
        gap: 10,
      }}
    >
      <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontBase, fontWeight: "600", color: props.t().text }}>
        {props.title}
      </Text>
      {props.children}
    </View>
  );
}
