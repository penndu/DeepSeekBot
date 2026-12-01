import type { ComponentProps } from 'react';
import { Platform, Pressable as NativePressable, StyleSheet, type ViewStyle } from 'react-native';

import { pressTint, useDesignTheme } from '../design/theme';
import { pressRipple, type PressRipple } from './press-ripple';

type PressProps = ComponentProps<typeof NativePressable> & { ripple?: PressRipple };

export function Pressable({ ripple, ...props }: PressProps) {
  if (Platform.OS !== 'android') return <NativePressable {...props} />;
  return <AndroidPressable {...props} {...(ripple === undefined ? {} : { ripple })} />;
}

function AndroidPressable({ ripple, style, android_ripple, ...props }: PressProps) {
  const theme = useDesignTheme();
  const rest = typeof style === 'function' ? style({ pressed: false }) : style;
  const flat = (StyleSheet.flatten(rest) ?? {}) as ViewStyle;
  const shape = pressRipple(flat, ripple);
  if (android_ripple !== undefined || shape === undefined)
    return (
      <NativePressable
        {...props}
        style={rest}
        {...(android_ripple === undefined ? {} : { android_ripple })}
      />
    );
  return (
    <NativePressable
      {...props}
      style={shape.clip ? [rest, { overflow: 'hidden' }] : rest}
      android_ripple={{
        color: pressTint(theme.color.fg),
        foreground: true,
        borderless: shape.borderless,
        ...(shape.radius === undefined ? {} : { radius: shape.radius }),
      }}
    />
  );
}
