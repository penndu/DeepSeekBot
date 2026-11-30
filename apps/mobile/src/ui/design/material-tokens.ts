import { materialScheme } from './material-scheme';
import type { ColorStyle } from './theme-options';
import type { DesignTheme } from './theme';

export const materialType = {
  meta: 'bodySmall',
  body: 'bodyMedium',
  title: 'titleMedium',
  display: 'headlineSmall',
} as const;

export function hostTheme({
  scheme,
  seed,
  surfaceSeed,
  style,
}: Pick<DesignTheme, 'scheme' | 'seed' | 'surfaceSeed' | 'style'>) {
  return {
    colorScheme: scheme,
    seedColor: seed,
    colorOverrides: materialScheme(seed, scheme, surfaceSeed, style),
  };
}

export function styleSwatch(
  { scheme, seed }: Pick<DesignTheme, 'scheme' | 'seed'>,
  style: ColorStyle,
): readonly [string, string] {
  const roles = materialScheme(seed, scheme, seed, style);
  return [roles.surface, style === 'trueColor' ? roles.primaryContainer : roles.primary];
}
