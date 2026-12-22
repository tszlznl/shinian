import { Text } from "nsh";
import { Toggle } from "nsh/base";
import { Icon, type IconName } from "../components/Icon";
import { METRICS, type ColorTokens } from "../theme/tokens";
import { focusRingStyle } from "./Button";

export function UiFormatToggle(props: {
  t: () => ColorTokens;
  icon: IconName;
  accessibilityLabel: string;
  tooltip?: string;
  pressed: boolean;
  compact?: boolean;
  onChange: (pressed: boolean) => void;
}) {
  const dim = () => (props.compact ? 26 : 28);
  const iconSz = () => (props.compact ? 13 : 14);

  return (
    <Toggle
      pressed={props.pressed}
      tooltip={props.tooltip ?? props.accessibilityLabel}
      accessibilityLabel={props.accessibilityLabel}
      hitSlop={3}
      onChange={(e) => props.onChange(e.pressed)}
      hoverStyle={{
        backgroundColor: props.pressed ? props.t().accentSoftHover : props.t().fillHover,
      }}
      activeStyle={{ opacity: 0.84 }}
      pressedStyle={{
        backgroundColor: props.t().accentSoft,
      }}
      focusVisibleStyle={focusRingStyle(props.t())}
      style={{
        width: dim(),
        height: dim(),
        borderRadius: METRICS.radiusInner,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: props.pressed ? props.t().accentSoft : "transparent",
        userSelect: "none",
      }}
    >
      <Icon
        name={props.icon}
        size={iconSz()}
        color={props.pressed ? props.t().accentText : props.t().textSecondary}
      />
    </Toggle>
  );
}

export function UiSegmentToggle(props: {
  t: () => ColorTokens;
  label: string;
  pressed: boolean;
  size?: "sm" | "md";
  testID?: string;
  onChange: () => void;
}) {
  const h = () => (props.size === "sm" ? 26 : 28);

  return (
    <Toggle
      testID={props.testID}
      pressed={props.pressed}
      accessibilityLabel={props.label}
      onChange={() => props.onChange()}
      hoverStyle={{
        backgroundColor: props.pressed ? props.t().accentSoftHover : props.t().fillHover,
      }}
      activeStyle={{ opacity: 0.86 }}
      pressedStyle={{
        backgroundColor: props.t().accentSoft,
        borderColor: props.t().focusRing,
      }}
      focusVisibleStyle={focusRingStyle(props.t())}
      style={{
        height: h(),
        paddingHorizontal: 10,
        borderRadius: METRICS.radiusSm,
        backgroundColor: props.pressed ? props.t().accentSoft : props.t().surface,
        borderWidth: METRICS.hairline,
        borderColor: props.pressed ? props.t().focusRing : props.t().borderStrong,
        alignItems: "center",
        justifyContent: "center",
        userSelect: "none",
      }}
    >
      <Text
        style={{
          fontFamily: METRICS.fontSans,
          fontSize: METRICS.fontSm,
          fontWeight: props.pressed ? "500" : "400",
          color: props.pressed ? props.t().accentText : props.t().textSecondary,
        }}
      >
        {props.label}
      </Text>
    </Toggle>
  );
}
