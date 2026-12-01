import { Column, Host } from '@expo/ui/jetpack-compose';
import { fillMaxWidth } from '@expo/ui/jetpack-compose/modifiers';

import { hostTheme } from '../design/material-tokens';
import { useDesignTheme, type DesignTheme } from '../design/theme';
import { materialMenu } from '../design/tokens';
import { MaterialMenuGroup } from '../primitives/material-menu.android';
import { MessageMenuIcon } from './message-menu-icon';
import type { MessageMenuListProps } from './message-menu-list';
import {
  MessageReactionGroup,
  reactionColumns,
  reactionGroupAvailable,
  reactionGroupWidth,
} from './message-reaction-group.android';
import { actionId } from './message-sheet';

export type { MessageMenuListProps, ReactionChoice } from './message-menu-list';

export const inlineReactions = reactionGroupAvailable;

export function reactionMenuWidth(theme: DesignTheme, available: number): number {
  return Math.min(reactionGroupWidth(theme, reactionColumns(theme, available)), available);
}

export function menuRowHeight(theme: DesignTheme) {
  return Math.max(theme.touch, theme.type.label.line * theme.fontScale);
}

export function MessageMenuList({
  width,
  time,
  header,
  actions,
  reactions,
  onAction,
  onReact,
}: MessageMenuListProps) {
  const theme = useDesignTheme();
  const top = header ?? (time === '' ? undefined : time);
  return (
    <Host matchContents={{ vertical: true }} {...hostTheme(theme)}>
      <Column
        modifiers={[fillMaxWidth()]}
        verticalArrangement={{ spacedBy: materialMenu.groupGap }}
      >
        {top === undefined && actions.length === 0 ? null : (
          <MaterialMenuGroup
            header={top}
            headerTestID="message-menu-time"
            items={actions.map((action) => ({
              key: actionId(action),
              label: action.label,
              testID: `message-menu-${action.key}`,
              icon: (
                <MessageMenuIcon
                  action={action}
                  color={theme.color.fg}
                  size={materialMenu.iconSize}
                />
              ),
              onPress: () => onAction(action),
            }))}
          />
        )}
        {reactions.length === 0 ? null : (
          <MessageReactionGroup reactions={reactions} width={width} onReact={onReact} />
        )}
      </Column>
    </Host>
  );
}
