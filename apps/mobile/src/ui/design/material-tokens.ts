import { materialScheme } from './material-scheme';
import type { DesignTheme } from './theme';

export const materialType = {
  meta: 'bodySmall',
  body: 'bodyMedium',
  title: 'titleMedium',
  display: 'headlineSmall',
} as const;

export function hostTheme({ scheme, seed }: Pick<DesignTheme, 'scheme' | 'seed'>) {
  return {
    colorScheme: scheme,
    seedColor: seed,
    colorOverrides: materialScheme(seed, scheme),
  };
}
