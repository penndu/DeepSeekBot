import { createContext, useContext, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { Dimensions, Platform, useColorScheme } from 'react-native';

import { resolveTheme, type Appearance, type ColorScheme, type DesignTheme } from './resolve-theme';
import { parseColor, toHex, type Rgb } from '@botharness/host-client/shared/bot-name-color';
import { glass, PRESS_TINT, replyQuote, type PlatformOS } from './tokens';
import { interfacePreferences } from '../interface-preferences';

export {
  headerBand,
  resolveTheme,
  withAccent,
  type Appearance,
  type ColorRole,
  type ColorScheme,
  type DesignTheme,
  type HeaderBand,
} from './resolve-theme';

function platformOS(): PlatformOS {
  return Platform.OS === 'android' ? 'android' : 'ios';
}

const AppearanceContext = createContext<Appearance>({});

const resolvedAppearances = new WeakMap<Appearance, { key: string; theme: DesignTheme }>();

function sharedTheme(
  owner: Appearance,
  effective: Appearance,
  system: ColorScheme,
  os: PlatformOS,
): DesignTheme {
  const scheme = effective.scheme === 'system' ? system : (effective.scheme ?? system);
  const previous = resolvedAppearances.get(owner);
  const key = [
    scheme,
    os,
    effective.accent,
    effective.surface,
    effective.style,
    effective.themeColor,
  ].join('|');
  if (previous?.key === key) return previous.theme;
  const theme = resolveTheme(system, effective, os);
  resolvedAppearances.set(owner, { key, theme });
  return theme;
}
const subscribeFontScale = (changed: () => void) => {
  const subscription = Dimensions.addEventListener('change', changed);
  return () => subscription.remove();
};
const fontScaleSnapshot = () => Dimensions.get('window').fontScale;

export function DesignThemeProvider({
  appearance,
  children,
}: {
  appearance: Appearance;
  children: ReactNode;
}) {
  return <AppearanceContext.Provider value={appearance}>{children}</AppearanceContext.Provider>;
}

export function AccentProvider({
  accent,
  surfaces = false,
  children,
}: {
  accent: string | undefined;
  surfaces?: boolean;
  children: ReactNode;
}) {
  const appearance = useContext(AppearanceContext);
  const tinted = useMemo(
    () =>
      accent === undefined
        ? appearance
        : {
            ...appearance,
            accent,
            surface: surfaces ? accent : (appearance.surface ?? appearance.accent ?? 'brand'),
          },
    [appearance, accent, surfaces],
  );
  return <AppearanceContext.Provider value={tinted}>{children}</AppearanceContext.Provider>;
}

export function useDesignTheme(): DesignTheme {
  const appearance = useContext(AppearanceContext);
  const preferences = useSyncExternalStore(
    interfacePreferences.subscribe,
    interfacePreferences.getSnapshot,
    interfacePreferences.getSnapshot,
  );
  const effective = useMemo(
    () => ({
      scheme: preferences.appearance,
      style: preferences.colorStyle,
      themeColor: preferences.themeColor,
      ...appearance,
    }),
    [preferences.appearance, preferences.colorStyle, preferences.themeColor, appearance],
  );
  const system: ColorScheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const fontScale = useSyncExternalStore(subscribeFontScale, fontScaleSnapshot, fontScaleSnapshot);
  return useMemo(
    () => ({
      ...sharedTheme(appearance, effective, system, platformOS()),
      fontScale,
      largeText: fontScale > 1.3,
    }),
    [appearance, system, effective, fontScale],
  );
}

export function frosted(fill: string): string {
  if (!/^#[0-9a-f]{6}$/iu.test(fill)) return fill;
  const alpha = Math.round((glass.tint / 100) * 255);
  return `${fill}${alpha.toString(16).padStart(2, '0')}`;
}

export function pressTint(ink: string): string {
  if (!/^#[0-9a-f]{6}$/iu.test(ink)) return ink;
  return `${ink}${Math.round(PRESS_TINT * 255)
    .toString(16)
    .padStart(2, '0')}`;
}

export function quoteFill(ink: string, background: string): string {
  const top = parseColor(ink);
  const bottom = parseColor(background);
  if (top === undefined || bottom === undefined) return background;
  const share = replyQuote.tint * top.alpha;
  const mix = (i: 0 | 1 | 2) => top.rgb[i] * share + bottom.rgb[i] * (1 - share);
  return toHex([mix(0), mix(1), mix(2)] satisfies Rgb);
}

export function glassTint(base: string): string {
  return `color-mix(in srgb, ${base} ${glass.tint}%, transparent)`;
}

export function glassShadow(scheme: ColorScheme): string {
  return scheme === 'dark' ? '0 8px 24px rgba(0, 0, 0, 0.5)' : '0 8px 24px rgba(15, 17, 21, 0.12)';
}
