import { Text, View } from "nsh";
import { Button } from "nsh/base";
import { Menu } from "nsh/desktop";
import { Icon } from "./Icon";
import { focusRingStyle } from "../ui";
import { METRICS } from "../theme/tokens";
import { formatShortTime } from "../utils/format";
import type { FolderCard as FolderCardModel } from "../services/nativeStore";
import type { ShinianStoreState } from "../state/store";

export function FolderCard(props: {
  folder: FolderCardModel;
  index: number;
  store: ShinianStoreState;
}) {
  const { folder, store } = props;
  const t = store.tokens;

  function openFolder() {
    store.navigateTo({ kind: "book", bookId: folder.bookId, folderId: folder.id });
  }

  function openMenu() {
    Menu.popup([
      { label: "打开", onSelect: openFolder },
      { label: "复制给 AI", onSelect: () => void store.copyFolderForAi(folder.bookId, folder.id) },
      {
        label: "重命名",
        onSelect: () => {
          store.promptDialog.set({
            title: "重命名文件夹",
            placeholder: "输入新名称",
            initialValue: folder.name,
            confirmLabel: "保存",
            onConfirm: (val) => {
              if (!val.trim()) return;
              store.promptDialog.set(null);
              store.renameFolder(folder.id, val.trim());
            },
          });
        },
      },
      {
        label: "移动到",
        onSelect: () =>
          store.moveDialog.set({
            kind: "folder",
            id: folder.id,
            title: folder.name,
            currentBookId: folder.bookId,
            currentParentId: folder.parentId,
          }),
      },
      { type: "separator" },
      {
        label: "删除文件夹",
        destructive: true,
        onSelect: () => store.requestDeleteFolder(folder),
      },
    ]);
  }

  return (
    <Button
      testID={`folder-card-${props.index}`}
      accessibilityLabel={`文件夹 ${folder.name}，共 ${folder.itemCount} 项`}
      onPress={openFolder}
      onContextMenu={openMenu}
      hoverStyle={{ borderColor: t().focusRing }}
      activeStyle={{ opacity: 0.88 }}
      focusVisibleStyle={focusRingStyle(t())}
      style={{
        backgroundColor: t().surface,
        borderWidth: METRICS.hairline,
        borderColor: t().separator,
        borderRadius: METRICS.radiusCard,
        padding: METRICS.space3,
        gap: METRICS.space2,
        userSelect: "none",
      }}
    >
      {/* Folder Header */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}>
          <Icon name="folder" size={14} color={t().folder} />
          <Text
            style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontBase, fontWeight: "600", color: t().text, flex: 1, numberOfLines: 1 }}
          >
            {folder.name}
          </Text>
        </View>
        <Text style={{ fontFamily: METRICS.fontMono, fontSize: METRICS.fontSm, color: t().textMuted }}>
          {`${folder.itemCount}项`}
        </Text>
      </View>

      {/* Concentric inner preview items (outer 8px, padding 12px -> inner 4px) */}
      {folder.previews.length === 0 ? (
        <View
          style={{
            backgroundColor: t().fill,
            borderRadius: METRICS.radiusInner,
            paddingHorizontal: 8,
            paddingVertical: 7,
          }}
        >
          <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, color: t().textMuted }}>空文件夹</Text>
        </View>
      ) : (
        <View style={{ gap: 6 }}>
          {folder.previews.slice(0, 3).map((item) =>
            item.kind === "folder" ? (
              <View
                style={{
                  backgroundColor: t().fill,
                  borderRadius: METRICS.radiusInner,
                  paddingHorizontal: 8,
                  paddingVertical: 6,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <Icon name="folder" size={13} color={t().folder} />
                <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, color: t().text, flex: 1, numberOfLines: 1 }}>
                  {item.title}
                </Text>
              </View>
            ) : (
              <View
                style={{
                  backgroundColor: t().fill,
                  borderRadius: METRICS.radiusInner,
                  paddingHorizontal: 8,
                  paddingVertical: 6,
                  gap: 3,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                  <Icon name="lightbulb" size={12} color={t().folder} />
                  <Text style={{ fontFamily: METRICS.fontMono, fontSize: METRICS.fontSm, color: t().textMuted }}>
                    {formatShortTime(item.updatedAt)}
                  </Text>
                </View>
                <Text
                  style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, lineHeight: 18, color: t().textSecondary, numberOfLines: 2 }}
                >
                  {item.title && item.excerpt && !item.excerpt.startsWith(item.title) && !item.title.startsWith(item.excerpt)
                    ? `${item.title} ${item.excerpt}`
                    : item.excerpt || item.title || "无内容"}
                </Text>
              </View>
            ),
          )}
        </View>
      )}
    </Button>
  );
}
