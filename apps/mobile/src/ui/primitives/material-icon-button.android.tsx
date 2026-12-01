import {
  FilledIconButton,
  FilledTonalIconButton,
  Icon,
  IconButton,
} from '@expo/ui/jetpack-compose';
import { semantics, size as nativeSize, testID } from '@expo/ui/jetpack-compose/modifiers';

import { useDesignTheme } from '../design/theme';
import { materialIconButton } from '../design/tokens';

export type MaterialIconButtonStyle = 'filled' | 'tonal' | 'standard';

export function MaterialIconButton({
  style,
  source,
  label,
  id,
  size,
  disabled = false,
  onPress,
}: {
  style: MaterialIconButtonStyle;
  source: number;
  label: string;
  id?: string;
  size: number;
  disabled?: boolean;
  onPress(): void;
}) {
  const theme = useDesignTheme();
  const Control =
    style === 'filled' ? FilledIconButton : style === 'tonal' ? FilledTonalIconButton : IconButton;
  const tone = style === 'filled' ? theme.tone.action : theme.tone.selected;
  return (
    <Control
      enabled={!disabled}
      onClick={onPress}
      colors={
        style === 'standard'
          ? { contentColor: theme.color.fg }
          : { containerColor: tone.fill, contentColor: tone.ink }
      }
      modifiers={[
        nativeSize(size, size),
        ...(id === undefined ? [] : [testID(id)]),
        semantics({ contentDescription: label }),
      ]}
    >
      <Icon source={source} size={materialIconButton.iconSize} />
    </Control>
  );
}
