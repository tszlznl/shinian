import type { JSX, ViewStyle } from "nsh";
import { Button } from "nsh/base";
import { Icon, type IconName } from "../components/Icon";
import { METRICS, type ColorTokens } from "../theme/tokens";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md";

export function focusRingStyle(t: ColorTokens): ViewStyle {
  return {
    outlineWidth: 1.5,
    outlineColor: t.focusRing,
    outlineStyle: "solid",
    outlineOffset: 1,
  };
}

export function UiButton(props: {
  t: () => ColorTokens;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  selected?: boolean;
  testID?: string;
  tooltip?: string;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: ViewStyle;
  onPress?: () => void;
  children?: JSX.Element;
}) {
  const variant = () => props.variant ?? "secondary";
  const size = () => props.size ?? "md";

  const baseBg = () => {
    const tok = props.t();
    switch (variant()) {
      case "primary":
        return tok.accent;
      case "danger":
        return tok.danger;
      case "ghost":
        return props.selected ? tok.accentSoft : "transparent";
      case "secondary":
      default:
        return props.selected ? tok.accentSoft : tok.surface;
    }
  };

  const hoverBg = () => {
    const tok = props.t();
    switch (variant()) {
      case "primary":
        return tok.accentHover;
      case "danger":
        return tok.danger;
      case "ghost":
        return props.selected ? tok.accentSoftHover : tok.fillHover;
      case "secondary":
      default:
        return props.selected ? tok.accentSoftHover : tok.fillHover;
    }
  };

  const borderColor = () => {
    const tok = props.t();
    if (variant() === "primary" || variant() === "danger") return "transparent";
    if (variant() === "ghost") return props.selected ? tok.focusRing : "transparent";
    return props.selected ? tok.focusRing : tok.borderStrong;
  };

  const h = () => (size() === "sm" ? 28 : METRICS.controlHeight);
  const px = () => (size() === "sm" ? 10 : 12);

  return (
    <Button
      testID={props.testID}
      tooltip={props.tooltip}
      disabled={props.disabled}
      selected={props.selected}
      accessibilityLabel={props.accessibilityLabel}
      accessibilityHint={props.accessibilityHint}
      onPress={props.onPress}
      hoverStyle={{
        backgroundColor: hoverBg(),
      }}
      activeStyle={{
        opacity: 0.85,
      }}
      focusVisibleStyle={focusRingStyle(props.t())}
      disabledStyle={{
        opacity: 0.42,
      }}
      style={[
        {
          height: h(),
          paddingHorizontal: px(),
          borderRadius: METRICS.radiusSm,
          backgroundColor: baseBg(),
          borderWidth: variant() === "secondary" || props.selected ? METRICS.hairline : 0,
          borderColor: borderColor(),
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 6,
          userSelect: "none",
        },
        props.style,
      ]}
    >
      {props.children}
    </Button>
  );
}

export function UiIconButton(props: {
  t: () => ColorTokens;
  icon: IconName;
  accessibilityLabel: string;
  tooltip?: string;
  size?: ButtonSize;
  iconSize?: number;
  variant?: "ghost" | "secondary" | "danger";
  selected?: boolean;
  disabled?: boolean;
  testID?: string;
  color?: string;
  onPress?: () => void;
}) {
  const variant = () => props.variant ?? "ghost";
  const boxSize = () => (props.size === "md" ? METRICS.controlHeight : 28);
  const iconSz = () => props.iconSize ?? 14;

  const iconColor = () => {
    if (props.color) return props.color;
    const tok = props.t();
    if (variant() === "danger") return tok.danger;
    if (props.selected) return tok.accentText;
    return tok.textSecondary;
  };

  return (
    <Button
      testID={props.testID}
      tooltip={props.tooltip ?? props.accessibilityLabel}
      accessibilityLabel={props.accessibilityLabel}
      selected={props.selected}
      disabled={props.disabled}
      hitSlop={4}
      onPress={props.onPress}
      hoverStyle={{
        backgroundColor: props.selected ? props.t().accentSoftHover : props.t().fillHover,
      }}
      activeStyle={{
        opacity: 0.82,
      }}
      focusVisibleStyle={focusRingStyle(props.t())}
      disabledStyle={{
        opacity: 0.36,
      }}
      style={{
        width: boxSize(),
        height: boxSize(),
        borderRadius: METRICS.radiusSm,
        backgroundColor: props.selected
          ? props.t().accentSoft
          : variant() === "secondary"
            ? props.t().surface
            : "transparent",
        borderWidth: variant() === "secondary" ? METRICS.hairline : 0,
        borderColor: props.selected ? props.t().focusRing : props.t().borderStrong,
        alignItems: "center",
        justifyContent: "center",
        userSelect: "none",
      }}
    >
      <Icon name={props.icon} size={iconSz()} color={iconColor()} />
    </Button>
  );
}
