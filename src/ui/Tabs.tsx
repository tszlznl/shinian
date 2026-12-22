import type { JSX } from "nsh";
import { Text } from "nsh";
import { Tab, Tabs } from "nsh/base";
import { METRICS, type ColorTokens } from "../theme/tokens";
import { focusRingStyle } from "./Button";

/** Concentric track (radius 6, padding 2) -> inner tab & indicator (radius 4). */
export function UiTabs(props: {
  t: () => ColorTokens;
  accessibilityLabel: string;
  children?: JSX.Element;
}) {
  return (
    <Tabs
      orientation="horizontal"
      accessibilityLabel={props.accessibilityLabel}
      indicatorStyle={{
        top: 2,
        bottom: 2,
        borderRadius: METRICS.radiusInner,
        backgroundColor: props.t().surface,
        borderWidth: METRICS.hairline,
        borderColor: props.t().borderStrong,
      }}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 2,
        padding: 2,
        borderRadius: METRICS.radiusSm,
        backgroundColor: props.t().fill,
        borderWidth: METRICS.hairline,
        borderColor: props.t().separator,
        userSelect: "none",
      }}
    >
      {props.children}
    </Tabs>
  );
}

export function UiTab(props: {
  t: () => ColorTokens;
  label: string;
  selected: boolean;
  testID?: string;
  onPress: () => void;
}) {
  return (
    <Tab
      testID={props.testID}
      selected={props.selected}
      accessibilityLabel={props.label}
      onPress={props.onPress}
      hoverStyle={{
        backgroundColor: props.selected ? "transparent" : props.t().fillHover,
      }}
      focusVisibleStyle={focusRingStyle(props.t())}
      style={{
        height: 26,
        paddingHorizontal: 12,
        borderRadius: METRICS.radiusInner,
        justifyContent: "center",
        userSelect: "none",
      }}
    >
      <Text
        style={{
          fontFamily: METRICS.fontSans,
          fontSize: METRICS.fontSm,
          fontWeight: props.selected ? "500" : "400",
          color: props.selected ? props.t().text : props.t().textSecondary,
        }}
      >
        {props.label}
      </Text>
    </Tab>
  );
}
