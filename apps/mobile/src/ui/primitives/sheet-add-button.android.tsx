import { Box, Column, FilledIconButton, Host, Icon } from '@expo/ui/jetpack-compose';
import {
  defaultMinSize,
  fillMaxSize,
  semantics,
  testID as testTag,
  width,
} from '@expo/ui/jetpack-compose/modifiers';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { hostTheme } from '../design/material-tokens';
import { useDesignTheme } from '../design/theme';
import { materialMenu } from '../design/tokens';
import { MaterialMenu, MaterialMenuGroup } from './material-menu.android';
import { useSheetContent } from './sheet-content';
import { MenuIcon } from './menu-icon';
import type { SheetAddButtonProps } from './sheet-add-button';

export function SheetAddButton({ label, actions, testID }: SheetAddButtonProps) {
  const theme = useDesignTheme();
  const [open, setOpen] = useState(false);
  const { ready, mount } = useSheetContent();
  const press = () => (actions.length === 1 ? actions[0]!.run() : setOpen(true));
  return (
    <View ref={mount} collapsable={false} style={{ minWidth: theme.touch, minHeight: theme.touch }}>
      {actions.length === 1 || !open ? null : (
        <Host
          {...hostTheme(theme)}
          ignoreSafeAreaKeyboardInsets
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
        >
          <MaterialMenu
            expanded
            onDismissRequest={() => setOpen(false)}
            trigger={
              <>
                <Box modifiers={[fillMaxSize()]} />
              </>
            }
          >
            <Column modifiers={[width(materialMenu.width)]}>
              <MaterialMenuGroup
                items={actions.map((action) => ({
                  key: action.label,
                  label: action.label,
                  destructive: false,
                  ...(action.testID === undefined ? {} : { testID: action.testID }),
                  icon: (
                    <MenuIcon
                      icon={action.icon}
                      color={theme.color.fg}
                      size={materialMenu.iconSize}
                    />
                  ),
                  onPress: () => {
                    setOpen(false);
                    action.run();
                  },
                }))}
              />
            </Column>
          </MaterialMenu>
        </Host>
      )}
      {ready ? (
        <Host matchContents {...hostTheme(theme)}>
          <FilledIconButton
            onClick={press}
            colors={{ containerColor: theme.color.accent, contentColor: theme.color.onAccent }}
            modifiers={[
              defaultMinSize({ minWidth: theme.touch, minHeight: theme.touch }),
              semantics({ contentDescription: label }),
              ...(testID === undefined ? [] : [testTag(testID)]),
            ]}
          >
            <Icon
              source={require('../../../assets/toolbar/add.png')}
              size={theme.type.title.line}
            />
          </FilledIconButton>
        </Host>
      ) : null}
    </View>
  );
}
