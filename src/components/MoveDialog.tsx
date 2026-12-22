import { effect, Scroll, signal, Text, View } from "nsh";
import { Button, Dialog } from "nsh/base";
import { Icon } from "./Icon";
import { focusRingStyle, UiButton, UiIconButton } from "../ui";
import { METRICS } from "../theme/tokens";
import type { ShinianStoreState } from "../state/store";

export function MoveDialog(props: { store: ShinianStoreState }) {
  const { store } = props;
  const t = store.tokens;
  const m = store.moveDialog;

  const targetBookId = signal<string>("global");
  const targetFolderId = signal<string | null>(null);

  effect(() => {
    const cur = m();
    if (cur) {
      targetBookId.set(cur.currentBookId || "global");
      targetFolderId.set(cur.currentParentId ?? null);
    }
  });

  const folderTree = () => {
    const cur = m();
    const all = store.listAllFolders(targetBookId());
    const exclude = new Set<string>();
    if (cur && cur.kind === "folder") {
      exclude.add(cur.id);
      // Exclude descendants so a folder cannot be moved into itself.
      let changed = true;
      while (changed) {
        changed = false;
        for (const f of all) {
          if (f.parentId && exclude.has(f.parentId) && !exclude.has(f.id)) {
            exclude.add(f.id);
            changed = true;
          }
        }
      }
    }
    const byParent = new Map<string | null, typeof all>();
    for (const f of all) {
      if (exclude.has(f.id)) continue;
      const key = f.parentId && !exclude.has(f.parentId) ? f.parentId : null;
      const bucket = byParent.get(key) ?? [];
      bucket.push(f);
      byParent.set(key, bucket);
    }
    const out: Array<{ folder: (typeof all)[number]; depth: number }> = [];
    const visit = (parentId: string | null, depth: number) => {
      const list = byParent.get(parentId);
      if (!list) return;
      list.sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
      for (const f of list) {
        out.push({ folder: f, depth });
        visit(f.id, depth + 1);
      }
    };
    visit(null, 0);
    return out;
  };

  return (
    <Dialog
      open={Boolean(m())}
      animation="fade"
      accessibilityLabel={`移动 ${m()?.title ?? ""}`}
      onOpenChange={(e) => {
        if (!e.open) store.moveDialog.set(null);
      }}
      backdropStyle={{ backgroundColor: t().scrim }}
      style={{ alignItems: "center", justifyContent: "center", paddingHorizontal: 16 }}
    >
      {Boolean(m()) && (
        <View
          testID="move-dialog"
          style={{
            width: 420,
            maxWidth: "100%",
            borderRadius: METRICS.radiusPanel,
            backgroundColor: t().surface,
            borderWidth: METRICS.hairline,
            borderColor: t().borderStrong,
            padding: 16,
            gap: 14,
            userSelect: "none",
          }}
        >
          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 8,
              overflow: "hidden",
            }}
          >
            <Text
              style={{
                fontFamily: METRICS.fontSans,
                flex: 1,
                minWidth: 0,
                numberOfLines: 1,
                fontSize: METRICS.fontLg,
                fontWeight: "600",
                color: t().text,
              }}
            >
              {`移动「${m()?.title ?? ""}」`}
            </Text>
            <UiIconButton
              t={t}
              icon="x"
              accessibilityLabel="关闭"
              onPress={() => store.moveDialog.set(null)}
            />
          </View>

          <View style={{ gap: 6 }}>
            <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, color: t().textMuted }}>目标书目</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {store.books().map((b) => {
                const on = () => targetBookId() === b.id;
                return (
                  <Button
                    selected={on()}
                    accessibilityLabel={b.name}
                    onPress={() => {
                      targetBookId.set(b.id);
                      targetFolderId.set(null);
                    }}
                    hoverStyle={{ backgroundColor: on() ? t().accentSoftHover : t().fillHover }}
                    activeStyle={{ opacity: 0.85 }}
                    focusVisibleStyle={focusRingStyle(t())}
                    style={{
                      paddingHorizontal: 10,
                      height: 28,
                      borderRadius: METRICS.radiusSm,
                      backgroundColor: on() ? t().accentSoft : t().fill,
                      borderWidth: METRICS.hairline,
                      borderColor: on() ? t().focusRing : t().borderStrong,
                      justifyContent: "center",
                    }}
                  >
                    <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, color: on() ? t().accentText : t().text }}>
                      {b.name}
                    </Text>
                  </Button>
                );
              })}
            </View>
          </View>

          <View style={{ gap: 6 }}>
            <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, color: t().textMuted }}>目标文件夹</Text>
            <Scroll style={{ maxHeight: 220 }}>
              <View style={{ gap: 4 }}>
                <Button
                  selected={targetFolderId() === null}
                  accessibilityLabel="书目根目录"
                  onPress={() => targetFolderId.set(null)}
                  hoverStyle={{
                    backgroundColor: targetFolderId() === null ? t().accentSoftHover : t().fillHover,
                  }}
                  focusVisibleStyle={focusRingStyle(t())}
                  style={{
                    height: 30,
                    paddingHorizontal: 10,
                    borderRadius: METRICS.radiusSm,
                    backgroundColor: targetFolderId() === null ? t().accentSoft : t().fill,
                    justifyContent: "center",
                  }}
                >
                  <Text
                    style={{
                      fontFamily: METRICS.fontSans,
                      fontSize: METRICS.fontBase,
                      color: targetFolderId() === null ? t().accentText : t().text,
                    }}
                  >
                    根目录
                  </Text>
                </Button>
                {folderTree().map(({ folder: f, depth }) => {
                  const on = () => targetFolderId() === f.id;
                  return (
                    <Button
                      selected={on()}
                      accessibilityLabel={f.name}
                      onPress={() => targetFolderId.set(f.id)}
                      hoverStyle={{ backgroundColor: on() ? t().accentSoftHover : t().fillHover }}
                      focusVisibleStyle={focusRingStyle(t())}
                      style={{
                        height: 30,
                        paddingLeft: 10 + Math.min(depth, 5) * 16,
                        paddingRight: 10,
                        borderRadius: METRICS.radiusSm,
                        backgroundColor: on() ? t().accentSoft : t().fill,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      <Icon name="folder" size={13} color={t().folder} />
                      <Text
                        style={{
                          fontFamily: METRICS.fontSans,
                          flex: 1,
                          minWidth: 0,
                          numberOfLines: 1,
                          fontSize: METRICS.fontBase,
                          color: on() ? t().accentText : t().text,
                        }}
                      >
                        {f.name}
                      </Text>
                    </Button>
                  );
                })}
              </View>
            </Scroll>
          </View>

          <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
            <UiButton t={t} variant="secondary" size="md" onPress={() => store.moveDialog.set(null)}>
              <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontBase, color: t().textSecondary }}>取消</Text>
            </UiButton>
            <UiButton
              t={t}
              testID="btn-move-confirm"
              variant="primary"
              size="md"
              onPress={() => store.executeMove(targetBookId(), targetFolderId())}
            >
              <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontBase, fontWeight: "500", color: t().onAccent }}>移动</Text>
            </UiButton>
          </View>
        </View>
      )}
    </Dialog>
  );
}
