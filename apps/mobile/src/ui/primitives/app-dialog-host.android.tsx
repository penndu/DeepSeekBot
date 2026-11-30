import {
  AlertDialog,
  Box,
  Column,
  Host,
  ListItem,
  RNHostView,
  ModalBottomSheet,
  Text,
  TextButton,
  type ButtonColors,
} from '@expo/ui/jetpack-compose';
import {
  fillMaxSize,
  fillMaxWidth,
  padding,
  testID,
  width,
} from '@expo/ui/jetpack-compose/modifiers';
import { useSyncExternalStore } from 'react';
import { Platform, StyleSheet } from 'react-native';

import { hostTheme } from '../design/material-tokens';
import { useDesignTheme } from '../design/theme';
import { useStrings } from '../strings';
import { appDialogs, type DialogAction } from './dialog-state';
import { materialMenu, space } from '../design/tokens';
import { MaterialMenu, MaterialMenuGroup, type MaterialMenuItem } from './material-menu.android';
import { MenuIcon } from './menu-icon';

export function menuGroups<T extends { action: DialogAction }>(choices: readonly T[]): T[][] {
  const keyOf = ({ action }: T) =>
    action.style === 'destructive' ? Infinity : (action.group ?? 0);
  const keys = [...new Set(choices.map(keyOf))].sort((a, b) => a - b);
  return keys.map((key) => choices.filter((choice) => keyOf(choice) === key));
}

export function menuItems<T extends { action: DialogAction }>(
  choices: readonly T[],
  item: (choice: T) => MaterialMenuItem,
  parentIcon: (icon: NonNullable<DialogAction['submenu']>['icon']) => MaterialMenuItem['icon'],
): MaterialMenuItem[] {
  const seen = new Set<string>();
  return choices.flatMap((choice) => {
    const { submenu } = choice.action;
    if (submenu === undefined) return [item(choice)];
    if (seen.has(submenu.key)) return [];
    seen.add(submenu.key);
    return [
      {
        key: submenu.key,
        label: submenu.text,
        icon: parentIcon(submenu.icon),
        testID: `menu-${submenu.key}`,
        onPress() {},
        submenu: choices
          .filter(({ action }) => action.submenu?.key === submenu.key)
          .map((child) => item(child)),
      },
    ];
  });
}

