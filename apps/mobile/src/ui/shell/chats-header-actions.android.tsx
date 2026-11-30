import {
  Column,
  Host,
  Icon,
  SplitButtonLayout,
  SplitButtonLeadingButton,
  SplitButtonTrailingButton,
} from '@expo/ui/jetpack-compose';
import { semantics, testID, width } from '@expo/ui/jetpack-compose/modifiers';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { hostTheme } from '../design/material-tokens';
import { useDesignTheme } from '../design/theme';
import { materialIconButton, materialMenu } from '../design/tokens';
import { haptic } from '../haptics';
import { MaterialMenu, MaterialMenuGroup } from '../primitives/material-menu.android';
import { MenuIcon } from '../primitives/menu-icon';
import type { ChatsCreateEntry } from './chats-create';
import type { ChatsHeaderActionsProps } from './chats-header-actions';
import { HeaderAction } from './header-action';

const searchIcon = require('../../../assets/header/search.xml');
const addIcon = require('../../../assets/header/add.xml');

export function ChatsHeaderActions({ search, create }: ChatsHeaderActionsProps) {
  const theme = useDesignTheme();
  const [open, setOpen] = useState(false);
  const opened = useRef(false);
  if (create === undefined)
    return (
      <View collapsable={false}>
        {search.bar}
        <HeaderAction
          icon="search"
          label={search.label}
          testID="search-button"
          onPress={search.onPress}
        />
      </View>
    );
  const colors = {
    containerColor: theme.tone.selected.fill,
    contentColor: theme.tone.selected.ink,
  };
  const close = () => {
    opened.current = false;
    setOpen(false);
  };
  const row = (entry: ChatsCreateEntry) => ({
    key: entry.id,
    label: entry.label,
    testID: `chats-create-${entry.id}`,
    disabled: create.disabled,
    icon: <MenuIcon icon={entry.glyph} color={theme.color.fg} size={materialMenu.iconSize} />,
    onPress: () => {
      close();
      entry.run();
    },
  });
  return (
    <View
      collapsable={false}
      style={{ minHeight: materialIconButton.target, justifyContent: 'center' }}
    >
      {search.bar}
      <Host {...hostTheme(theme)} matchContents>
        <SplitButtonLayout>
          <SplitButtonLayout.LeadingButton>
            <SplitButtonLeadingButton
              colors={colors}
              onClick={search.onPress}
              modifiers={[semantics({ contentDescription: search.label }), testID('search-button')]}
            >
              <Icon source={searchIcon} size={materialIconButton.iconSize} />
            </SplitButtonLeadingButton>
          </SplitButtonLayout.LeadingButton>
          <SplitButtonLayout.TrailingButton>
            <MaterialMenu
              expanded={open && !create.disabled}
              onDismissRequest={close}
              trigger={
                <>
                  <SplitButtonTrailingButton
                    checked={open}
                    enabled={!create.disabled}
                    colors={colors}
                    onCheckedChange={() => {
                      if (opened.current) return close();
                      opened.current = true;
                      haptic('menu');
                      setOpen(true);
                    }}
                    modifiers={[
                      semantics({ contentDescription: create.label }),
                      testID('chats-create-button'),
                    ]}
                  >
                    <Icon source={addIcon} size={materialIconButton.iconSize} />
                  </SplitButtonTrailingButton>
                </>
              }
            >
              <Column
                modifiers={[width(materialMenu.width)]}
                verticalArrangement={{ spacedBy: materialMenu.groupGap }}
              >
                {create.bot ? (
                  <MaterialMenuGroup
                    header={create.bot.label}
                    items={create.bot.sources.map(row)}
                  />
                ) : null}
                {create.actions.length > 0 ? (
                  <MaterialMenuGroup items={create.actions.map(row)} />
                ) : null}
              </Column>
            </MaterialMenu>
          </SplitButtonLayout.TrailingButton>
        </SplitButtonLayout>
      </Host>
    </View>
  );
}
