import { Image, Scroll, Text, View } from "nsh";
import appIcon from "../../assets/app-icon-128.png";
import { Button } from "nsh/base";
import { Menu } from "nsh/desktop";
import { Icon } from "./Icon";
import { focusRingStyle, UiIconButton } from "../ui";
import { METRICS } from "../theme/tokens";
import type { Book } from "../services/nativeStore";
import type { ShinianStoreState } from "../state/store";

export function Sidebar(props: { store: ShinianStoreState; narrow: () => boolean }) {
  const { store } = props;
  const t = store.tokens;

  function openNewBookPrompt() {
    store.promptDialog.set({
      title: "新建书目",
      placeholder: "输入书目名称",
      initialValue: "",
      confirmLabel: "创建",
      onConfirm: (val) => {
        const name = val.trim();
        if (!name) return;
        store.promptDialog.set(null);
        store.createBook(name);
      },
    });
  }

  function openBookContextMenu(book: Book) {
    if (book.isSystem) return;
    Menu.popup([
      {
        label: "重命名",
        onSelect: () => {
          store.promptDialog.set({
            title: "重命名书目",
            placeholder: "输入新名称",
            initialValue: book.name,
            confirmLabel: "保存",
            onConfirm: (val) => {
              if (!val.trim()) return;
              store.promptDialog.set(null);
              store.renameBook(book.id, val.trim());
            },
          });
        },
      },
      { label: "上移", onSelect: () => store.moveBookOrder(book.id, -1) },
      { label: "下移", onSelect: () => store.moveBookOrder(book.id, 1) },
      { type: "separator" },
      {
        label: "删除书目",
        destructive: true,
        onSelect: () => store.requestDeleteBook(book),
      },
    ]);
  }

  const globalBook = () => store.books().find((b) => b.id === "global");
  const userBooks = () => store.books().filter((b) => !b.isSystem);

  const isGlobalActive = () =>
    store.activeView().kind === "book" &&
    (store.activeView() as { kind: "book"; bookId: string }).bookId === "global";
  const isMediaActive = () => store.activeView().kind === "media-clips";

  return (
    <View
      testID="sidebar"
      role="navigation"
      accessibilityLabel="导航"
      style={{
        width: "100%",
        flex: 1,
        minWidth: 0,
        backgroundColor: t().sidebar,
        paddingTop: 16,
        paddingBottom: 10,
        paddingHorizontal: 8,
        gap: 14,
        userSelect: "none",
      }}
    >
      {/* Brand Seal */}
      <View
        style={{
          alignItems: "center",
          gap: 6,
          paddingBottom: 2,
        }}
      >
        <Image
          src={appIcon}
          accessibilityLabel="拾念"
          style={{
            width: props.narrow() ? 32 : 40,
            height: props.narrow() ? 32 : 40,
            borderRadius: METRICS.radiusCard,
          }}
        />
        {!props.narrow() && (
          <Text
            style={{
              fontFamily: METRICS.fontSerif,
              fontSize: METRICS.fontBase,
              fontWeight: "600",
              color: t().text,
              letterSpacing: 1.5,
            }}
          >
            拾念
          </Text>
        )}
      </View>

      {/* Primary Views */}
      <View style={{ gap: 2 }}>
        <Button
          testID="nav-global"
          tooltip="全局灵感"
          accessibilityLabel="全局灵感"
          selected={isGlobalActive()}
          onPress={() => store.navigateTo({ kind: "book", bookId: "global", folderId: null })}
          hoverStyle={{ backgroundColor: isGlobalActive() ? t().accentSoftHover : t().fillHover }}
          activeStyle={{ opacity: 0.85 }}
          focusVisibleStyle={focusRingStyle(t())}
          style={{
            height: METRICS.controlHeight,
            paddingHorizontal: props.narrow() ? 0 : 10,
            borderRadius: METRICS.radiusSm,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: props.narrow() ? "center" : "space-between",
            backgroundColor: isGlobalActive() ? t().accentSoft : "transparent",
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Icon
              name="lightbulb"
              size={14}
              color={isGlobalActive() ? t().accentText : t().textSecondary}
            />
            {!props.narrow() && (
              <Text
                style={{
                  fontFamily: METRICS.fontSans,
                  fontSize: METRICS.fontBase,
                  fontWeight: isGlobalActive() ? "500" : "400",
                  color: isGlobalActive() ? t().accentText : t().textSecondary,
                }}
              >
                全局灵感
              </Text>
            )}
          </View>
          {!props.narrow() && (
            <Text style={{ fontFamily: METRICS.fontMono, fontSize: METRICS.fontSm, color: t().textMuted }}>
              {String(globalBook()?.noteCount ?? 0)}
            </Text>
          )}
        </Button>

        <Button
          testID="nav-media-clips"
          tooltip="图片与剪藏"
          accessibilityLabel="图片与剪藏"
          selected={isMediaActive()}
          onPress={() => store.navigateTo({ kind: "media-clips" })}
          hoverStyle={{ backgroundColor: isMediaActive() ? t().accentSoftHover : t().fillHover }}
          activeStyle={{ opacity: 0.85 }}
          focusVisibleStyle={focusRingStyle(t())}
          style={{
            height: METRICS.controlHeight,
            paddingHorizontal: props.narrow() ? 0 : 10,
            borderRadius: METRICS.radiusSm,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: props.narrow() ? "center" : "space-between",
            backgroundColor: isMediaActive() ? t().accentSoft : "transparent",
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Icon
              name="image"
              size={14}
              color={isMediaActive() ? t().accentText : t().textSecondary}
            />
            {!props.narrow() && (
              <Text
                style={{
                  fontFamily: METRICS.fontSans,
                  fontSize: METRICS.fontBase,
                  fontWeight: isMediaActive() ? "500" : "400",
                  color: isMediaActive() ? t().accentText : t().textSecondary,
                }}
              >
                图片与剪藏
              </Text>
            )}
          </View>
          {!props.narrow() && (
            <Text style={{ fontFamily: METRICS.fontMono, fontSize: METRICS.fontSm, color: t().textMuted }}>
              {String(store.mediaClipsCount())}
            </Text>
          )}
        </Button>
      </View>

      {/* Books Section */}
      <View style={{ flex: 1, minHeight: 0, gap: 4 }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: props.narrow() ? "center" : "space-between",
            paddingLeft: props.narrow() ? 0 : 10,
            paddingRight: props.narrow() ? 0 : 2,
            height: 26,
          }}
        >
          {!props.narrow() && (
            <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, fontWeight: "500", color: t().textMuted }}>
              书目
            </Text>
          )}
          <UiIconButton
            t={t}
            testID="btn-new-book"
            icon="plus"
            iconSize={14}
            accessibilityLabel="新建书目"
            tooltip="新建书目"
            onPress={openNewBookPrompt}
          />
        </View>

        <Scroll style={{ flex: 1, minHeight: 0 }}>
          <View style={{ gap: 2 }}>
            {userBooks().map((book) => {
              const active = () =>
                store.activeView().kind === "book" &&
                (store.activeView() as { kind: "book"; bookId: string }).bookId === book.id;
              return (
                <Button
                  testID={`nav-book-${book.id}`}
                  tooltip={book.name}
                  accessibilityLabel={book.name}
                  selected={active()}
                  onPress={() =>
                    store.navigateTo({ kind: "book", bookId: book.id, folderId: null })
                  }
                  onContextMenu={() => openBookContextMenu(book)}
                  hoverStyle={{ backgroundColor: active() ? t().accentSoftHover : t().fillHover }}
                  activeStyle={{ opacity: 0.85 }}
                  focusVisibleStyle={focusRingStyle(t())}
                  style={{
                    height: METRICS.controlHeight,
                    paddingHorizontal: props.narrow() ? 0 : 10,
                    borderRadius: METRICS.radiusSm,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: props.narrow() ? "center" : "space-between",
                    backgroundColor: active() ? t().accentSoft : "transparent",
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
                    <Icon
                      name="book-open"
                      size={14}
                      color={active() ? t().accentText : t().textSecondary}
                    />
                    {!props.narrow() && (
                      <Text
                        style={{
                          fontFamily: METRICS.fontSans,
                          fontSize: METRICS.fontBase,
                          fontWeight: active() ? "500" : "400",
                          color: active() ? t().accentText : t().textSecondary,
                          flex: 1,
                          numberOfLines: 1,
                        }}
                      >
                        {book.name}
                      </Text>
                    )}
                  </View>
                  {!props.narrow() && (
                    <Text
                      style={{
                        fontFamily: METRICS.fontMono,
                        fontSize: METRICS.fontSm,
                        color: active() ? t().accentText : t().textMuted,
                      }}
                    >
                      {String(book.noteCount)}
                    </Text>
                  )}
                </Button>
              );
            })}
          </View>
        </Scroll>
      </View>

      {/* Settings Entry */}
      <View
        style={{
          paddingTop: 8,
          borderTopWidth: METRICS.hairline,
          borderTopColor: t().separator,
        }}
      >
        <Button
          testID="btn-open-settings"
          tooltip="设置"
          accessibilityLabel="设置"
          onPress={() => store.settingsOpen.set(true)}
          hoverStyle={{ backgroundColor: t().fillHover }}
          activeStyle={{ opacity: 0.85 }}
          focusVisibleStyle={focusRingStyle(t())}
          style={{
            height: METRICS.controlHeight,
            paddingHorizontal: props.narrow() ? 0 : 10,
            borderRadius: METRICS.radiusSm,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: props.narrow() ? "center" : "flex-start",
            gap: 8,
          }}
        >
          <Icon name="settings" size={14} color={t().textSecondary} />
          {!props.narrow() && (
            <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontBase, color: t().textSecondary }}>设置</Text>
          )}
        </Button>
      </View>
    </View>
  );
}
