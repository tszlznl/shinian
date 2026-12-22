import { effect, Image, signal, Text, View } from "nsh";
import { Button, Dialog, Input } from "nsh/base";
import { focusRingStyle, UiButton, UiIconButton } from "../ui";
import { METRICS } from "../theme/tokens";
import type { ShinianStoreState } from "../state/store";

export function AppDialogs(props: { store: ShinianStoreState }) {
  const { store } = props;
  const t = store.tokens;
  const promptVal = signal<string>("");

  effect(() => {
    const p = store.promptDialog();
    if (p) promptVal.set(p.initialValue);
  });

  return (
    <View>
      {/* Prompt Dialog */}
      <Dialog
        open={Boolean(store.promptDialog())}
        animation="fade"
        accessibilityLabel={store.promptDialog()?.title ?? "输入名称"}
        onOpenChange={(e) => {
          if (!e.open) store.promptDialog.set(null);
        }}
        backdropStyle={{ backgroundColor: t().scrim }}
        style={{ alignItems: "center", justifyContent: "center", paddingHorizontal: 16 }}
      >
        {store.promptDialog() && (
          <View
            testID="prompt-dialog"
            style={{
              width: 360,
              maxWidth: "100%",
              borderRadius: METRICS.radiusPanel,
              backgroundColor: t().surface,
              borderWidth: METRICS.hairline,
              borderColor: t().borderStrong,
              padding: 16,
              gap: 14,
            }}
          >
            <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontLg, fontWeight: "600", color: t().text }}>
              {store.promptDialog()!.title}
            </Text>
            <View
              style={{
                height: 34,
                paddingHorizontal: 10,
                borderRadius: METRICS.radiusSm,
                backgroundColor: t().bg,
                borderWidth: METRICS.hairline,
                borderColor: t().focusRing,
                justifyContent: "center",
              }}
            >
              <Input
                testID="input-dialog-value"
                value={promptVal()}
                autoFocus
                placeholder={store.promptDialog()!.placeholder}
                onChange={(e) => promptVal.set(e.value)}
                onSubmit={() => store.promptDialog()?.onConfirm(promptVal())}
                style={{ fontSize: METRICS.fontBase, color: t().text }}
              />
            </View>
            <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
              <UiButton t={t} variant="secondary" size="md" onPress={() => store.promptDialog.set(null)}>
                <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontBase, color: t().textSecondary }}>取消</Text>
              </UiButton>
              <UiButton
                t={t}
                testID="btn-dialog-confirm"
                variant="primary"
                size="md"
                onPress={() => store.promptDialog()?.onConfirm(promptVal())}
              >
                <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontBase, fontWeight: "500", color: t().onAccent }}>
                  {store.promptDialog()!.confirmLabel}
                </Text>
              </UiButton>
            </View>
          </View>
        )}
      </Dialog>

      {/* Safe Book Deletion AlertDialog */}
      <Dialog
        open={Boolean(store.deleteBookDialog())}
        role="alertdialog"
        animation="fade"
        accessibilityLabel={
          store.deleteBookDialog() ? `删除书目 ${store.deleteBookDialog()!.book.name}` : "删除书目"
        }
        onOpenChange={(e) => {
          if (!e.open) store.deleteBookDialog.set(null);
        }}
        backdropStyle={{ backgroundColor: t().scrim }}
        style={{ alignItems: "center", justifyContent: "center", paddingHorizontal: 16 }}
      >
        {store.deleteBookDialog() && (
          <View
            testID="delete-book-dialog"
            style={{
              width: 400,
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
            <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontLg, fontWeight: "600", color: t().text }}>
              {`删除「${store.deleteBookDialog()!.book.name}」`}
            </Text>
            <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontBase, lineHeight: 20, color: t().textSecondary }}>
              {`包含 ${store.deleteBookDialog()!.counts.folderCount} 个文件夹和 ${store.deleteBookDialog()!.counts.noteCount} 条灵感。`}
            </Text>
            <View style={{ gap: 8 }}>
              <Button
                testID="btn-delete-book-move"
                accessibilityLabel="将灵感移入全局灵感后删除"
                onPress={() => store.confirmDeleteBook("move_to_global")}
                hoverStyle={{ backgroundColor: t().accentSoftHover }}
                activeStyle={{ opacity: 0.85 }}
                focusVisibleStyle={focusRingStyle(t())}
                style={{
                  padding: 10,
                  borderRadius: METRICS.radiusSm,
                  backgroundColor: t().accentSoft,
                  borderWidth: METRICS.hairline,
                  borderColor: t().focusRing,
                }}
              >
                <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontBase, fontWeight: "500", color: t().accentText }}>
                  将灵感移入「全局灵感」并删除
                </Text>
              </Button>
              <Button
                testID="btn-delete-book-cascade"
                accessibilityLabel="删除书目及全部内容"
                onPress={() => store.confirmDeleteBook("cascade")}
                hoverStyle={{ backgroundColor: t().fillHover }}
                activeStyle={{ opacity: 0.85 }}
                focusVisibleStyle={focusRingStyle(t())}
                style={{
                  padding: 10,
                  borderRadius: METRICS.radiusSm,
                  backgroundColor: t().fill,
                  borderWidth: METRICS.hairline,
                  borderColor: t().danger,
                }}
              >
                <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontBase, fontWeight: "500", color: t().danger }}>
                  删除书目及全部内容
                </Text>
              </Button>
            </View>
            <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
              <UiButton t={t} variant="secondary" size="sm" onPress={() => store.deleteBookDialog.set(null)}>
                <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontBase, color: t().textSecondary }}>取消</Text>
              </UiButton>
            </View>
          </View>
        )}
      </Dialog>

      {/* Generic Confirm AlertDialog */}
      <Dialog
        open={Boolean(store.confirmDialog())}
        role="alertdialog"
        animation="fade"
        accessibilityLabel={store.confirmDialog()?.title ?? "确认"}
        accessibilityDescription={store.confirmDialog()?.message}
        onOpenChange={(e) => {
          if (!e.open) store.confirmDialog.set(null);
        }}
        backdropStyle={{ backgroundColor: t().scrim }}
        style={{ alignItems: "center", justifyContent: "center", paddingHorizontal: 16 }}
      >
        {store.confirmDialog() && (
          <View
            testID="confirm-dialog"
            style={{
              width: 370,
              maxWidth: "100%",
              borderRadius: METRICS.radiusPanel,
              backgroundColor: t().surface,
              borderWidth: METRICS.hairline,
              borderColor: t().borderStrong,
              padding: 16,
              gap: 14,
            }}
          >
            <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontLg, fontWeight: "600", color: t().text }}>
              {store.confirmDialog()!.title}
            </Text>
            <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontBase, lineHeight: 20, color: t().textSecondary }}>
              {store.confirmDialog()!.message}
            </Text>
            <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
              <UiButton t={t} variant="secondary" size="md" onPress={() => store.confirmDialog.set(null)}>
                <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontBase, color: t().textSecondary }}>取消</Text>
              </UiButton>
              <UiButton
                t={t}
                testID="btn-confirm-ok"
                variant={store.confirmDialog()!.destructive ? "danger" : "primary"}
                size="md"
                onPress={() => store.confirmDialog()?.onConfirm()}
              >
                <Text
                  style={{
                    fontFamily: METRICS.fontSans,
                    fontSize: METRICS.fontBase,
                    fontWeight: "500",
                    color: store.confirmDialog()!.destructive ? t().sealText : t().onAccent,
                  }}
                >
                  {store.confirmDialog()!.confirmLabel}
                </Text>
              </UiButton>
            </View>
          </View>
        )}
      </Dialog>

      {/* Image Lightbox */}
      <Dialog
        open={Boolean(store.lightboxPath())}
        animation="fade"
        accessibilityLabel="图片预览"
        onOpenChange={(e) => {
          if (!e.open) store.lightboxPath.set(null);
        }}
        backdropStyle={{ backgroundColor: t().scrim }}
        style={{ alignItems: "center", justifyContent: "center", padding: 16 }}
      >
        {store.lightboxPath() && (
          <View
            style={{
              padding: 12,
              borderRadius: METRICS.radiusPanel,
              backgroundColor: t().surface,
              borderWidth: METRICS.hairline,
              borderColor: t().borderStrong,
              gap: 10,
              maxWidth: "100%",
              maxHeight: "100%",
            }}
          >
            <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
              <UiIconButton
                t={t}
                icon="x"
                accessibilityLabel="关闭"
                onPress={() => store.lightboxPath.set(null)}
              />
            </View>
            <Image
              src={store.lightboxPath()!}
              style={{ width: 720, height: 480, objectFit: "contain", borderRadius: METRICS.radiusSm }}
            />
          </View>
        )}
      </Dialog>
    </View>
  );
}
