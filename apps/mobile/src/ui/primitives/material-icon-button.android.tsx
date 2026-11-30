import {
  FilledIconButton,
  Icon,
  IconButton,
  type PrimitiveBaseProps,
} from '@expo/ui/jetpack-compose';
import { semantics, size as nativeSize, testID } from '@expo/ui/jetpack-compose/modifiers';
import { requireNativeView, requireOptionalNativeModule } from 'expo';
import type { ComponentType, ReactNode } from 'react';
import { useReducedMotion } from 'react-native-reanimated';

import { useDesignTheme } from '../design/theme';
import { materialIconButton } from '../design/tokens';

export type MaterialIconButtonStyle = 'filled' | 'tonal' | 'field' | 'standard';

type ExpressiveProps = PrimitiveBaseProps & {
  children?: ReactNode;
  enabled: boolean;
  containerColor?: string;
  contentColor: string;
  reduceMotion: boolean;
  onButtonPress(): void;
};

const Expressive: ComponentType<ExpressiveProps> | undefined =
  requireOptionalNativeModule('MaterialExpressive') === null
    ? undefined
    : requireNativeView<ExpressiveProps>('MaterialExpressive', 'ExpressiveIconButtonView');

const tones = { filled: 'action', tonal: 'selected', field: 'field' } as const;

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
  const reduced = useReducedMotion();
  const tone = style === 'standard' ? undefined : theme.tone[tones[style]];
  const contentColor = tone?.ink ?? theme.color.fg;
  const modifiers = [
    nativeSize(size, size),
    ...(id === undefined ? [] : [testID(id)]),
    semantics({ contentDescription: label }),
  ];
  const icon = <Icon source={source} size={materialIconButton.iconSize} />;
  if (Expressive !== undefined)
    return (
      <Expressive
        enabled={!disabled}
        contentColor={contentColor}
        {...(tone === undefined ? {} : { containerColor: tone.fill })}
        reduceMotion={reduced}
        modifiers={modifiers}
        onButtonPress={onPress}
      >
        {icon}
      </Expressive>
    );
  if (tone === undefined)
    return (
      <IconButton
        enabled={!disabled}
        onClick={onPress}
        colors={{ contentColor }}
        modifiers={modifiers}
      >
        {icon}
      </IconButton>
    );
  return (
    <FilledIconButton
      enabled={!disabled}
      onClick={onPress}
      colors={{ containerColor: tone.fill, contentColor }}
      modifiers={modifiers}
    >
      {icon}
    </FilledIconButton>
  );
}
