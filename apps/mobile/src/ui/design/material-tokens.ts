import { materialScheme } from './material-scheme';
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
}: Pick<DesignTheme, 'scheme' | 'seed' | 'surfaceSeed'>) {
  return {
    colorScheme: scheme,
    seedColor: seed,
    colorOverrides: materialScheme(seed, scheme, surfaceSeed),
  };
}
