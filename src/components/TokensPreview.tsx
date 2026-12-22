import { Scroll, signal, Text, View } from "nsh";
import { ToggleGroup } from "nsh/base";
import { Icon } from "./Icon";
import { UiButton, UiIconButton, UiSegmentToggle, UiSwitch, UiTab, UiTabs } from "../ui";
import { METRICS, TOKEN_MANIFEST, type ColorTokens } from "../theme/tokens";

export function TokensPreview(props: { tokens: () => ColorTokens }) {
  const colorEntries = TOKEN_MANIFEST.filter((e) => e.group === "color");
  const demoSwitch = signal<boolean>(true);
  const demoTab = signal<"a" | "b">("a");
  const demoSeg = signal<"grid" | "list">("grid");

  return (
    <Scroll testID="tokens-preview-panel" style={{ flex: 1, minHeight: 0 }}>
      <View style={{ padding: METRICS.space4, gap: METRICS.space4 }}>
        {/* UI Kit Showcase */}
        <View
          style={{
            padding: METRICS.space3,
            borderRadius: METRICS.radiusCard,
            backgroundColor: props.tokens().bg,
            borderWidth: METRICS.hairline,
            borderColor: props.tokens().separator,
            gap: METRICS.space3,
          }}
        >
          <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontBase, fontWeight: "600", color: props.tokens().text }}>
            基础组件
          </Text>

          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
            <UiButton t={props.tokens} variant="primary" size="md" onPress={() => {}}>
              <Icon name="plus" size={14} color={props.tokens().onAccent} />
              <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontBase, fontWeight: "500", color: props.tokens().onAccent }}>
                主按钮
              </Text>
            </UiButton>
            <UiButton t={props.tokens} variant="secondary" size="md" onPress={() => {}}>
              <Icon name="folder-plus" size={14} color={props.tokens().textSecondary} />
              <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontBase, color: props.tokens().text }}>次按钮</Text>
            </UiButton>
            <UiButton t={props.tokens} variant="ghost" size="sm" onPress={() => {}}>
              <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, color: props.tokens().textSecondary }}>文字按钮</Text>
            </UiButton>
            <UiButton t={props.tokens} variant="danger" size="sm" onPress={() => {}}>
              <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, fontWeight: "500", color: props.tokens().sealText }}>
                删除
              </Text>
            </UiButton>
            <UiButton t={props.tokens} variant="secondary" size="sm" disabled>
              <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, color: props.tokens().textMuted }}>禁用</Text>
            </UiButton>
            <UiIconButton
              t={props.tokens}
              icon="star"
              accessibilityLabel="星标"
              variant="secondary"
              size="md"
              selected
              onPress={() => {}}
            />
          </View>

          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 14 }}>
            <UiTabs t={props.tokens} accessibilityLabel="视图示例">
              <UiTab
                t={props.tokens}
                label="卡片墙"
                selected={demoTab() === "a"}
                onPress={() => demoTab.set("a")}
              />
              <UiTab
                t={props.tokens}
                label="列表"
                selected={demoTab() === "b"}
                onPress={() => demoTab.set("b")}
              />
            </UiTabs>

            <ToggleGroup axis="horizontal" style={{ flexDirection: "row", gap: 6 }}>
              <UiSegmentToggle
                t={props.tokens}
                size="sm"
                label="网格"
                pressed={demoSeg() === "grid"}
                onChange={() => demoSeg.set("grid")}
              />
              <UiSegmentToggle
                t={props.tokens}
                size="sm"
                label="列表"
                pressed={demoSeg() === "list"}
                onChange={() => demoSeg.set("list")}
              />
            </ToggleGroup>

            <UiSwitch
              t={props.tokens}
              checked={demoSwitch()}
              label="自动保存"
              onChange={(checked) => demoSwitch.set(checked)}
            />
          </View>
        </View>

        {/* Radix 12-Step Color Tokens */}
        <View style={{ gap: 8 }}>
          <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontBase, fontWeight: "600", color: props.tokens().text }}>
            Radix 语义色阶
          </Text>
          <View
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
              gap: METRICS.space2,
            }}
          >
            {colorEntries.map((entry) => {
              const val = () => props.tokens()[entry.key as keyof ColorTokens];
              return (
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                    padding: 8,
                    borderRadius: METRICS.radiusSm,
                    backgroundColor: props.tokens().bg,
                    borderWidth: METRICS.hairline,
                    borderColor: props.tokens().separator,
                  }}
                >
                  <View
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: METRICS.radiusInner,
                      backgroundColor: val(),
                      borderWidth: METRICS.hairline,
                      borderColor: props.tokens().borderStrong,
                    }}
                  />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, fontWeight: "600", color: props.tokens().text }}>
                      {entry.key}
                    </Text>
                    <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontSm, color: props.tokens().textMuted, numberOfLines: 1 }}>
                      {`${entry.use} ${val()}`}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      </View>
    </Scroll>
  );
}
