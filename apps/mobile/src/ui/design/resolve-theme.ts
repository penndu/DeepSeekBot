import { humanBubbleColors, readable } from '@botharness/host-client/shared/bot-name-color';
import { layers, type Layer, type LayerName } from './layers';
import { materialScheme, type MaterialRoles } from './material-scheme';
import {
  DEFAULT_ACCENT_DEPTH,
  DEFAULT_THEME_COLOR,
  THEME_COLORS,
  type AccentDepth,
  type ColorStyle,
  type ThemeColor,
} from './theme-options';
import { mobileAccents, palette } from '@botharness/host-client/ui/design/palette.generated';
import { mono, touch, typeScale, weight, type PlatformOS } from './tokens';

import {
  contrast,
  mix,
  type ColorRole,
  type ColorScheme,
} from '@botharness/host-client/ui/design/color-math';
export { contrast, mix } from '@botharness/host-client/ui/design/color-math';
export type { ColorRole, ColorScheme } from '@botharness/host-client/ui/design/color-math';

export type Appearance = {
  scheme?: 'system' | ColorScheme;
  accent?: string;
  surface?: string;
  style?: ColorStyle;
  themeColor?: ThemeColor;
  depth?: AccentDepth;
};

export const TONES = [
  'canvas',
  'chrome',
  'bubbleBot',
  'bubbleMine',
  'field',
  'selected',
  'emphasis',
  'header',
  'action',
  'special',
] as const;
export type ToneName = (typeof TONES)[number];
export type Tone = { fill: string; ink: string };

export type DesignTheme = {
  scheme: ColorScheme;
  seed: string;
  surfaceSeed: string;
  style: ColorStyle;
  tone: Record<ToneName, Tone>;
  fontScale: number;
  largeText: boolean;
  color: Record<ColorRole, string>;
  layer: Record<LayerName, Layer>;
  overlay: { fill: string; handle: string };
  scrim: string;
  type: (typeof typeScale)[PlatformOS];
  weight: (typeof weight)[PlatformOS];
  touch: number;
  mono: string;
};

const HEX = /^#([0-9a-f]{6})$/i;

const INK_LIGHT = '#ffffff';
const BODY_CONTRAST = 4.5;

export function withAccent(
  color: Record<ColorRole, string>,
  source: string | undefined,
): Record<ColorRole, string> {
  if (source === undefined || !HEX.test(source)) return color;
  const pair = humanBubbleColors(source, 'light', color.base, {
    base: color.base,
    surface: color.surface,
    fg: color.fg,
  });
  return pair === undefined
    ? color
    : {
        ...color,
        accent: pair.fill,
        onAccent: pair.ink,
        accentText: readable(source, color.surface, 4.6),
      };
}

export type HeaderBand = { top: string; bottom: string; ink: ColorRole; lightInk: boolean };

export function headerBand(scheme: ColorScheme, color: Record<ColorRole, string>): HeaderBand {
  const steps = Array.from({ length: 41 }, (_, step) => step / 40);
  if (scheme === 'dark') {
    const sink = (from: number) =>
      mix(
        color.accent,
        color.base,
        steps.find(
          (step) =>
            step >= from &&
            contrast(mix(color.accent, color.base, step), color.fg) >= BODY_CONTRAST,
        ) ?? 1,
      );
    return { top: sink(0.5), bottom: sink(0.8), ink: 'fg', lightInk: true };
  }
  const lightInk = contrast(color.onAccent, INK_LIGHT) < 2;
  return {
    top: color.accent,
    bottom: mix(color.accent, lightInk ? '#000000' : INK_LIGHT, 0.18),
    ink: 'onAccent',
    lightInk,
  };
}

const TEXT_STEPS = Array.from({ length: 21 }, (_, step) => step / 20);

function seedOf(accent: string | undefined, themeColor: ThemeColor): string {
  const preset = Object.entries(mobileAccents.light).find(([name]) => name === accent);
  if (preset !== undefined) return preset[1].accent;
  return accent !== undefined && HEX.test(accent) ? accent : THEME_COLORS[themeColor];
}

