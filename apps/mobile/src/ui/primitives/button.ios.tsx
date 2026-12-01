import type { ComponentProps } from 'react';
import { useState } from 'react';
import { Host } from '@expo/ui';
import {
  Button as NativeButton,
  HStack,
  Image,
  ProgressView,
  Text,
  VStack,
} from '@expo/ui/swift-ui';
import {
  accessibilityAddTraits,
  accessibilityHidden,
  accessibilityLabel,
  accessibilityValue,
  buttonBorderShape,
  buttonStyle,
  contentShape,
  controlSize,
  disabled as controlDisabled,
  font,
  frame,
  multilineTextAlignment,
  shapes,
  tint,
} from '@expo/ui/swift-ui/modifiers';
import { controlCase } from '../platform-copy';
import { accessibilityTextSize, capsuleBorderShape } from '../design/large-text-fallback';
import { hostTheme } from '../design/material-tokens';
import { useDesignTheme } from '../design/theme';
import { space } from '../design/tokens';
import { useStrings } from '../strings';
import { useLiquidGlass } from './drawer-material';
import type { Button as SharedButton, ButtonSymbol } from './button';

import { Button as PressableButton } from './pressable-button';

export type { ButtonTone } from '../design/controls';

export const ACTION_SF_SYMBOL = {
  refresh: 'arrow.clockwise',
  check: 'checkmark',
  'shield-check': 'checkmark.shield',
  x: 'xmark',
  trash: 'trash',
  archive: 'archivebox',
  plus: 'plus',
  'message-square': 'bubble.left',
  settings: 'gearshape',
  'folder-key': 'folder.badge.gearshape',
  'external-link': 'arrow.up.right.square',
  terminal: 'terminal',
  info: 'info.circle',
  photo: 'photo',
} as const satisfies Record<ButtonSymbol, string>;

function nativeStyle(
  props: Pick<ComponentProps<typeof SharedButton>, 'tone' | 'variant'>,
  glass: boolean,
) {
  if (props.variant !== 'filled') return 'borderless';
  if (props.tone === 'primary') return glass ? 'glassProminent' : 'borderedProminent';
  return glass ? 'glass' : 'bordered';
}

export function Button(props: ComponentProps<typeof SharedButton>) {
  return props.variant === 'card-solid' ? (
    <PressableButton {...props} />
  ) : (
    <SwiftUIButton {...props} />
  );
}

function SwiftUIButton({
  label,
  onPress,
  tone = 'secondary',
  disabled = false,
  busy = false,
  selected = false,
  variant = 'filled',
  symbol,
  testID,
}: ComponentProps<typeof SharedButton>) {
  const t = useStrings();
  const theme = useDesignTheme();
  const glass = useLiquidGlass() && !accessibilityTextSize(theme.fontScale);
  const border = capsuleBorderShape(theme.fontScale);
  const [height, setHeight] = useState<number>();
  const style = nativeStyle({ tone, variant }, glass);
  const bezel = style !== 'borderless';
  const Stack = theme.largeText ? VStack : HStack;
  return (
    <Host
      matchContents={{ vertical: true }}
      ignoreSafeArea="all"
      {...hostTheme(theme)}
      style={{ alignSelf: 'stretch', flexGrow: 1, maxHeight: height }}
      onLayoutContent={(event) => setHeight(event.nativeEvent.height)}
    >
      <NativeButton
        {...(testID ? { testID } : {})}
        role={tone === 'danger' ? 'destructive' : 'default'}
        onPress={onPress}
        modifiers={[
          buttonStyle(style),
          ...(bezel
            ? [
                border.shape === 'capsule'
                  ? buttonBorderShape(border.shape)
                  : buttonBorderShape(border.shape, border.cornerRadius),
              ]
            : []),
          controlSize('large'),
          tint(tone === 'danger' ? theme.color.danger : theme.color.accent),
          controlDisabled(disabled || busy),
          accessibilityLabel(label),
          ...(selected ? [accessibilityAddTraits(['isSelected'])] : []),
          ...(busy ? [accessibilityValue(t.loading)] : []),
        ]}
      >
        <Stack
          spacing={theme.largeText ? space.x2 : space.x3}
          modifiers={[
            frame({ maxWidth: Infinity, minHeight: bezel ? theme.touch - space.x5 : theme.touch }),
            ...(bezel ? [] : [contentShape(shapes.rectangle())]),
          ]}
        >
          {busy ? (
            <ProgressView />
          ) : symbol ? (
            <Image
              systemName={ACTION_SF_SYMBOL[symbol]}
              modifiers={[font({ textStyle: 'body' }), accessibilityHidden()]}
            />
          ) : null}
          <Text
            modifiers={[
              font({ textStyle: 'body', weight: 'semibold' }),
              multilineTextAlignment('center'),
            ]}
          >
            {controlCase(selected ? label + ' · ' + t.selectedChoice : label)}
          </Text>
        </Stack>
      </NativeButton>
    </Host>
  );
}
