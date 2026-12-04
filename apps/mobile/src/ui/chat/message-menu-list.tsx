import { Fragment, type ReactElement } from 'react';
import { View } from 'react-native';

import { clampScaledIconSize } from '../design/scaled-icon-size';
import { useDesignTheme, type DesignTheme } from '../design/theme';
import { edge, rowFill, space } from '../design/tokens';
import { Pressable } from '../primitives/press';
import { Text } from '../primitives/text';
import { MessageMenuIcon } from './message-menu-icon';
import { actionId, type MessageMenuAction } from './message-sheet';

export type ReactionChoice = { emoji: string; label: string; checked: boolean };

export type MessageMenuListProps = {
  width: number;
  time: string;
  header: ReactElement | undefined;
  actions: readonly MessageMenuAction[];
  reactions: readonly ReactionChoice[];
  onAction(action: MessageMenuAction): void;
  onReact(emoji: string, checked: boolean): void;
};

export function inlineReactions(): boolean {
  return false;
}

export function reactionMenuWidth(_theme: DesignTheme, _available: number): number {
  return 0;
}

export function menuRowHeight(theme: DesignTheme) {
  return Math.max(theme.touch, theme.type.body.line * theme.fontScale + space.x3 * 2);
}

export function MessageMenuList({ time, header, actions, onAction }: MessageMenuListProps) {
  const theme = useDesignTheme();
  const rowFill = theme.layer.sheet;
  const top = { paddingHorizontal: space.x5, paddingTop: space.x4, paddingBottom: space.x2 };
  return (
    <>
      {header !== undefined ? (
        <View style={top}>{header}</View>
      ) : time === '' ? null : (
        <Text testID="message-menu-time" variant="meta" tone="muted" style={top}>
          {time}
        </Text>
      )}
      {actions.map((action, index) => (
        <Fragment key={actionId(action)}>
          {index === 0 ? null : (
            <View
              style={{
                height: edge.hairline,
                marginLeft: space.x5,
                backgroundColor: rowFill.divider,
              }}
            />
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={action.label}
            onPress={() => onAction(action)}
            style={({ pressed }) => ({
              minHeight: theme.touch,
              paddingVertical: space.x3,
              flexDirection: 'row',
              alignItems: 'center',
              gap: space.x4,
              paddingHorizontal: space.x5,
              backgroundColor: pressed ? rowFill.pressed : rowFill.fill,
            })}
          >
            <Text numberOfLines={theme.largeText ? undefined : 1} style={rowFill}>
              {action.label}
            </Text>
            <MessageMenuIcon
              action={action}
              color={theme.color.fg}
              size={clampScaledIconSize(theme.type.title.line, theme.fontScale, theme.touch)}
            />
          </Pressable>
        </Fragment>
      ))}
    </>
  );
}
