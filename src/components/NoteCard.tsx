import { Image, openUrl, Text, View } from "nsh";
import { Button } from "nsh/base";
import { Menu } from "nsh/desktop";
import { Icon } from "./Icon";
import { focusRingStyle } from "../ui";
import { METRICS } from "../theme/tokens";
import { extractDomain, formatShortTime } from "../utils/format";
import type { NoteSummary } from "../services/nativeStore";
import type { ShinianStoreState, ViewMode } from "../state/store";

export function NoteCard(props: {
  note: NoteSummary;
  index: number;
  mode: ViewMode;
  store: ShinianStoreState;
}) {
  const { note, store } = props;
  const t = store.tokens;
  const selected = () => store.selectedNoteId() === note.id;
  const domain = extractDomain(note.sourceUrl);
  const displayText =
    note.excerpt && note.excerpt.trim().length > 0 ? note.excerpt : note.title || "无内容";

  function openMenu() {
    Menu.popup([
      { label: "编辑", onSelect: () => store.openNoteDrawer(note.id) },
      { label: "复制给 AI", onSelect: () => void store.copyNoteForAi(note.id) },
      {
        label: note.isStarred ? "取消星标" : "加星标",
        onSelect: () => store.saveNoteUpdate({ id: note.id, isStarred: !note.isStarred }),
      },
      {
        label: "移动到",
        onSelect: () =>
          store.moveDialog.set({
            kind: "note",
            id: note.id,
            title: note.title || "无标题",
            currentBookId: note.bookId,
            currentParentId: note.folderId,
          }),
      },
      ...(note.sourceUrl
        ? [
            {
              label: `打开来源 (${domain})`,
              onSelect: () => {
                if (note.sourceUrl) void openUrl(note.sourceUrl);
              },
            },
          ]
        : []),
      { type: "separator" },
      {
        label: "删除灵感",
        destructive: true,
        onSelect: () => store.requestDeleteNote(note.id, note.title),
      },
    ]);
  }

  if (props.mode === "list") {
    return (
      <Button
        testID={`note-card-${props.index}`}
        selected={selected()}
        accessibilityLabel={note.title || "无标题"}
        onPress={() => store.openNoteDrawer(note.id)}
        onContextMenu={openMenu}
        hoverStyle={{ backgroundColor: selected() ? t().accentSoftHover : t().fillHover }}
        activeStyle={{ opacity: 0.88 }}
        focusVisibleStyle={focusRingStyle(t())}
        style={{
          paddingHorizontal: 12,
          paddingVertical: 10,
          borderRadius: METRICS.radiusCard,
          backgroundColor: selected() ? t().accentSoft : t().surface,
          borderWidth: METRICS.hairline,
          borderColor: selected() ? t().focusRing : t().separator,
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
        }}
      >
        <View style={{ flex: 1, gap: 4 }}>
          <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 6 }}>
            {note.isStarred && <Icon name="star" size={13} color={t().folder} />}
            <Text
              style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontBase, lineHeight: 20, color: t().text, flex: 1, numberOfLines: 2 }}
            >
              {displayText}
            </Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Text style={{ fontFamily: METRICS.fontMono, fontSize: METRICS.fontSm, color: t().textMuted }}>
              {formatShortTime(note.updatedAt)}
            </Text>
            {domain !== "" && (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                <Icon name="link" size={12} color={t().link} />
                <Text style={{ fontFamily: METRICS.fontMono, fontSize: METRICS.fontSm, color: t().link }}>
                  {domain}
                </Text>
              </View>
            )}
            {note.attachmentCount > 0 && (
              <Text style={{ fontFamily: METRICS.fontMono, fontSize: METRICS.fontSm, color: t().textMuted }}>
                {`图片 ${note.attachmentCount}`}
              </Text>
            )}
          </View>
        </View>
        {note.coverPath && (
          <Image
            src={note.coverPath}
            style={{
              width: 48,
              height: 48,
              borderRadius: METRICS.radiusInner,
              objectFit: "cover",
            }}
          />
        )}
      </Button>
    );
  }

  return (
    <Button
      testID={`note-card-${props.index}`}
      selected={selected()}
      accessibilityLabel={note.title || "无标题"}
      onPress={() => store.openNoteDrawer(note.id)}
      onContextMenu={openMenu}
      hoverStyle={{ borderColor: t().focusRing }}
      activeStyle={{ opacity: 0.88 }}
      focusVisibleStyle={focusRingStyle(t())}
      style={{
        backgroundColor: selected() ? t().accentSoft : t().surface,
        borderWidth: METRICS.hairline,
        borderColor: selected() ? t().focusRing : t().separator,
        borderRadius: METRICS.radiusCard,
        padding: METRICS.space3,
        gap: METRICS.space2,
      }}
    >
      {note.coverPath && (
        <Image
          src={note.coverPath}
          style={{
            width: "100%",
            height: 88,
            borderRadius: METRICS.radiusInner,
            objectFit: "cover",
          }}
        />
      )}

      <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 6 }}>
        <Text
          style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontBase, lineHeight: 20, color: t().text, flex: 1, numberOfLines: 4 }}
        >
          {displayText}
        </Text>
        {note.isStarred && <Icon name="star" size={13} color={t().folder} />}
      </View>

      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          paddingTop: 2,
        }}
      >
        {domain !== "" ? (
          <Button
            role="link"
            accessibilityLabel={`打开来源 ${domain}`}
            onPress={() => {
              if (note.sourceUrl) void openUrl(note.sourceUrl);
            }}
            hoverStyle={{ opacity: 0.8 }}
            focusVisibleStyle={focusRingStyle(t())}
            style={{ flexDirection: "row", alignItems: "center", gap: 4, flex: 1, borderRadius: METRICS.radiusInner }}
          >
            <Icon name="link" size={12} color={t().link} />
            <Text style={{ fontFamily: METRICS.fontMono, fontSize: METRICS.fontSm, color: t().link, numberOfLines: 1 }}>
              {domain}
            </Text>
          </Button>
        ) : (
          <Text style={{ fontFamily: METRICS.fontMono, fontSize: METRICS.fontSm, color: t().textMuted }}>
            {note.attachmentCount > 0 ? `图片 ${note.attachmentCount}` : store.activeView().kind === "media-clips" ? note.bookName : ""}
          </Text>
        )}
        <Text style={{ fontFamily: METRICS.fontMono, fontSize: METRICS.fontSm, color: t().textMuted }}>
          {formatShortTime(note.updatedAt)}
        </Text>
      </View>
    </Button>
  );
}
