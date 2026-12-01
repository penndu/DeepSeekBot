import { Shape } from '@expo/ui/jetpack-compose';
import { background, clip } from '@expo/ui/jetpack-compose/modifiers';

import type { DesignTheme, ToneName } from './resolve-theme';

export function composeIsland(theme: DesignTheme, height: number, name: ToneName = 'field') {
  const { fill, ink } = theme.tone[name];
  const pill = { type: 'roundedCorner', radius: height / 2 } as const;
  return {
    surface: { color: 'transparent', contentColor: ink, shape: Shape.Pill({}) },
    modifiers: [clip(pill), background(fill)],
  };
}
