import {
  argbFromHex,
  type DynamicScheme,
  Hct,
  hexFromArgb,
  SchemeMonochrome,
  SchemeVibrant,
  type TonalPalette,
} from '@material/material-color-utilities';

import type { ColorScheme } from '@botharness/host-client/ui/design/color-math';

const NEUTRAL_CHROMA = 8;

type Family = 'primary' | 'secondary' | 'tertiary' | 'neutral' | 'neutralVariant' | 'error';
type Tones = readonly [light: number, dark: number];

const ROLES = {
  primary: ['primary', [40, 80]],
  onPrimary: ['primary', [100, 20]],
  primaryContainer: ['primary', [90, 30]],
  onPrimaryContainer: ['primary', [30, 90]],
  inversePrimary: ['primary', [80, 40]],
  secondary: ['secondary', [40, 80]],
  onSecondary: ['secondary', [100, 20]],
  secondaryContainer: ['secondary', [90, 30]],
  onSecondaryContainer: ['secondary', [30, 90]],
  tertiary: ['tertiary', [40, 80]],
  onTertiary: ['tertiary', [100, 20]],
  tertiaryContainer: ['tertiary', [90, 30]],
  onTertiaryContainer: ['tertiary', [30, 90]],
  background: ['neutral', [98, 6]],
  onBackground: ['neutral', [10, 90]],
  surface: ['neutral', [98, 6]],
  onSurface: ['neutral', [10, 90]],
  surfaceVariant: ['neutralVariant', [90, 30]],
  onSurfaceVariant: ['neutralVariant', [30, 80]],
  surfaceTint: ['primary', [40, 80]],
  inverseSurface: ['neutral', [20, 90]],
  inverseOnSurface: ['neutral', [95, 20]],
  error: ['error', [40, 80]],
  onError: ['error', [100, 20]],
  errorContainer: ['error', [90, 30]],
  onErrorContainer: ['error', [30, 90]],
  outline: ['neutralVariant', [50, 60]],
  outlineVariant: ['neutralVariant', [80, 30]],
  surfaceBright: ['neutral', [98, 24]],
  surfaceDim: ['neutral', [87, 6]],
  surfaceContainer: ['neutral', [94, 12]],
  surfaceContainerHigh: ['neutral', [92, 17]],
  surfaceContainerHighest: ['neutral', [90, 22]],
  surfaceContainerLow: ['neutral', [96, 10]],
  surfaceContainerLowest: ['neutral', [100, 4]],
} as const satisfies Record<string, readonly [Family, Tones]>;

export type MaterialRole = keyof typeof ROLES;
export type MaterialRoles = Readonly<Record<MaterialRole, `#${string}`>>;

const MONOCHROME: Partial<Record<MaterialRole, Tones>> = {
  primary: [0, 100],
  onPrimary: [90, 10],
  primaryContainer: [25, 85],
  onPrimaryContainer: [100, 0],
  onSecondary: [100, 10],
  secondaryContainer: [85, 30],
  onSecondaryContainer: [10, 90],
  tertiary: [25, 90],
  onTertiary: [90, 10],
  tertiaryContainer: [49, 60],
  onTertiaryContainer: [100, 0],
  onErrorContainer: [10, 90],
};

const SURFACE_ROLES = [
  'background',
  'onBackground',
  'surface',
  'onSurface',
  'surfaceVariant',
  'onSurfaceVariant',
  'inverseSurface',
  'inverseOnSurface',
  'outline',
  'outlineVariant',
  'surfaceBright',
  'surfaceDim',
  'surfaceContainer',
  'surfaceContainerHigh',
  'surfaceContainerHighest',
  'surfaceContainerLow',
  'surfaceContainerLowest',
] as const satisfies readonly MaterialRole[];

const schemes = new Map<string, MaterialRoles>();

function paletteOf(dynamic: DynamicScheme, family: Family): TonalPalette {
  return dynamic[`${family}Palette`];
}

function build(
  seed: string,
  scheme: ColorScheme,
  inherited: Partial<MaterialRoles>,
): MaterialRoles {
  const source = Hct.fromInt(argbFromHex(seed));
  const grey = source.chroma < NEUTRAL_CHROMA;
  const Variant = grey ? SchemeMonochrome : SchemeVibrant;
  const dark = scheme === 'dark';
  const dynamic = new Variant(source, dark, 0);
  const index = dark ? 1 : 0;
  return Object.fromEntries(
    (Object.keys(ROLES) as MaterialRole[]).map((role) => {
      const [family, vibrant] = ROLES[role];
      const tones = (grey ? MONOCHROME[role] : undefined) ?? vibrant;
      return [role, inherited[role] ?? hexFromArgb(paletteOf(dynamic, family).tone(tones[index]))];
    }),
  ) as MaterialRoles;
}

export function materialScheme(
  seed: string,
  scheme: ColorScheme,
  surfaceSeed = seed,
): MaterialRoles {
  const key = `${scheme}:${seed.toLowerCase()}:${surfaceSeed.toLowerCase()}`;
  const known = schemes.get(key);
  if (known !== undefined) return known;
  const inherited: Partial<Record<MaterialRole, `#${string}`>> = {};
  if (surfaceSeed.toLowerCase() !== seed.toLowerCase()) {
    const surfaces = materialScheme(surfaceSeed, scheme);
    for (const role of SURFACE_ROLES) inherited[role] = surfaces[role];
  }
  const roles = build(seed, scheme, inherited);
  schemes.set(key, roles);
  return roles;
}
