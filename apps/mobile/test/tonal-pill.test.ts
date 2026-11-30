import { expect, it, vi } from 'vitest';

vi.mock('@expo/ui/jetpack-compose', () => ({ Shape: { Pill: () => 'pill' } }));
vi.mock('@expo/ui/jetpack-compose/modifiers', () => ({
  background: (fill: string) => ({ fill }),
  clip: () => ({ clip: true }),
}));

import { tonalPill } from '../src/ui/design/tonal-pill.android';
import { resolveTheme } from '../src/ui/design/resolve-theme';

it.each(['light', 'dark'] as const)('draws a flat tonal pill without a border in %s', (scheme) => {
  const theme = { ...resolveTheme(scheme, {}, 'android') } as Parameters<typeof tonalPill>[0];
  const { surface, modifiers } = tonalPill(theme, 48, 'selected');
  expect(surface).toEqual({
    color: 'transparent',
    contentColor: theme.tone.selected.ink,
    shape: 'pill',
  });
  expect(modifiers).toEqual([{ clip: true }, { fill: theme.tone.selected.fill }]);
  expect(tonalPill(theme, 48).modifiers[1]).toEqual({ fill: theme.tone.field.fill });
});