export function AppDialogHost() {
  const t = useStrings();
  const shown = useSyncExternalStore(
    appDialogs.subscribe,
    appDialogs.getSnapshot,
    appDialogs.getSnapshot,
  );
  const theme = useDesignTheme();
  if (Platform.OS !== 'android' || shown === undefined) return null;
  const choices = shown.actions.flatMap((action, index) =>
    action.style === 'cancel' ? [] : [{ action, index }],
  );
  const cancel = shown.actions.find((action) => action.style === 'cancel');
  const menu = shown.presentation === 'menu';
  const idle = shown.busy === undefined;
  const dismiss = () => appDialogs.dismiss();
  const colors = (action: DialogAction): ButtonColors => ({
    contentColor: action.style === 'destructive' ? theme.color.danger : theme.color.accent,
  });
  const choiceButton = ({ action, index }: { action: DialogAction; index: number }) => (
    <TextButton
      key={index}
      enabled={idle}
      colors={colors(action)}
      onClick={() => {
        void appDialogs.choose(index, shown.id);
      }}
    >
      <Text style={{ typography: 'labelLarge' }}>
        {shown.busy === index ? `${action.text}…` : action.text}
      </Text>
    </TextButton>
  );
  const groups = menuGroups(choices).map((group) => {
    const destructive = group[0]?.action.style === 'destructive';
    return (
      <MaterialMenuGroup
        key={String(group[0]?.index)}
        items={menuItems(
          group,
          ({ action, index }) => ({
            key: String(index),
            ...(action.selected === undefined ? {} : { selected: action.selected }),
            label: shown.busy === index ? `${action.text}…` : action.text,
            disabled: !idle,
            destructive,
            icon: (
              <MenuIcon
                icon={action.icon ?? 'settings'}
                color={destructive ? theme.color.danger : theme.color.muted}
                size={materialMenu.iconSize}
              />
            ),
            onPress: () => {
              void appDialogs.choose(index, shown.id);
            },
          }),
          (icon) => (
            <MenuIcon icon={icon} color={theme.color.muted} size={materialMenu.iconSize} />
          ),
        )}
      />
    );
  });
  const failure =
    shown.error === undefined ? null : (
      <ListItem>
        <ListItem.HeadlineContent>
          <Text color={theme.color.danger}>{`${t.dialogFailed} ${shown.error}`}</Text>
        </ListItem.HeadlineContent>
      </ListItem>
    );
  if (menu && shown.anchor !== undefined)
    return (
      <Host
        key={shown.id}
        {...hostTheme(theme)}
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: shown.anchor.x,
          top: shown.anchor.y,
          width: 1,
          height: 1,
        }}
      >
        <MaterialMenu
          expanded
          onDismissRequest={dismiss}
          properties={{ dismissOnBackPress: idle, dismissOnClickOutside: idle }}
          trigger={
            <>
              <Box modifiers={[fillMaxSize()]} />
            </>
          }
        >
          <Column
            verticalArrangement={{ spacedBy: materialMenu.groupGap }}
            modifiers={[width(materialMenu.width), testID('action-menu-anchored')]}
          >
            {groups}
            {failure}
          </Column>
        </MaterialMenu>
      </Host>
    );
  if (menu)
    return (
      <Host
        key={shown.id}
        {...hostTheme(theme)}
        pointerEvents="box-none"
        style={StyleSheet.absoluteFill}
      >
        <ModalBottomSheet
          onDismissRequest={dismiss}
          skipPartiallyExpanded
          properties={{ shouldDismissOnBackPress: idle, shouldDismissOnClickOutside: idle }}
        >
          {shown.avatar === undefined ? null : (
            <Column
              horizontalAlignment="center"
              verticalArrangement={{ spacedBy: space.x3 }}
              modifiers={[
                fillMaxWidth(),
                padding(space.x5, 0, space.x5, space.x5),
                testID('action-menu-header'),
              ]}
            >
              <RNHostView matchContents>{shown.avatar}</RNHostView>
              <Text style={{ typography: 'titleMedium', textAlign: 'center' }}>{shown.title}</Text>
            </Column>
          )}
          <Column
            verticalArrangement={{ spacedBy: materialMenu.groupGap }}
            modifiers={[padding(space.x5, 0, space.x5, space.x5)]}
          >
            {shown.avatar === undefined ? (
              <ListItem>
                <ListItem.HeadlineContent>
                  <Text color={theme.color.muted}>{shown.title}</Text>
                </ListItem.HeadlineContent>
              </ListItem>
            ) : null}
            {groups}
            {failure}
          </Column>
        </ModalBottomSheet>
      </Host>
    );
  const confirms = [
    ...choices.filter(({ action }) => action.style !== 'destructive'),
    ...choices.filter(({ action }) => action.style === 'destructive'),
  ];
  return (
    <Host
      key={shown.id}
      {...hostTheme(theme)}
      pointerEvents="box-none"
      style={StyleSheet.absoluteFill}
    >
      <AlertDialog
        onDismissRequest={dismiss}
        properties={{ dismissOnBackPress: idle, dismissOnClickOutside: idle }}
      >
        <AlertDialog.Title>
          <Text style={{ typography: 'headlineSmall' }}>{shown.title}</Text>
        </AlertDialog.Title>
        {shown.message === undefined && shown.error === undefined ? null : (
          <AlertDialog.Text>
            <Column>
              {shown.message === undefined ? null : (
                <Text
                  color={theme.color.muted}
                  style={{ typography: 'bodyMedium', letterSpacing: 0 }}
                >
                  {shown.message}
                </Text>
              )}
              {shown.error === undefined ? null : (
                <Text
                  color={theme.color.danger}
                  style={{ typography: 'bodyMedium', letterSpacing: 0 }}
                >{`${t.dialogFailed} ${shown.error}`}</Text>
              )}
            </Column>
          </AlertDialog.Text>
        )}
        {confirms.length === 0 ? null : (
          <AlertDialog.ConfirmButton>{confirms.map(choiceButton)}</AlertDialog.ConfirmButton>
        )}
        {cancel === undefined ? null : (
          <AlertDialog.DismissButton>
            <TextButton enabled={idle} onClick={dismiss}>
              <Text style={{ typography: 'labelLarge' }}>{cancel.text}</Text>
            </TextButton>
          </AlertDialog.DismissButton>
        )}
      </AlertDialog>
    </Host>
  );
}
