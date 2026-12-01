import { Box, Column, Host } from '@expo/ui/jetpack-compose';
import { fillMaxSize, width } from '@expo/ui/jetpack-compose/modifiers';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { hostTheme } from '../design/material-tokens';
import { useDesignTheme } from '../design/theme';
import { materialMenu } from '../design/tokens';
import {
  MaterialMenu,
  MaterialMenuGroup,
  type MaterialMenuItem,
} from '../primitives/material-menu.android';
import { useStrings } from '../strings';
import type { ActivityFilterButtonProps } from './activity-filter-button';
import { activityChoiceGroups, DEFAULT_ACTIVITY, toggleActivitySource } from './activity-filters';
import { HeaderAction } from './header-action';

export function ActivityFilterButton({ filtered, options, onFilter }: ActivityFilterButtonProps) {
  const t = useStrings();
  const theme = useDesignTheme();
  const [open, setOpen] = useState(false);
  const { filter } = options;
  const after = (run: () => void) => () => {
    setOpen(false);
    run();
  };
  const choices = activityChoiceGroups(options, t)
    .filter(({ key }) => key === 'sort' || key === 'category')
    .map(({ key, label, choices: items }): MaterialMenuItem => ({
      key,
      label,
      testID: `activity-menu-${key}`,
      onPress() {},
      submenu: items.map((choice) => ({
        key: choice.key,
        label: choice.label,
        selected: choice.selected,
        onPress: after(choice.choose),
      })),
    }));
  const source = (key: 'bot' | 'native', label: string): MaterialMenuItem => ({
    key,
    label,
    testID: `activity-menu-${key}`,
    checked: filter.source === undefined || filter.source === key,
    onPress: () => options.onFilter(toggleActivitySource(filter, key)),
  });
  return (
    <View>
      <Host
        {...hostTheme(theme)}
        ignoreSafeAreaKeyboardInsets
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
      >
        <MaterialMenu
          expanded={open}
          onDismissRequest={() => setOpen(false)}
          trigger={
            <>
              <Box modifiers={[fillMaxSize()]} />
            </>
          }
        >
          <Column
            modifiers={[width(materialMenu.width)]}
            verticalArrangement={{ spacedBy: materialMenu.groupGap }}
          >
            <MaterialMenuGroup
              items={[
                {
                  key: 'unread',
                  label: t.activityUnreadOnly,
                  testID: 'activity-menu-unread',
                  checked: filter.unreadOnly === true,
                  onPress: () =>
                    options.onFilter({ ...filter, unreadOnly: filter.unreadOnly !== true }),
                },
              ]}
            />
            <MaterialMenuGroup
              header={t.activityFrom}
              items={[source('bot', t.bots), source('native', t.hostSessions.title)]}
            />
            <MaterialMenuGroup items={choices} />
            <MaterialMenuGroup
              items={[
                {
                  key: 'all',
                  label: t.activityAllFilters,
                  testID: 'activity-menu-all',
                  onPress: after(onFilter),
                },
                ...(filtered
                  ? [
                      {
                        key: 'reset',
                        label: t.activityReset,
                        testID: 'activity-menu-reset',
                        onPress: after(() => {
                          options.onFilter(DEFAULT_ACTIVITY);
                          options.onSort('default');
                        }),
                      },
                    ]
                  : []),
              ]}
            />
          </Column>
        </MaterialMenu>
      </Host>
      <HeaderAction
        icon="filter"
        label={t.activityOptions}
        testID="activity-filter-button"
        active={filtered}
        onPress={() => setOpen(true)}
      />
    </View>
  );
}
