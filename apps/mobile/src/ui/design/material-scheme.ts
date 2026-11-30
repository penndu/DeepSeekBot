import {
  argbFromHex,
  type DynamicColor,
  Hct,
  hexFromArgb,
  MaterialDynamicColors,
  SchemeMonochrome,
  SchemeVibrant,
} from '@material/material-color-utilities';

import type { ColorScheme } from '@botharness/host-client/ui/design/color-math';

const NEUTRAL_CHROMA = 8;

const ROLES = {
  primary: MaterialDynamicColors.primary,
  onPrimary: MaterialDynamicColors.onPrimary,
  primaryContainer: MaterialDynamicColors.primaryContainer,
  onPrimaryContainer: MaterialDynamicColors.onPrimaryContainer,
  inversePrimary: MaterialDynamicColors.inversePrimary,
  secondary: MaterialDynamicColors.secondary,
  onSecondary: MaterialDynamicColors.onSecondary,
  secondaryContainer: MaterialDynamicColors.secondaryContainer,
  onSecondaryContainer: MaterialDynamicColors.onSecondaryContainer,
  tertiary: MaterialDynamicColors.tertiary,
  onTertiary: MaterialDynamicColors.onTertiary,
  tertiaryContainer: MaterialDynamicColors.tertiaryContainer,
  onTertiaryContainer: MaterialDynamicColors.onTertiaryContainer,
  background: MaterialDynamicColors.background,
  onBackground: MaterialDynamicColors.onBackground,
  surface: MaterialDynamicColors.surface,
  onSurface: MaterialDynamicColors.onSurface,
  surfaceVariant: MaterialDynamicColors.surfaceVariant,
  onSurfaceVariant: MaterialDynamicColors.onSurfaceVariant,
  surfaceTint: MaterialDynamicColors.surfaceTint,
  inverseSurface: MaterialDynamicColors.inverseSurface,
  inverseOnSurface: MaterialDynamicColors.inverseOnSurface,
  error: MaterialDynamicColors.error,
  onError: MaterialDynamicColors.onError,
  errorContainer: MaterialDynamicColors.errorContainer,
  onErrorContainer: MaterialDynamicColors.onErrorContainer,
  outline: MaterialDynamicColors.outline,
  outlineVariant: MaterialDynamicColors.outlineVariant,
  surfaceBright: MaterialDynamicColors.surfaceBright,
  surfaceDim: MaterialDynamicColors.surfaceDim,
  surfaceContainer: MaterialDynamicColors.surfaceContainer,
  surfaceContainerHigh: MaterialDynamicColors.surfaceContainerHigh,
  surfaceContainerHighest: MaterialDynamicColors.surfaceContainerHighest,
  surfaceContainerLow: MaterialDynamicColors.surfaceContainerLow,
  surfaceContainerLowest: MaterialDynamicColors.surfaceContainerLowest,
} satisfies Record<string, DynamicColor>;

export type MaterialRole = keyof typeof ROLES;
export type MaterialRoles = Readonly<Record<MaterialRole, `#${string}`>>;

const schemes = new Map<string, MaterialRoles>();

export function materialScheme(seed: string, scheme: ColorScheme): MaterialRoles {
  const key = `${scheme}:${seed.toLowerCase()}`;
  const known = schemes.get(key);
  if (known !== undefined) return known;
  const source = Hct.fromInt(argbFromHex(seed));
  const Variant = source.chroma < NEUTRAL_CHROMA ? SchemeMonochrome : SchemeVibrant;
  const dynamic = new Variant(source, scheme === 'dark', 0);
  const roles = Object.fromEntries(
    Object.entries(ROLES).map(([role, color]) => [role, hexFromArgb(color.getArgb(dynamic))]),
  ) as MaterialRoles;
  schemes.set(key, roles);
  return roles;
}
