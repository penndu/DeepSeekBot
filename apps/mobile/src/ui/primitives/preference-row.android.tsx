import { Box, Column, DropdownMenu, Host } from '@expo/ui/jetpack-compose';
import { fillMaxSize, width } from '@expo/ui/jetpack-compose/modifiers';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { hostTheme } from '../design/material-tokens';
import { useDesignTheme } from '../design/theme';
import { materialMenu, radius } from '../design/tokens';
import { MaterialMenuGroup } from './material-menu.android';
import { SettingsRow } from './settings-row';
import { RowIcon } from './row-icon';
import type { PreferenceRowProps } from './preference-row';

export function PreferenceRow<T extends string>({
  title,
  icon,
  on = 'sheet',
  testID,
  value,
  options,
  onChange,
}: PreferenceRowProps<T>) {
  const theme = useDesignTheme();
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Host {...hostTheme(theme)} pointerEvents="none" style={StyleSheet.absoluteFill}>
        <DropdownMenu
          expanded={open}
          onDismissRequest={() => setOpen(false)}
          color="transparent"
          shadowElevation={0}
        >
          <DropdownMenu.Trigger>
            <Box modifiers={[fillMaxSize()]} />
          </DropdownMenu.Trigger>
          <DropdownMenu.Items>
            <Column modifiers={[width(materialMenu.width)]}>
              <MaterialMenuGroup
                items={options.map((option) => ({
                  key: option.value,
                  label: option.label,
                  selected: option.value === value,
                  testID: `${testID}-${option.value}`,
                  icon:
                    option.swatch !== undefined ? (
                      <View
                        style={{
                          width: materialMenu.iconSize,
                          height: materialMenu.iconSize,
                          borderRadius: radius.round,
                          overflow: 'hidden',
                          flexDirection: 'row',
                        }}
                      >
                        {option.swatch.map((color) => (
                          <View key={color} style={{ flex: 1, backgroundColor: color }} />
                        ))}
                      </View>
                    ) : option.icon === undefined ? undefined : (
                      <RowIcon
                        name={option.icon}
                        color={option.value === value ? theme.color.accent : theme.color.fg}
                        size={materialMenu.iconSize}
                      />
                    ),
                  onPress: () => {
                    setOpen(false);
                    onChange(option.value);
                  },
                }))}
              />
            </Column>
          </DropdownMenu.Items>
        </DropdownMenu>
      </Host>
      <SettingsRow
        on={on}
        title={title}
        {...(icon === undefined ? {} : { icon })}
        detail={options.find((option) => option.value === value)?.label ?? value}
        testID={testID}
        expanded={open}
        onPress={() => setOpen(true)}
      />
    </View>
  );
}
