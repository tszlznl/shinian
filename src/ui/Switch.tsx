import { Text } from "nsh";
import { Switch } from "nsh/base";
import { METRICS, type ColorTokens } from "../theme/tokens";
import { focusRingStyle } from "./Button";

export function UiSwitch(props: {
  t: () => ColorTokens;
  checked: boolean;
  label: string;
  testID?: string;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <Switch
      testID={props.testID}
      checked={props.checked}
      disabled={props.disabled}
      accessibilityLabel={props.label}
      hitSlop={4}
      onChange={(e) => props.onChange(e.checked)}
      focusVisibleStyle={focusRingStyle(props.t())}
      disabledStyle={{ opacity: 0.45 }}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        borderRadius: METRICS.radiusSm,
        userSelect: "none",
      }}
      trackStyle={{
        width: 34,
        height: 18,
        borderRadius: 9,
        padding: 2,
        backgroundColor: props.checked ? props.t().accent : props.t().fillHover,
        borderWidth: METRICS.hairline,
        borderColor: props.checked ? props.t().accent : props.t().borderStrong,
        justifyContent: "center",
        transitionProperty: "background-color, border-color",
        transitionDuration: METRICS.motionDuration,
        transitionTimingFunction: METRICS.motionEasing,
      }}
      thumbStyle={{
        width: 13,
        height: 13,
        borderRadius: 7,
        backgroundColor: props.checked ? props.t().onAccent : props.t().surface,
        transform: [{ translateX: props.checked ? 15 : 0 }],
        transitionProperty: "transform, background-color",
        transitionDuration: METRICS.motionDuration,
        transitionTimingFunction: METRICS.motionEasing,
      }}
    >
      <Text style={{ fontFamily: METRICS.fontSans, fontSize: METRICS.fontBase, color: props.t().textSecondary }}>{props.label}</Text>
    </Switch>
  );
}
