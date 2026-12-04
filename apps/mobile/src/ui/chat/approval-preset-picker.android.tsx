import { Box, Column, Host, Text as ComposeText } from '@expo/ui/jetpack-compose';
import {
  fillMaxSize,
  fillMaxWidth,
  padding,
  testID,
  width,
} from '@expo/ui/jetpack-compose/modifiers';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { hostTheme } from '../design/material-tokens';
import { useDesignTheme } from '../design/theme';
import { materialMenu, presetChip, radius, space } from '../design/tokens';
import { MaterialMenu, MaterialMenuGroup } from '../primitives/material-menu.android';
import { SystemSymbol } from '../primitives/system-symbol';
import { Text } from '../primitives/text';
import { ChevronDownIcon } from '../shell/icons';
import type { ApprovalPresetPickerProps } from './approval-preset-picker';

export function ApprovalPresetPicker({
  label,
  value,
  header,
  note,
  options,
  manageLabel,
  disabled,
  maxWidth,
  onSelect,
  onManage,
}: ApprovalPresetPickerProps) {
  const theme = useDesignTheme();
  const [open, setOpen] = useState(false);
  const iconSize = theme.type.meta.size * theme.fontScale;
  const inset = space.x3;
  if (disabled && open) setOpen(false);
  const blank = <View style={{ width: materialMenu.iconSize, height: materialMenu.iconSize }} />;
  return (
    <View style={{ maxWidth: '100%' }}>
      <Host
        {...hostTheme(theme)}
        ignoreSafeAreaKeyboardInsets
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
      >
        <MaterialMenu
          expanded={open && !disabled}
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
              header={header}
              items={options.map((option) => ({
                key: option.key,
                label:
                  option.detail === undefined ? option.title : `${option.title} · ${option.detail}`,
                selected: option.selected,
                ...(option.disabled === true ? { disabled: true } : {}),
                testID: `approval-preset-option-${option.key}`,
                icon: blank,
                onPress: () => {
                  setOpen(false);
                  onSelect(option);
                },
              }))}
            >
              <ComposeText
                color={theme.color.muted}
                style={{ typography: 'bodySmall', lineBreak: 'heading' }}
                modifiers={[
                  fillMaxWidth(),
                  testID('approval-preset-note'),
                  padding(
                    materialMenu.horizontalPadding,
                    materialMenu.verticalPadding,
                    materialMenu.horizontalPadding,
                    materialMenu.verticalPadding,
                  ),
                ]}
              >
                {note}
              </ComposeText>
            </MaterialMenuGroup>
            {manageLabel === undefined || onManage === undefined ? null : (
              <MaterialMenuGroup
                items={[
                  {
                    key: 'manage',
                    label: manageLabel,
                    testID: 'approval-preset-manage',
                    icon: (
                      <SystemSymbol
                        name={{ ios: 'slider.horizontal.3', android: 'tune' }}
                        color={theme.color.fg}
                        size={materialMenu.iconSize}
                      />
                    ),
                    onPress: () => {
                      setOpen(false);
                      onManage();
                    },
                  },
                ]}
              />
            )}
          </Column>
        </MaterialMenu>
      </Host>
      <Pressable
        testID="approval-preset-trigger"
        disabled={disabled}
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded: open && !disabled, disabled }}
        hitSlop={Math.max(0, (theme.touch - presetChip.height) / 2)}
        android_ripple={{ color: theme.layer.sheet.pressed, borderless: false }}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          alignSelf: 'flex-end',
          gap: space.x1,
          minHeight: presetChip.height,
          paddingLeft: inset,
          paddingRight: space.x2,
          borderRadius: radius.round,
          overflow: 'hidden',
          backgroundColor: theme.tone.selected.fill,
          opacity: disabled ? 0.6 : 1,
        }}
      >
        <Text
          variant="meta"
          numberOfLines={theme.largeText ? undefined : 1}
          style={{
            flexShrink: 1,
            color: theme.tone.selected.ink,
            ...(maxWidth === undefined
              ? {}
              : { maxWidth: Math.max(0, maxWidth - iconSize - space.x1 - inset - space.x2) }),
          }}
        >
          {value}
        </Text>
        <ChevronDownIcon color={theme.tone.selected.ink} size={iconSize} />
      </Pressable>
    </View>
  );
}
