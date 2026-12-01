import { Host, Icon, IconButton, IconToggleButton } from '@expo/ui/jetpack-compose';
import { semantics, testID as composeTestID } from '@expo/ui/jetpack-compose/modifiers';

import { hostTheme } from '../design/material-tokens';
import { useDesignTheme } from '../design/theme';
import { materialIconButton } from '../design/tokens';
import type { HeaderIcon, HeaderIconButtonProps } from './header-icon-button';

const icons: Record<HeaderIcon, number> = {
  menu: require('../../../assets/header/menu.xml'),
  more: require('../../../assets/header/more-vert.xml'),
  back: require('../../../assets/header/arrow-back.xml'),
  close: require('../../../assets/header/close.xml'),
  clear: require('../../../assets/header/close.xml'),
  archive: require('../../../assets/header/archive.xml'),
  filter: require('../../../assets/header/filter-list.xml'),
  search: require('../../../assets/header/search.xml'),
  settings: require('../../../assets/header/settings.xml'),
  edit: require('../../../assets/header/edit.xml'),
  add: require('../../../assets/header/add.xml'),
  browser: require('../../../assets/header/language.xml'),
  computer: require('../../../assets/header/computer.xml'),
  'hand-back': require('../../../assets/header/do-not-touch.xml'),
  call: require('../../../assets/header/call.xml'),
};

const navigation = new Set<HeaderIcon>(['back', 'close']);

export function HeaderIconButton({
  icon,
  label,
  testID,
  selected,
  onPress,
}: HeaderIconButtonProps) {
  const theme = useDesignTheme();
  const content = navigation.has(icon) ? theme.color.fg : theme.color.muted;
  const modifiers = [
    semantics({ contentDescription: label }),
    ...(testID === undefined ? [] : [composeTestID(testID)]),
  ];
  const glyph = <Icon source={icons[icon]} size={materialIconButton.iconSize} />;
  return (
    <Host
      {...hostTheme(theme)}
      style={{ width: materialIconButton.target, height: materialIconButton.target }}
    >
      {selected === undefined ? (
        <IconButton onClick={onPress} colors={{ contentColor: content }} modifiers={modifiers}>
          {glyph}
        </IconButton>
      ) : (
        <IconToggleButton
          checked={selected}
          onCheckedChange={() => onPress()}
          colors={{ contentColor: content, checkedContentColor: theme.color.accentText }}
          modifiers={modifiers}
        >
          {glyph}
        </IconToggleButton>
      )}
    </Host>
  );
}
