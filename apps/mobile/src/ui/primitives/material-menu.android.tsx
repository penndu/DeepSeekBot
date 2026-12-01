import {
  Box,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuPopup,
  type DropdownMenuPopupProps,
  RNHostView,
  SelectableDropdownMenuItem,
  Text,
} from '@expo/ui/jetpack-compose';
import { fillMaxWidth, padding, semantics, testID } from '@expo/ui/jetpack-compose/modifiers';
import type { ComponentProps, ReactElement, ReactNode } from 'react';

import { useDesignTheme } from '../design/theme';
import { materialMenu } from '../design/tokens';
import { SystemSymbol } from './system-symbol';

export type MaterialMenuItem = {
  key: string;
  label: string;
  icon?: ReactElement | undefined;
  onPress(): void;
  disabled?: boolean;
  destructive?: boolean;
  selected?: boolean;
  testID?: string;
};

export function MaterialMenu({
  expanded,
  onDismissRequest,
  properties,
  modifiers,
  trigger,
  children,
}: Pick<DropdownMenuPopupProps, 'onDismissRequest' | 'properties'> & {
  expanded: boolean;
  modifiers?: ComponentProps<typeof Box>['modifiers'];
  trigger: ReactNode;
  children: ReactNode;
}) {
  return (
    <Box {...(modifiers === undefined ? {} : { modifiers })}>
      {trigger}
      <DropdownMenuPopup
        expanded={expanded}
        {...(onDismissRequest === undefined ? {} : { onDismissRequest })}
        {...(properties === undefined ? {} : { properties })}
      >
        {children}
      </DropdownMenuPopup>
    </Box>
  );
}

export function MaterialMenuGroup({
  items,
  header,
}: {
  items: readonly MaterialMenuItem[];
  header?: string | undefined;
}) {
  const theme = useDesignTheme();
  return (
    <DropdownMenuGroup
      containerColor={theme.color.elevated}
      modifiers={[fillMaxWidth(), testID('action-menu-group')]}
    >
      {header === undefined ? null : (
        <Text
          color={theme.color.muted}
          style={{ typography: 'titleSmall' }}
          modifiers={[
            fillMaxWidth(),
            testID('material-menu-header'),
            padding(
              materialMenu.horizontalPadding,
              materialMenu.verticalPadding,
              materialMenu.horizontalPadding,
              materialMenu.verticalPadding,
            ),
          ]}
        >
          {header}
        </Text>
      )}
      {items.map((item, index) => {
        const position = { index, count: items.length };
        const modifiers = [
          fillMaxWidth(),
          ...(item.testID ? [testID(item.testID)] : []),
          semantics({ contentDescription: item.label }),
        ];
        const label = <Text style={{ typography: 'labelLarge' }}>{item.label}</Text>;
        const icon =
          item.icon === undefined ? null : <RNHostView matchContents>{item.icon}</RNHostView>;
        if (item.selected === undefined)
          return (
            <DropdownMenuItem
              key={item.key}
              shape={position}
              enabled={item.disabled !== true}
              onClick={item.onPress}
              modifiers={modifiers}
              {...(item.destructive
                ? {
                    elementColors: {
                      textColor: theme.color.danger,
                      leadingIconColor: theme.color.danger,
                    },
                  }
                : {})}
            >
              <DropdownMenuItem.Text>{label}</DropdownMenuItem.Text>
              {icon === null ? null : (
                <DropdownMenuItem.LeadingIcon>{icon}</DropdownMenuItem.LeadingIcon>
              )}
            </DropdownMenuItem>
          );
        return (
          <SelectableDropdownMenuItem
            key={item.key}
            selected={item.selected}
            shapes={position}
            enabled={item.disabled !== true}
            onClick={item.onPress}
            modifiers={modifiers}
            colors={{
              containerColor: theme.color.elevated,
              selectedContainerColor: theme.tone.special.fill,
              selectedTextColor: theme.tone.special.ink,
              selectedLeadingIconColor: theme.tone.special.ink,
              selectedTrailingContentColor: theme.tone.special.ink,
            }}
          >
            <SelectableDropdownMenuItem.Text>{label}</SelectableDropdownMenuItem.Text>
            {icon === null ? null : (
              <SelectableDropdownMenuItem.LeadingIcon>
                {icon}
              </SelectableDropdownMenuItem.LeadingIcon>
            )}
            {item.selected ? (
              <SelectableDropdownMenuItem.TrailingContent>
                <RNHostView matchContents>
                  <SystemSymbol
                    name={{ ios: 'checkmark', android: 'check' }}
                    color={theme.tone.special.ink}
                    size={materialMenu.iconSize}
                  />
                </RNHostView>
              </SelectableDropdownMenuItem.TrailingContent>
            ) : null}
          </SelectableDropdownMenuItem>
        );
      })}
    </DropdownMenuGroup>
  );
}
