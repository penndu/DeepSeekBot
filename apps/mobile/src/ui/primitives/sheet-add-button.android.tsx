import { Box, Column, Host } from '@expo/ui/jetpack-compose';
import { fillMaxSize, width } from '@expo/ui/jetpack-compose/modifiers';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { hostTheme } from '../design/material-tokens';
import { pressTint, useDesignTheme } from '../design/theme';
import { materialMenu, radius } from '../design/tokens';
import { PlusIcon } from '../shell/icons';
import { Pressable } from './press';
import { MaterialMenu, MaterialMenuGroup } from './material-menu.android';
import { MenuIcon } from './menu-icon';
import type { SheetAddButtonProps } from './sheet-add-button';

export function SheetAddButton({ label, actions, testID }: SheetAddButtonProps) {
  const theme = useDesignTheme();
  const [open, setOpen] = useState(false);
  const press = () => (actions.length === 1 ? actions[0]!.run() : setOpen(true));
  return (
    <View style={{ minWidth: theme.touch, minHeight: theme.touch }}>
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
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={actions.length === 1 ? undefined : { expanded: open }}
        onPress={press}
        android_ripple={{
          borderless: true,
          radius: theme.touch / 2,
          color: pressTint(theme.color.onAccent),
        }}
        style={{
          width: theme.touch,
          height: theme.touch,
          borderRadius: radius.round,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.color.accent,
        }}
      >
        <PlusIcon color={theme.color.onAccent} size={theme.type.title.line} />
      </Pressable>
    </View>
  );
}
