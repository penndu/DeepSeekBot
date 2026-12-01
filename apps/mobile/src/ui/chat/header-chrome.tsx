import { useId, type ReactNode } from 'react';
import { Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { Pressable } from '../primitives/press';
import { pressTint, useDesignTheme, type DesignTheme } from '../design/theme';
import { glassPress, radius, space } from '../design/tokens';
import { DrawerMaterial, EdgeMaterial } from '../primitives/drawer-material';
import { BackIcon } from '../shell/back-icon';
import { HeaderIconGlyph, type HeaderIcon } from '../shell/header-icon-glyph';
import { headerIslands } from './header-kind';
import { useStrings } from '../strings';
import { surfaceEdge } from '../design/surface-edge';
import { edgeFadeStops, type EdgeFadeShape } from './edge-fade';
import { systemGlass } from '../surface/system-surface';
import { useLiquidGlass } from '../surface/liquid-glass';

const ICON = 22;

export function useChatHeaderHeight(): number {
  const theme = useDesignTheme();
  return (
    useSafeAreaInsets().top +
    Math.max(theme.touch, theme.type.body.line * theme.fontScale + space.x3) +
    space.x2 * 2
  );
}

export function HeaderCircleButton({
  label,
  testID,
  onPress,
  children,
  selected = false,
  plain = false,
  disabled = false,
}: {
  label: string;
  testID?: string;
  onPress(): void;
  children: ReactNode;
  selected?: boolean;
  plain?: boolean;
  disabled?: boolean;
}) {
  const theme = useDesignTheme();
  const glass = useLiquidGlass();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        width: theme.touch,
        height: theme.touch,
        borderRadius: radius.round,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.4 : 1,
        ...(plain
          ? { backgroundColor: pressed ? theme.layer.raised.pressed : undefined }
          : headerGlassFill(theme, glass, pressed)),
      })}
    >
      {glass && !plain ? <DrawerMaterial /> : null}
      {children}
    </Pressable>
  );
}

export type HeaderAction = {
  icon: HeaderIcon;
  label: string;
  testID: string;
  onPress(): void;
};

export function HeaderActionGroup({ actions }: { actions: readonly HeaderAction[] }) {
  const theme = useDesignTheme();
  const glass = useLiquidGlass();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        height: theme.touch,
        borderRadius: radius.round,
        overflow: 'hidden',
        ...headerGlassFill(theme, glass, false),
      }}
    >
      {glass ? <DrawerMaterial /> : null}
      {actions.map((action) => (
        <Pressable
          key={action.testID}
          testID={action.testID}
          accessibilityRole="button"
          accessibilityLabel={action.label}
          onPress={action.onPress}
          style={({ pressed }) => ({
            width: theme.touch,
            height: theme.touch,
            borderRadius: radius.round,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: pressed ? theme.layer.raised.pressed : undefined,
          })}
        >
          <HeaderIconGlyph icon={action.icon} />
        </Pressable>
      ))}
    </View>
  );
}

export function headerGlassFill(theme: DesignTheme, glass: boolean, pressed: boolean) {
  if (glass)
    return {
      borderWidth: 0,
      backgroundColor: pressed ? pressTint(theme.color.fg) : 'transparent',
    };
  if (Platform.OS !== 'ios')
    return { backgroundColor: pressed ? theme.layer.raised.pressed : theme.tone.field.fill };
  return {
    ...surfaceEdge(theme.layer.raised.edge),
    backgroundColor: pressed ? theme.layer.raised.pressed : theme.layer.raised.fill,
  };
}

export function titleChipFill(theme: DesignTheme, pressed: boolean) {
  if (headerIslands) return headerGlassFill(theme, false, pressed);
  if (systemGlass()) return { opacity: pressed ? glassPress.dim : 1 };
  return { backgroundColor: pressed ? theme.layer.raised.pressed : undefined };
}

export function HeaderBackButton({
  onPress,
  plain,
  testID,
}: {
  onPress(): void;
  plain?: boolean;
  testID?: string;
}) {
  const t = useStrings();
  const theme = useDesignTheme();
  return (
    <HeaderCircleButton
      label={t.back}
      onPress={onPress}
      plain={plain === true}
      {...(testID === undefined ? {} : { testID })}
    >
      <BackIcon color={theme.color.fg} size={ICON} />
    </HeaderCircleButton>
  );
}

export function EdgeFade({
  edge: side,
  height,
  cover = 0,
  solid,
  color,
  shape,
}: {
  edge: 'top' | 'bottom';
  height: number;
  cover?: number;
  solid?: number;
  color?: string;
  shape?: EdgeFadeShape;
}) {
  const theme = useDesignTheme();
  const glass = useLiquidGlass();
  const id = `fade-${useId().replace(/[^a-z0-9]/giu, '')}`;
  const top = side === 'top';
  const insets = useSafeAreaInsets();
  const stops = edgeFadeStops(height, cover, solid ?? (top ? insets.top : insets.bottom), shape);
  const span = Math.ceil(height) + 1;
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        height: span,
        ...(top ? { top: -1 } : { bottom: -1 }),
      }}
    >
      {glass && cover === 0 ? (
        <EdgeMaterial edge={side} />
      ) : (
        <Svg width="100%" height={span} preserveAspectRatio="none">
          <Defs>
            <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              {(top
                ? stops
                : stops.map((stop) => ({ ...stop, offset: 1 - stop.offset })).reverse()
              ).map((stop) => (
                <Stop
                  key={stop.offset}
                  offset={stop.offset}
                  stopColor={color ?? theme.color.base}
                  stopOpacity={stop.opacity}
                />
              ))}
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height={span} fill={`url(#${id})`} />
        </Svg>
      )}
    </View>
  );
}
