import {
  Box,
  Column,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuPopup,
  type DropdownMenuPopupProps,
  type PrimitiveBaseProps,
  RNHostView,
  SelectableDropdownMenuItem,
  Text,
} from '@expo/ui/jetpack-compose';
import {
  fillMaxWidth,
  padding,
  semantics,
  testID,
  width,
} from '@expo/ui/jetpack-compose/modifiers';
import { useState, type ComponentProps, type ReactElement, type ReactNode } from 'react';
import { View } from 'react-native';

import { useDesignTheme } from '../design/theme';
import { materialMenu } from '../design/tokens';
import { expressiveView } from './expressive-view';
import { SystemSymbol } from './system-symbol';

export type MaterialMenuItem = {
  key: string;
  label: string;
  detail?: string | undefined;
  accessibilityLabel?: string;
  icon?: ReactElement | undefined;
  onPress(): void;
  disabled?: boolean;
  destructive?: boolean;
  selected?: boolean;
  checked?: boolean;
  submenu?: readonly MaterialMenuItem[];
  testID?: string;
};

type CheckableProps = PrimitiveBaseProps & {
  children?: ReactNode;
  label: string;
  checked: boolean;
  enabled: boolean;
  index: number;
  count: number;
  containerColor: string;
  checkedContainerColor: string;
  checkedContentColor: string;
  onMenuItemChecked(): void;
};

const Checkable = expressiveView<CheckableProps>('ExpressiveCheckableMenuItemView');

function Glyph({ children }: { children: ReactElement }) {
  return (
    <RNHostView matchContents>
      <View
        testID="menu-glyph"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {children}
      </View>
    </RNHostView>
  );
}

function SubmenuItem({
  item,
  submenu,
  position,
}: {
  item: MaterialMenuItem;
  submenu: readonly MaterialMenuItem[];
  position: { index: number; count: number };
}) {
  const theme = useDesignTheme();
  const [open, setOpen] = useState(false);
  return (
    <Box modifiers={[fillMaxWidth()]}>
      <DropdownMenuItem
        shape={position}
        enabled={item.disabled !== true}
        onClick={() => setOpen(true)}
        modifiers={[
          fillMaxWidth(),
          ...(item.testID ? [testID(item.testID)] : []),
          semantics({ contentDescription: item.label }),
        ]}
      >
        <DropdownMenuItem.Text>
          <Text style={{ typography: 'labelLarge' }}>{item.label}</Text>
        </DropdownMenuItem.Text>
        {item.icon === undefined ? null : (
          <DropdownMenuItem.LeadingIcon>
            <Glyph>{item.icon}</Glyph>
          </DropdownMenuItem.LeadingIcon>
        )}
        <DropdownMenuItem.TrailingIcon>
          <Glyph>
            <SystemSymbol
              name={{ ios: 'chevron.right', android: 'chevron_right' }}
              color={theme.color.muted}
              size={materialMenu.iconSize}
            />
          </Glyph>
        </DropdownMenuItem.TrailingIcon>
      </DropdownMenuItem>
      <DropdownMenuPopup
        expanded={open}
        anchorPosition="end"
        onDismissRequest={() => setOpen(false)}
      >
        <Column modifiers={[width(materialMenu.width)]}>
          <MaterialMenuGroup
            header={item.label}
            items={submenu.map((child) => ({
              ...child,
              onPress: () => {
                setOpen(false);
                child.onPress();
              },
            }))}
          />
        </Column>
      </DropdownMenuPopup>
    </Box>
  );
}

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

const headerPadding = padding(
  materialMenu.horizontalPadding,
  materialMenu.verticalPadding,
  materialMenu.horizontalPadding,
  materialMenu.verticalPadding,
);

export function MaterialMenuGroup({
  items,
  header,
  headerTestID = 'material-menu-header',
  children,
}: {
  items: readonly MaterialMenuItem[];
  header?: string | ReactElement | undefined;
  headerTestID?: string;
  children?: ReactNode;
}) {
  const theme = useDesignTheme();
  return (
    <DropdownMenuGroup
      containerColor={theme.color.elevated}
      modifiers={[fillMaxWidth(), testID('action-menu-group')]}
    >
      {header === undefined ? null : typeof header !== 'string' ? (
        <RNHostView matchContents={{ vertical: true }} modifiers={[fillMaxWidth(), headerPadding]}>
          {header}
        </RNHostView>
      ) : (
        <Text
          color={theme.color.muted}
          style={{ typography: 'titleSmall' }}
          modifiers={[fillMaxWidth(), testID(headerTestID), headerPadding]}
        >
          {header}
        </Text>
      )}
      {items.map((item, index) => {
        const position = { index, count: items.length };
        const modifiers = [
          fillMaxWidth(),
          ...(item.testID ? [testID(item.testID)] : []),
          semantics({ contentDescription: item.accessibilityLabel ?? item.label }),
        ];
        const label = <Text style={{ typography: 'labelLarge' }}>{item.label}</Text>;
        const icon = item.icon === undefined ? null : <Glyph>{item.icon}</Glyph>;
        if (item.submenu !== undefined)
          return (
            <SubmenuItem key={item.key} item={item} submenu={item.submenu} position={position} />
          );
        const mark = (
          <Glyph>
            <SystemSymbol
              name={{ ios: 'checkmark', android: 'check' }}
              color={theme.tone.special.ink}
              size={materialMenu.iconSize}
            />
          </Glyph>
        );
        if (item.checked !== undefined && Checkable !== undefined)
          return (
            <Checkable
              key={item.key}
              label={item.label}
              checked={item.checked}
              enabled={item.disabled !== true}
              {...position}
              containerColor={theme.color.elevated}
              checkedContainerColor={theme.tone.special.fill}
              checkedContentColor={theme.tone.special.ink}
              modifiers={modifiers}
              onMenuItemChecked={item.onPress}
            >
              {mark}
            </Checkable>
          );
        const selected = item.checked ?? item.selected;
        if (selected === undefined)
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
              {item.detail === undefined ? null : (
                <DropdownMenuItem.SupportingText>
                  <Text
                    color={theme.color.muted}
                    style={{ typography: 'bodySmall', letterSpacing: 0 }}
                    maxLines={2}
                    overflow="ellipsis"
                  >
                    {item.detail}
                  </Text>
                </DropdownMenuItem.SupportingText>
              )}
              {icon === null ? null : (
                <DropdownMenuItem.LeadingIcon>{icon}</DropdownMenuItem.LeadingIcon>
              )}
            </DropdownMenuItem>
          );
        return (
          <SelectableDropdownMenuItem
            key={item.key}
            selected={selected}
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
            {selected ? (
              <SelectableDropdownMenuItem.TrailingContent>
                {mark}
              </SelectableDropdownMenuItem.TrailingContent>
            ) : null}
          </SelectableDropdownMenuItem>
        );
      })}
      {children}
    </DropdownMenuGroup>
  );
}
