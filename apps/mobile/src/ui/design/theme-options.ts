import { palette } from '@botharness/host-client/ui/design/palette.generated';

export const COLOR_STYLES = ['vibrant', 'soft', 'plain', 'trueColor', 'monochrome'] as const;
export type ColorStyle = (typeof COLOR_STYLES)[number];

export const ACCENT_DEPTHS = ['light', 'medium', 'deep'] as const;
export type AccentDepth = (typeof ACCENT_DEPTHS)[number];
export const DEFAULT_ACCENT_DEPTH: AccentDepth = 'medium';

export function isAccentDepth(value: unknown): value is AccentDepth {
  return ACCENT_DEPTHS.some((depth) => depth === value);
}

export const THEME_COLORS = {
  brand: palette.light.accent,
  indigo: '#3949ab',
  sky: '#0277bd',
  teal: '#00796b',
  forest: '#287454',
  olive: '#6b7a1e',
  amber: '#94600d',
  coral: '#d84315',
  rose: '#c2185b',
  grape: '#8e24aa',
  violet: '#7957c9',
  slate: '#546e7a',
} as const;
export type ThemeColor = keyof typeof THEME_COLORS;

export function isColorStyle(value: unknown): value is ColorStyle {
  return COLOR_STYLES.some((style) => style === value);
}

export function isThemeColor(value: unknown): value is ThemeColor {
  return typeof value === 'string' && Object.hasOwn(THEME_COLORS, value);
}

export const DEFAULT_THEME_COLOR: ThemeColor = 'brand';
