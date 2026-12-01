import { Button, Host, Image } from '@expo/ui/swift-ui';
import {
  accessibilityAddTraits,
  accessibilityLabel,
  buttonBorderShape,
  dynamicTypeSize,
  font,
  foregroundStyle,
  frame,
} from '@expo/ui/swift-ui/modifiers';

import { useDesignTheme } from '../design/theme';
import { space } from '../design/tokens';
import type { HeaderActionProps } from './header-glyph';
import { HeaderIconButton } from './header-icon-button';
import { systemGlass } from '../surface/system-surface';
import { glassButton } from '../surface/glass-modifiers.ios';

const symbols = {
  archive: 'archivebox',
  filter: 'line.3.horizontal.decrease',
  more: 'ellipsis',
  add: 'plus',
  search: 'magnifyingglass',
  settings: 'gearshape',
  tob: 'chevron.down.circle',
} as const;

export function HeaderAction({ icon, label, testID, active = false, onPress }: HeaderActionProps) {
  const theme = useDesignTheme();
  if (!systemGlass())
    return (
      <HeaderIconButton
        icon={icon}
        label={label}
        testID={testID}
        selected={active}
        onPress={onPress}
      />
    );
  return (
    <Host
      key={theme.scheme}
      testID={testID}
      colorScheme={theme.scheme}
      style={{ width: theme.touch, height: theme.touch }}
    >
      <Button
        onPress={onPress}
        modifiers={[
          glassButton(true, 'plain'),
          buttonBorderShape('circle'),
          accessibilityLabel(label),
          accessibilityAddTraits(active ? ['isSelected'] : []),
          foregroundStyle(active ? theme.color.accent : theme.color.fg),
        ]}
      >
        <Image
          systemName={symbols[icon]}
          modifiers={[
            font({ textStyle: 'body', weight: 'medium' }),
            dynamicTypeSize({ max: 'xxxLarge' }),
            frame({ width: theme.touch - space.x5, height: theme.touch - space.x5 }),
          ]}
        />
      </Button>
    </Host>
  );
}
