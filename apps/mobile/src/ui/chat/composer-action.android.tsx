import { Host } from '@expo/ui/jetpack-compose';
import type { ComponentProps } from 'react';

import { hostTheme } from '../design/material-tokens';
import { useDesignTheme } from '../design/theme';
import { MaterialIconButton } from '../primitives/material-icon-button.android';
import type { ComposerActionButton as SharedComposerActionButton } from './composer-action';
import { composerControl } from './composer-chrome';
import type { ComposerSymbol } from './composer-symbol';

const sources: Record<ComposerSymbol, number> = {
  plus: require('../../../assets/header/add.xml'),
  xmark: require('../../../assets/header/close.xml'),
  'arrow.up': require('../../../assets/composer/arrow-upward.xml'),
  'chevron.up': require('../../../assets/composer/expand-less.xml'),
  'chevron.down': require('../../../assets/composer/expand-more.xml'),
  'mic.fill': require('../../../assets/composer/mic.xml'),
  'stop.fill': require('../../../assets/composer/stop.xml'),
};

export function ComposerActionButton({
  label,
  filled,
  disabled = false,
  onPress,
  testID,
  symbol,
}: ComponentProps<typeof SharedComposerActionButton>) {
  const theme = useDesignTheme();
  const size = composerControl(theme);
  return (
    <Host {...hostTheme(theme)} ignoreSafeAreaKeyboardInsets style={{ width: size, height: size }}>
      <MaterialIconButton
        style={filled ? 'filled' : 'standard'}
        source={sources[symbol]}
        label={label}
        size={size}
        disabled={disabled}
        onPress={onPress}
        {...(testID === undefined ? {} : { id: testID })}
      />
    </Host>
  );
}
