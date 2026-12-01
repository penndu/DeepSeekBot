import { useHeaderHeight } from 'expo-router/react-navigation';
import { Platform, PlatformColor, type TextProps, type TextStyle } from 'react-native';

import { floatingHeader } from './header-kind';
import { headerLabelScaleCeiling } from '../design/capped-text';
import type { DesignTheme } from '../design/theme';
import { space } from '../design/tokens';
import { systemGlass } from '../surface/system-surface';

export { floatingHeader, headerIslands } from './header-kind';
export { headerLabelScaleCeiling } from '../design/capped-text';

export function useHeaderOverlap(): number {
  const height = useHeaderHeight();
  return Platform.OS === 'ios' ? height : 0;
}

export function useHeaderPadding(): number {
  const height = useHeaderHeight();
  return floatingHeader ? height : 0;
}

export const barLabelStyle: TextStyle = systemGlass() ? { color: PlatformColor('label') } : {};

export const barLabelProps: Pick<TextProps, 'maxFontSizeMultiplier'> =
  Platform.OS === 'ios' ? { maxFontSizeMultiplier: headerLabelScaleCeiling } : {};

export function headerContentScale(theme: DesignTheme): number {
  return Math.min(theme.fontScale, barLabelProps.maxFontSizeMultiplier ?? Infinity);
}

export function headerControlHeight(theme: DesignTheme): number {
  const lines = (theme.type.body.line + theme.type.meta.line) * headerContentScale(theme);
  return Math.max(theme.touch, systemGlass() ? Math.ceil(lines) + space.x2 : lines);
}
