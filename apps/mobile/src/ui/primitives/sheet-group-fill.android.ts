import { useContext } from 'react';

import type { LayerName } from '../design/layers';
import { useDesignTheme } from '../design/theme';
import { SystemSheet } from './system-sheet';

export function useSheetGroupFill(on: LayerName) {
  const theme = useDesignTheme();
  const layer = theme.layer[on];
  const system = useContext(SystemSheet);
  return system
    ? {
        fill: theme.color.elevated,
        pressed: theme.color.field,
        divider: theme.layer.sheet.divider,
      }
    : { fill: layer.fill, pressed: layer.pressed, divider: layer.divider };
}
