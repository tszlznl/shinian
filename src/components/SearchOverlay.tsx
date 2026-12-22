import { computed, effect, Scroll, signal, Text, View } from "nsh";
import { Button, Dialog, Input, ToggleGroup } from "nsh/base";
import { Icon } from "./Icon";
import { focusRingStyle, UiButton, UiIconButton, UiSegmentToggle } from "../ui";
import { METRICS } from "../theme/tokens";
import { extractDomain, formatShortTime } from "../utils/format";
import type { SearchFilter } from "../services/nativeStore";
import type { ShinianStoreState } from "../state/store";

export function SearchOverlay(props: { store: ShinianStoreState }) {
  const { store } = props;
  const t = store.tokens;

  const query = signal<string>("");
  const scopeCurrentBook = signal<boolean>(false);
  const filter = signal<SearchFilter>("all");

  effect(() => {
    if (!store.searchOpen()) {
      query.set("");
      filter.set("all");
    }
  });

  const bookNameMap = computed(() => {
    const map = new Map<string, string>();
    for (const b of store.books()) {
      map.set(b.id, b.name);
    }
    return map;
  });

  const hits = computed(() => {
    if (!store.searchOpen()) return [];
    const view = store.activeView();
    const scopedBook =
      scopeCurrentBook() && view.kind === "book" ? view.bookId : null;
    return store.searchNotes(query(), scopedBook, filter());
  });

  return (
    <Dialog
      open={store.searchOpen()}
      animation="fade"
      accessibilityLabel="搜索灵感"
      onOpenChange={(e) => {
        if (!e.open) store.searchOpen.set(false);
      }}
      backdropStyle={{ backgroundColor: t().scrim }}
      style={{ alignItems: "center", justifyContent: "flex-start", paddingTop: 56, paddingHorizontal: 16 }}
    >
      {store.searchOpen() && (
        <View
          testID="search-overlay"
          style={{
            width: 560,
            maxWidth: "100%",
            maxHeight: 500,
            borderRadius: METRICS.radiusPanel,
            backgroundColor: t().surface,
            borderWidth: METRICS.hairline,
            borderColor: t().borderStrong,
            overflow: "hidden",
            flexDirection: "column",
          }}
        >
          {/* Search Input Header */}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              paddingHorizontal: 14,
              height: 46,
              borderBottomWidth: METRICS.hairline,
              borderBottomColor: t().separator,
            }}
          >
            <Icon name="search" size={15} color={t().textMuted} />
            <Input
              testID="search-overlay-input"
              value={query()}
              autoFocus
              placeholder="搜索灵感…"
              onChange={(e) => query.set(e.value)}
              style={{ flex: 1, fontSize: METRICS.fontBase, color: t().text }}
            />
            {query().length > 0 && (
              <UiIconButton
                t={t}
                icon="x"
                iconSize={13}
                accessibilityLabel="清空"
                tooltip="清空"
                onPress={() => query.set("")}
              />
            )}
            <UiButton
              t={t}
              testID="btn-close-search"
              variant="secondary"
              size="sm"
              accessibilityLabel="关闭"
              onPress={() => store.searchOpen.set(false)}
              style={{ height: 26, paddingHorizontal: 8 }}
            >
              <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, color: t().textSecondary }}>关闭</Text>
            </UiButton>
          </View>

          {/* Scope & Filter */}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              paddingHorizontal: 14,
              paddingVertical: 8,
              backgroundColor: t().bg,
              borderBottomWidth: METRICS.hairline,
              borderBottomColor: t().separator,
              userSelect: "none",
            }}
          >
            <ToggleGroup axis="horizontal" style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <UiSegmentToggle
                t={t}
                size="sm"
                label="全部书目"
                pressed={!scopeCurrentBook()}
                onChange={() => scopeCurrentBook.set(false)}
              />
              {store.activeView().kind === "book" && (
                <UiSegmentToggle
                  t={t}
                  size="sm"
                  label={store.currentBook()?.name ?? "当前书目"}
                  pressed={scopeCurrentBook()}
                  onChange={() => scopeCurrentBook.set(true)}
                />
              )}
            </ToggleGroup>

            <ToggleGroup axis="horizontal" style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <UiSegmentToggle t={t} size="sm" testID="filter-all" label="全部" pressed={filter() === "all"} onChange={() => filter.set("all")} />
              <UiSegmentToggle t={t} size="sm" testID="filter-clips" label="摘录" pressed={filter() === "clips"} onChange={() => filter.set("clips")} />
              <UiSegmentToggle t={t} size="sm" testID="filter-images" label="图片" pressed={filter() === "images"} onChange={() => filter.set("images")} />
            </ToggleGroup>
          </View>

          {/* Results List */}
          <Scroll style={{ maxHeight: 380 }}>
            <View style={{ padding: 10, gap: 6 }}>
              {hits().length === 0 ? (
                <View style={{ paddingVertical: 32, alignItems: "center", gap: 6 }}>
                  <Icon name="search" size={20} color={t().textMuted} />
                  <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontBase, color: t().textMuted }}>
                    {query().trim() ? "无匹配结果" : "输入关键词搜索"}
                  </Text>
                </View>
              ) : (
                hits().map((hit, idx) => {
                  const domain = extractDomain(hit.sourceUrl);
                  return (
                    <Button
                      testID={`search-hit-${idx}`}
                      accessibilityLabel={hit.title || hit.excerpt || "无内容"}
                      onPress={() => store.jumpToSearchResult(hit)}
                      hoverStyle={{ backgroundColor: t().fillHover, borderColor: t().focusRing }}
                      activeStyle={{ opacity: 0.86 }}
                      focusVisibleStyle={focusRingStyle(t())}
                      style={{
                        paddingHorizontal: 12,
                        paddingVertical: 9,
                        borderRadius: METRICS.radiusCard,
                        borderWidth: METRICS.hairline,
                        borderColor: t().separator,
                        backgroundColor: t().surface,
                        gap: 4,
                      }}
                    >
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 10,
                          overflow: "hidden",
                        }}
                      >
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1, minWidth: 0, overflow: "hidden" }}>
                          <Text
                            style={{
                              fontFamily: METRICS.fontSans,
                              fontSize: METRICS.fontBase,
                              fontWeight: "600",
                              color: t().text,
                              flex: 1,
                              minWidth: 0,
                              numberOfLines: 1,
                            }}
                          >
                            {hit.title || hit.excerpt || "无内容"}
                          </Text>
                          {hit.attachmentCount > 0 && (
                            <Icon name="image" size={12} color={t().textMuted} />
                          )}
                          {Boolean(hit.sourceUrl) && (
                            <Icon name="link" size={12} color={t().link} />
                          )}
                        </View>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 0 }}>
                          <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, color: t().textMuted }}>
                            {bookNameMap().get(hit.bookId) ?? "全局灵感"}
                          </Text>
                          <Text style={{ fontFamily: METRICS.fontMono, fontSize: METRICS.fontSm, color: t().textMuted }}>
                            {formatShortTime(hit.updatedAt)}
                          </Text>
                        </View>
                      </View>
                      {Boolean(hit.excerpt && hit.excerpt !== hit.title) && (
                        <Text
                          style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, lineHeight: 18, color: t().textSecondary, numberOfLines: 2 }}
                        >
                          {hit.excerpt}
                        </Text>
                      )}
                      {domain !== "" && (
                        <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, color: t().link }}>{domain}</Text>
                      )}
                    </Button>
                  );
                })
              )}
            </View>
          </Scroll>
        </View>
      )}
    </Dialog>
  );
}
