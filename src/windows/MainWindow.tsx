import { cleanup, computed, Image, keymap, Scroll, Text, View, windowSize } from "nsh";
import appIcon from "../../assets/app-icon-128.png";
import { ResizablePanel, ResizablePanelGroup } from "nsh/base";
import { currentWindow, isAvailable, titleBar } from "nsh/desktop";
import { Icon } from "../components/Icon";
import { UiIconButton } from "../ui";
import { Sidebar } from "../components/Sidebar";
import { Toolbar } from "../components/Toolbar";
import { FolderCard } from "../components/FolderCard";
import { NoteCard } from "../components/NoteCard";
import { QuickCaptureDock } from "../components/QuickCaptureDock";
import { DetailDrawer } from "../components/DetailDrawer";
import { StatusBar } from "../components/StatusBar";
import { MoveDialog } from "../components/MoveDialog";
import { AppDialogs } from "../components/Dialogs";
import { SearchOverlay } from "../components/SearchOverlay";
import { SettingsModal } from "./SettingsModal";
import { METRICS } from "../theme/tokens";
import { computeColumnsForBoardWidth, distributeMasonry } from "../utils/format";
import type { ShinianStoreState } from "../state/store";

export function MainWindow(props: { store: ShinianStoreState }) {
  const { store } = props;
  const t = store.tokens;

  const win = isAvailable ? currentWindow() : null;
  const liveSize = computed(() => {
    const sz = win?.state()?.contentBounds.size;
    if (sz && sz.width > 100 && sz.height > 100) {
      return { width: sz.width, height: sz.height, explicit: true };
    }
    const ws = windowSize();
    return { width: ws.width, height: ws.height, explicit: false };
  });

  const isNarrow = computed(() => liveSize().width < 880);
  const drawerOpen = computed(() => Boolean(store.selectedNoteId()));
  const showBoard = computed(() => !(drawerOpen() && store.drawerExpanded()));
  const effectiveBoardWidth = computed(() => {
    const sb = isNarrow() ? METRICS.sidebarRailWidth : store.sidebarWidth();
    const dr = drawerOpen() && !store.drawerExpanded() ? store.drawerWidth() : 0;
    const available = liveSize().width - sb - dr;
    return Math.max(240, available);
  });
  const cols = () => computeColumnsForBoardWidth(effectiveBoardWidth());
  const masonryColumns = computed(() =>
    distributeMasonry(store.folderCards(), store.notes(), cols(), METRICS.gridGap),
  );
  const tb = () => (win ? win.titleBar() : isAvailable ? titleBar() : { height: 0, left: 0, right: 0 });

  const activeTitle = () => {
    if (store.activeView().kind === "media-clips") return "图片与剪藏";
    return store.currentBook()?.name ?? "全局灵感";
  };

  const isEmpty = () => store.folderCards().length === 0 && store.notes().length === 0;
  const anyModalOpen = () =>
    store.searchOpen() ||
    store.settingsOpen() ||
    Boolean(store.moveDialog()) ||
    Boolean(store.promptDialog()) ||
    Boolean(store.confirmDialog()) ||
    Boolean(store.deleteBookDialog()) ||
    Boolean(store.lightboxPath());

  const unbindSearch = keymap.bind(
    "mod+k",
    () => {
      store.searchOpen.set(true);
    },
    { when: "always", overFocused: true, scope: "app" },
  );
  cleanup(() => unbindSearch());

  return (
    <View
      testID="main-window"
      onKeyDown={(e) => {
        if ((e.modifiers.control || e.modifiers.platform) && e.key.toLowerCase() === "k") {
          store.searchOpen.set(true);
        } else if (e.key === "Escape") {
          if (anyModalOpen()) return;
          if (store.selectedNote()) store.closeNoteDrawer();
        }
      }}
      style={{
        flex: liveSize().explicit ? undefined : 1,
        width: liveSize().explicit ? liveSize().width : "100%",
        height: liveSize().explicit ? liveSize().height : "100%",
        minWidth: 0,
        minHeight: 0,
        backgroundColor: t().bg,
        flexDirection: "column",
      }}
    >
      {/* Top Bar: calm workspace identity on left, theme & settings on right */}
      <View
        desktop={{ windowDrag: true }}
        style={{
          height: Math.max(METRICS.topbarHeight, tb().height),
          paddingLeft: 12 + tb().left,
          paddingRight: 12 + tb().right,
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
          <View
            style={{
              height: 26,
              paddingHorizontal: 8,
              borderRadius: METRICS.radiusSm,
              backgroundColor: t().surface,
              borderWidth: METRICS.hairline,
              borderColor: t().separator,
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
            }}
          >
            <Image
              src={appIcon}
              accessibilityLabel="拾念"
              style={{
                width: 18,
                height: 18,
                borderRadius: METRICS.radiusInner,
              }}
            />
            <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, fontWeight: "500", color: t().text }}>
              {activeTitle()}
            </Text>
          </View>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <UiIconButton
            t={t}
            testID="btn-toggle-theme"
            icon={store.isDark() ? "sun" : "moon"}
            accessibilityLabel={store.isDark() ? "切换为浅色外观" : "切换为深色外观"}
            tooltip={store.isDark() ? "浅色外观" : "深色外观"}
            onPress={() => store.toggleAppearance()}
          />
          <UiIconButton
            t={t}
            icon="palette"
            accessibilityLabel="打开外观设置"
            tooltip="外观设置"
            onPress={() => store.settingsOpen.set(true)}
          />
        </View>
      </View>

      {/* Main Split Body with freely draggable resize handles */}
      <ResizablePanelGroup
        axis="horizontal"
        handleAccessibilityLabel="调整面板宽度"
        handleStyle={{
          width: METRICS.hairline,
          backgroundColor: t().separator,
        }}
        handleThumbStyle={{
          width: 3,
          height: 28,
          borderRadius: 2,
          backgroundColor: t().focusRing,
        }}
        onResize={(e) => {
          const sizes = e.sizes;
          if (!sizes || sizes.length === 0) return;
          if (!isNarrow() && sizes[0] >= 140) {
            store.sidebarWidth.set(Math.round(sizes[0]));
          }
          if (showBoard() && sizes.length >= 2) {
            store.boardWidth.set(Math.round(sizes[1]));
          }
          if (drawerOpen() && !store.drawerExpanded()) {
            const last = sizes[sizes.length - 1];
            if (last >= 260) {
              store.drawerWidth.set(Math.round(last));
            }
          }
        }}
        style={{ flex: 1, minHeight: 0, minWidth: 0 }}
      >
        <ResizablePanel
          size={isNarrow() ? METRICS.sidebarRailWidth : store.sidebarWidth()}
          minSize={isNarrow() ? METRICS.sidebarRailWidth : 148}
          maxSize={isNarrow() ? METRICS.sidebarRailWidth : 320}
          fixed
          style={{ minHeight: 0 }}
        >
          <Sidebar store={store} narrow={isNarrow} />
        </ResizablePanel>

        {/* Center Board Column */}
        <ResizablePanel
          visible={showBoard()}
          minSize={260}
          style={{ flexDirection: "column", minWidth: 0, minHeight: 0 }}
        >
          <View style={{ flex: 1, flexDirection: "column", minWidth: 0, minHeight: 0 }}>
            <Toolbar
              store={store}
              boardWidth={effectiveBoardWidth}
              onFocusQuickCapture={() => {}}
            />

            <Scroll style={{ flex: 1, minHeight: 0 }}>
              <View style={{ paddingHorizontal: METRICS.space4, paddingBottom: METRICS.space4, paddingTop: 2 }}>
                {isEmpty() ? (
                  <View
                    testID="empty-board-state"
                    style={{
                      minHeight: 240,
                      borderRadius: METRICS.radiusCard,
                      borderWidth: METRICS.hairline,
                      borderColor: t().separator,
                      backgroundColor: t().surface,
                      alignItems: "center",
                      justifyContent: "center",
                      padding: 24,
                      gap: 8,
                    }}
                  >
                    <Icon name="folder-open" size={24} color={t().textMuted} />
                    <Text
                      style={{
                        fontFamily: METRICS.fontSerif,
                        fontSize: METRICS.fontLg,
                        fontWeight: "500",
                        color: t().textSecondary,
                      }}
                    >
                      暂无灵感
                    </Text>
                  </View>
                ) : store.viewMode() === "grid" ? (
                  <View
                    testID="notes-grid-view"
                    style={{
                      flexDirection: "row",
                      alignItems: "flex-start",
                      gap: METRICS.gridGap,
                    }}
                  >
                    {masonryColumns().map((column) => (
                      <View
                        style={{
                          flex: 1,
                          minWidth: 0,
                          flexDirection: "column",
                          gap: METRICS.gridGap,
                        }}
                      >
                        {column.map((item) =>
                          item.kind === "folder" ? (
                            <FolderCard folder={item.folder} index={item.index} store={store} />
                          ) : (
                            <NoteCard note={item.note} index={item.index} mode="grid" store={store} />
                          ),
                        )}
                      </View>
                    ))}
                  </View>
                ) : (
                  <View testID="notes-list-view" style={{ gap: 8 }}>
                    {store.folderCards().length > 0 && (
                      <View
                        style={{
                          display: "grid",
                          gridTemplateColumns: `repeat(${Math.min(cols(), 4)}, minmax(0, 1fr))`,
                          gap: 8,
                        }}
                      >
                        {store.folderCards().map((folder, i) => (
                          <FolderCard folder={folder} index={i} store={store} />
                        ))}
                      </View>
                    )}
                    {store.notes().map((note, i) => (
                      <NoteCard note={note} index={i} mode="list" store={store} />
                    ))}
                  </View>
                )}
              </View>
            </Scroll>

            <QuickCaptureDock store={store} hidden={drawerOpen} />
          </View>
        </ResizablePanel>

        <ResizablePanel
          visible={drawerOpen()}
          size={store.drawerExpanded() ? undefined : store.drawerWidth()}
          minSize={280}
          maxSize={store.drawerExpanded() ? undefined : 960}
          fixed={!store.drawerExpanded()}
          style={{ minWidth: 0, minHeight: 0 }}
        >
          {drawerOpen() && <DetailDrawer store={store} />}
        </ResizablePanel>
      </ResizablePanelGroup>

      <StatusBar store={store} />

      <SearchOverlay store={store} />
      <SettingsModal store={store} />
      <MoveDialog store={store} />
      <AppDialogs store={store} />
    </View>
  );
}
