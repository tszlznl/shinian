import { Text, View } from "nsh";
import { Button } from "nsh/base";
import { Icon } from "./Icon";
import { focusRingStyle, UiButton, UiIconButton } from "../ui";
import { METRICS } from "../theme/tokens";
import type { SortMode } from "../services/nativeStore";
import type { ShinianStoreState } from "../state/store";

const SORT_LABELS: Record<SortMode, string> = {
  random: "随机浏览",
  updated_desc: "最近更新",
  created_desc: "最近创建",
  title_asc: "按标题",
};

const SORT_CYCLE: SortMode[] = ["random", "updated_desc", "created_desc", "title_asc"];

export function Toolbar(props: {
  store: ShinianStoreState;
  onFocusQuickCapture: () => void;
  boardWidth?: () => number;
}) {
  const { store } = props;
  const t = store.tokens;
  const compact = () => (props.boardWidth ? props.boardWidth() < 520 : false);
  const ultraCompact = () => (props.boardWidth ? props.boardWidth() < 380 : false);

  function openNewFolderPrompt() {
    store.promptDialog.set({
      title: "新建文件夹",
      placeholder: "输入文件夹名称",
      initialValue: "",
      confirmLabel: "创建",
      onConfirm: (val) => {
        if (!val.trim()) return;
        store.promptDialog.set(null);
        store.createFolder(val.trim());
      },
    });
  }

  function cycleSort() {
    const idx = SORT_CYCLE.indexOf(store.sortBy());
    const next = SORT_CYCLE[(idx + 1) % SORT_CYCLE.length];
    if (next === "random") store.reshuffleNotes();
    store.sortBy.set(next);
    store.refreshAll();
  }

  function createBlankNoteAndOpen() {
    const note = store.createQuickNote({
      title: "新灵感",
      bodyMd: "",
      plainText: "新灵感",
    });
    if (note) {
      store.openNoteDrawer(note.id);
    }
  }

  const isBookView = () => store.activeView().kind === "book";
  const canBack = () => store.historyIndex() > 0;
  const canForward = () => store.historyIndex() < store.history().length - 1;

  return (
    <View
      style={{
        gap: 8,
        paddingHorizontal: METRICS.space4,
        paddingTop: 12,
        paddingBottom: 10,
        userSelect: "none",
      }}
    >
      {/* Row 1: Search + Create + View + Sort */}
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 8,
        }}
      >
        <Button
          testID="btn-open-search"
          accessibilityLabel="搜索灵感"
          onPress={() => store.searchOpen.set(true)}
          hoverStyle={{ borderColor: t().focusRing, backgroundColor: t().fillHover }}
          activeStyle={{ opacity: 0.86 }}
          focusVisibleStyle={focusRingStyle(t())}
          style={{
            height: METRICS.controlHeight,
            flex: 1,
            maxWidth: 236,
            minWidth: compact() ? 96 : 140,
            paddingHorizontal: 10,
            borderRadius: METRICS.radiusSm,
            backgroundColor: t().fill,
            borderWidth: METRICS.hairline,
            borderColor: t().separator,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            overflow: "hidden",
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1, minWidth: 0 }}>
            <Icon name="search" size={14} color={t().textMuted} />
            <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, color: t().textMuted, numberOfLines: 1 }}>搜索灵感</Text>
          </View>
          {!compact() && (
            <Text style={{ fontFamily: METRICS.fontMono, fontSize: METRICS.fontSm, color: t().textMuted }}>
              Ctrl K
            </Text>
          )}
        </Button>

        <UiButton
          t={t}
          testID="btn-new-note"
          variant="secondary"
          size="md"
          accessibilityLabel="新建灵感"
          tooltip={ultraCompact() ? "新建灵感" : undefined}
          onPress={createBlankNoteAndOpen}
        >
          <Icon name="plus" size={14} color={t().textSecondary} />
          {!ultraCompact() && <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontBase, color: t().text }}>新建灵感</Text>}
        </UiButton>

        {isBookView() && (
          <UiButton
            t={t}
            testID="btn-new-folder"
            variant="secondary"
            size="md"
            accessibilityLabel="新建文件夹"
            tooltip={ultraCompact() ? "新建文件夹" : undefined}
            onPress={openNewFolderPrompt}
          >
            <Icon name="folder-plus" size={14} color={t().textSecondary} />
            {!ultraCompact() && <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontBase, color: t().text }}>新建文件夹</Text>}
          </UiButton>
        )}

        <UiIconButton
          t={t}
          testID="btn-toggle-view"
          variant="secondary"
          size="md"
          icon={store.viewMode() === "grid" ? "menu" : "layout-grid"}
          accessibilityLabel={store.viewMode() === "grid" ? "切换为列表视图" : "切换为网格视图"}
          tooltip={store.viewMode() === "grid" ? "列表视图" : "网格视图"}
          onPress={() => store.viewMode.set(store.viewMode() === "grid" ? "list" : "grid")}
        />

        <View style={{ flex: 1, minWidth: 4 }} />

        <UiButton
          t={t}
          testID="btn-cycle-sort"
          variant="ghost"
          size="sm"
          accessibilityLabel={`排序方式 ${SORT_LABELS[store.sortBy()]}`}
          tooltip="切换排序"
          onPress={cycleSort}
        >
          <Icon name="arrow-up-down" size={13} color={t().textMuted} />
          <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, color: t().textMuted }}>{SORT_LABELS[store.sortBy()]}</Text>
        </UiButton>
      </View>

      {/* Row 2: Breadcrumb Bar + Navigation */}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View
          style={{
            flex: 1,
            minWidth: 0,
            height: METRICS.breadcrumbHeight,
            paddingHorizontal: 10,
            borderRadius: METRICS.radiusSm,
            backgroundColor: t().fill,
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            overflow: "hidden",
          }}
        >
          {store.activeView().kind === "media-clips" ? (
            <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, fontWeight: "500", color: t().text }}>
              图片与剪藏
            </Text>
          ) : (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, color: t().textMuted }}>
                {store.currentBook()?.isSystem ? "收件箱" : "书目"}
              </Text>
              <Icon name="chevron-right" size={12} color={t().textMuted} />
              <Button
                accessibilityLabel={store.currentBook()?.name ?? "全局灵感"}
                onPress={() => {
                  const v = store.activeView();
                  if (v.kind === "book") {
                    store.navigateTo({ kind: "book", bookId: v.bookId, folderId: null });
                  }
                }}
                hoverStyle={{ backgroundColor: t().fillHover }}
                focusVisibleStyle={focusRingStyle(t())}
                style={{
                  paddingHorizontal: 4,
                  paddingVertical: 2,
                  borderRadius: METRICS.radiusInner,
                }}
              >
                <Text
                  style={{
                    fontFamily: METRICS.fontSans,
                    fontSize: METRICS.fontSm,
                    fontWeight: store.breadcrumbs().length === 0 ? "500" : "400",
                    color: store.breadcrumbs().length === 0 ? t().text : t().textSecondary,
                  }}
                >
                  {store.currentBook()?.name ?? "全局灵感"}
                </Text>
              </Button>
              {store.breadcrumbs().map((crumb, idx) => {
                const isLast = idx === store.breadcrumbs().length - 1;
                return (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                    <Icon name="chevron-right" size={12} color={t().textMuted} />
                    <Button
                      accessibilityLabel={crumb.name}
                      onPress={() => {
                        const v = store.activeView();
                        if (v.kind === "book") {
                          store.navigateTo({ kind: "book", bookId: v.bookId, folderId: crumb.id });
                        }
                      }}
                      hoverStyle={{ backgroundColor: t().fillHover }}
                      focusVisibleStyle={focusRingStyle(t())}
                      style={{
                        paddingHorizontal: 4,
                        paddingVertical: 2,
                        borderRadius: METRICS.radiusInner,
                      }}
                    >
                      <Text
                        style={{
                          fontFamily: METRICS.fontSans,
                          fontSize: METRICS.fontSm,
                          fontWeight: isLast ? "500" : "400",
                          color: isLast ? t().text : t().textSecondary,
                        }}
                      >
                        {crumb.name}
                      </Text>
                    </Button>
                  </View>
                );
              })}
            </View>
          )}
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
          <UiIconButton
            t={t}
            testID="btn-nav-back"
            icon="chevron-left"
            iconSize={14}
            accessibilityLabel="后退"
            tooltip="后退"
            disabled={!canBack()}
            onPress={() => store.goBack()}
          />
          <UiIconButton
            t={t}
            testID="btn-nav-forward"
            icon="chevron-right"
            iconSize={14}
            accessibilityLabel="前进"
            tooltip="前进"
            disabled={!canForward()}
            onPress={() => store.goForward()}
          />
        </View>
      </View>
    </View>
  );
}
