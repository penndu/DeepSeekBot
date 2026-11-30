import { Column, DropdownMenu, Host } from '@expo/ui/jetpack-compose';
import { width } from '@expo/ui/jetpack-compose/modifiers';
import { useRef, useState } from 'react';
import { hostTheme } from '../design/material-tokens';
import { useDesignTheme } from '../design/theme';
import { materialMenu } from '../design/tokens';
import { haptic } from '../haptics';
import { MaterialIconButton } from './material-icon-button.android';
import { MaterialMenuGroup } from './material-menu.android';
import { MenuIcon } from './menu-icon';
import type { PlusMenuButtonProps } from './plus-menu';

export function PlusMenuButton({
  label,
  testID,
  size,
  disabled = false,
  items,
}: PlusMenuButtonProps) {
  const theme = useDesignTheme();
  const [open, setOpen] = useState(false);
  const opened = useRef(false);
  const close = () => {
    opened.current = false;
    setOpen(false);
  };
  return (
    <Host {...hostTheme(theme)} ignoreSafeAreaKeyboardInsets style={{ width: size, height: size }}>
      <DropdownMenu
        expanded={open}
        onDismissRequest={close}
        color="transparent"
        shadowElevation={0}
      >
        <DropdownMenu.Trigger>
          <MaterialIconButton
            style="tonal"
            source={require('../../../assets/header/add.xml')}
            label={label}
            size={size}
            disabled={disabled}
            onPress={() => {
              if (disabled || opened.current) return;
              opened.current = true;
              haptic('menu');
              setOpen(true);
            }}
            {...(testID === undefined ? {} : { id: testID })}
          />
        </DropdownMenu.Trigger>
        <DropdownMenu.Items>
          <Column modifiers={[width(materialMenu.width)]}>
            <MaterialMenuGroup
              items={items.map((item) => ({
                key: item.id,
                label: item.label,
                testID: item.id,
                disabled,
                icon: (
                  <MenuIcon
                    icon={
                      item.symbol === 'photo'
                        ? 'photo'
                        : item.symbol === 'camera'
                          ? 'camera'
                          : 'folder'
                    }
                    color={theme.color.muted}
                    size={materialMenu.iconSize}
                  />
                ),
                onPress: () => {
                  if (disabled) return;
                  close();
                  item.run();
                },
              }))}
            />
          </Column>
        </DropdownMenu.Items>
      </DropdownMenu>
    </Host>
  );
}