function materialColor(
  color: Record<ColorRole, string>,
  m: MaterialRoles,
): Record<ColorRole, string> {
  const backgrounds = [m.surface, m.surfaceContainerHighest];
  const legible = (ink: string, ratio: number) =>
    TEXT_STEPS.map((step) => mix(ink, m.onSurface, step)).find((candidate) =>
      backgrounds.every((background) => contrast(candidate, background) >= ratio),
    ) ?? m.onSurface;
  const reach = (ink: string) => legible(ink, BODY_CONTRAST + 0.05);
  const accentText = reach(m.primary);
  const accentTint =
    [m.primaryContainer, m.secondaryContainer].find(
      (candidate) => contrast(accentText, candidate) >= BODY_CONTRAST,
    ) ?? m.surfaceContainerHighest;
  return {
    ...color,
    fg: m.onSurface,
    muted: reach(m.onSurfaceVariant),
    subtle: reach(mix(m.onSurfaceVariant, m.surface, 0.15)),
    borderStrong: legible(m.outline, 3),
    borderField: legible(m.outline, 3),
    danger: reach(color.danger),
    dangerEdge: legible(color.dangerEdge, 3),
    warning: reach(color.warning),
    warningEdge: legible(color.warningEdge, 3),
    success: reach(color.success),
    surface: m.surfaceContainer,
    field: m.surfaceContainerHighest,
    sheet: m.surface,
    modal: m.surfaceContainerHigh,
    elevated: m.surfaceContainerHigh,
    base: m.surface,
    well: m.surface,
    accent: m.primary,
    accentText,
    accentTint,
    onAccent: tone(m.primary, m.onPrimary).ink,
  };
}

function tone(fill: string, ink: string): Tone {
  const steps = TEXT_STEPS.flatMap((step) => [
    mix(ink, '#ffffff', step),
    mix(ink, '#000000', step),
  ]);
  return {
    fill,
    ink: steps.find((candidate) => contrast(candidate, fill) >= BODY_CONTRAST) ?? ink,
  };
}

export function bubbleTone(theme: Pick<DesignTheme, 'tone'>, human: boolean): Tone {
  return human ? theme.tone.bubbleMine : theme.tone.bubbleBot;
}

const DEPTH_MIX = { light: 0.15, medium: 0.35 } as const;

export function emphasisTone(m: MaterialRoles, depth: AccentDepth): Tone {
  if (depth === 'deep') return tone(m.primary, m.onPrimary);
  return tone(mix(m.secondaryContainer, m.primary, DEPTH_MIX[depth]), m.onSecondaryContainer);
}

function materialTones(m: MaterialRoles, depth: AccentDepth): Record<ToneName, Tone> {
  const selected = tone(m.secondaryContainer, m.onSecondaryContainer);
  const emphasis = emphasisTone(m, depth);
  return {
    canvas: tone(m.surface, m.onSurface),
    chrome: tone(m.surfaceContainer, m.onSurface),
    bubbleBot: tone(m.surfaceContainerHigh, m.onSurface),
    bubbleMine: tone(m.primaryContainer, m.onPrimaryContainer),
    field: tone(m.surfaceContainerHighest, m.onSurface),
    selected,
    emphasis,
    header: depth === 'deep' ? selected : emphasis,
    action: tone(m.primary, m.onPrimary),
    special: tone(m.tertiaryContainer, m.onTertiaryContainer),
  };
}

function paletteTones(
  color: Record<ColorRole, string>,
  layer: Record<LayerName, Layer>,
): Record<ToneName, Tone> {
  return {
    canvas: { fill: color.base, ink: color.fg },
    chrome: { fill: color.base, ink: color.fg },
    bubbleBot: { fill: color.surface, ink: color.fg },
    bubbleMine: { fill: color.accent, ink: color.onAccent },
    field: { fill: color.surface, ink: color.fg },
    selected: { fill: layer.raised.chosen, ink: color.fg },
    emphasis: { fill: color.accent, ink: color.onAccent },
    header: { fill: layer.raised.chosen, ink: color.fg },
    action: { fill: color.accent, ink: color.onAccent },
    special: { fill: color.warningSoft, ink: color.fg },
  };
}

export function resolveTheme(
  system: ColorScheme,
  appearance: Appearance = {},
  os: PlatformOS = 'ios',
): DesignTheme {
  const scheme =
    appearance.scheme === undefined || appearance.scheme === 'system' ? system : appearance.scheme;
  const base = { ...palette[scheme] };
  const preset = Object.entries(mobileAccents[scheme]).find(([name]) => name === appearance.accent);
  const style = appearance.style ?? 'vibrant';
  const themeColor = appearance.themeColor ?? DEFAULT_THEME_COLOR;
  const seed = seedOf(appearance.accent, themeColor);
  const surfaceSeed = seedOf(appearance.surface ?? appearance.accent, themeColor);
  const material = os === 'android' ? materialScheme(seed, scheme, surfaceSeed, style) : undefined;
  const color = material
    ? materialColor(base, material)
    : preset
      ? { ...base, ...preset[1] }
      : withAccent(base, appearance.accent);
  const layer = layers(scheme, color);
  return {
    scheme,
    seed,
    surfaceSeed,
    style,
    tone: material
      ? materialTones(material, appearance.depth ?? DEFAULT_ACCENT_DEPTH)
      : paletteTones(color, layer),
    fontScale: 1,
    largeText: false,
    color,
    layer,
    overlay: { fill: color.sheet, handle: color.borderStrong },
    scrim: color.scrim,
    type: typeScale[os],
    weight: weight[os],
    touch: touch[os],
    mono: mono[os],
  };
}
