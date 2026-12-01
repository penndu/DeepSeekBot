import { Platform, type ViewStyle } from 'react-native';

import type { DesignTheme } from './resolve-theme';
import { edge } from './tokens';

export function surfaceEdge(color: string): Pick<ViewStyle, 'borderWidth' | 'borderColor'> {
  return Platform.OS === 'android' ? {} : { borderWidth: edge.hairline, borderColor: color };
}

export function floatingFill(theme: Pick<DesignTheme, 'color'>, fallback: string): string {
  return Platform.OS === 'android' ? theme.color.elevated : fallback;
}
