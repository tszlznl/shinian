import { Text, View } from "nsh";
import { Icon } from "./Icon";
import { UiButton } from "../ui";
import { METRICS } from "../theme/tokens";
import { formatHms } from "../utils/format";
import type { ShinianStoreState } from "../state/store";

export function StatusBar(props: { store: ShinianStoreState }) {
  const { store } = props;
  const t = store.tokens;
  const totalCount = () => store.folderCards().length + store.notes().length;

  return (
    <View
      testID="status-bar"
      style={{
        height: METRICS.statusBarHeight,
        paddingHorizontal: 14,
        backgroundColor: t().sidebar,
        borderTopWidth: METRICS.hairline,
        borderTopColor: t().separator,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        userSelect: "none",
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
          <Icon name="check" size={13} color={t().success} />
          <Text style={{ fontFamily: METRICS.fontMono, fontSize: METRICS.fontSm, color: t().textMuted }}>
            {`已保存 ${formatHms(store.lastSavedAt())}`}
          </Text>
        </View>
        {Boolean(store.toastMessage()) && (
          <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, color: t().accentText }}>
            {store.toastMessage()}
          </Text>
        )}
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Text style={{ fontFamily: METRICS.fontMono, fontSize: METRICS.fontSm, color: t().textMuted }}>
          {`${totalCount()} 项`}
        </Text>

        <UiButton
          t={t}
          testID="btn-toggle-float"
          variant="ghost"
          size="sm"
          selected={store.floatOpen()}
          accessibilityLabel={store.floatOpen() ? "关闭悬浮窗" : "打开悬浮窗"}
          tooltip="悬浮速记窗"
          onPress={() => store.floatOpen.set(!store.floatOpen())}
          style={{ height: 22, paddingHorizontal: 8, gap: 5 }}
        >
          <Icon name="panel-bottom-open" size={13} color={t().accentText} />
          <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, fontWeight: "500", color: t().accentText }}>
            悬浮窗
          </Text>
          {store.floatOpen() && (
            <View
              testID="float-status-open"
              style={{
                width: 6,
                height: 6,
                borderRadius: 3,
                backgroundColor: t().success,
              }}
            />
          )}
        </UiButton>
      </View>
    </View>
  );
}
