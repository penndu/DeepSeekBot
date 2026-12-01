import type { PrimitiveBaseProps } from '@expo/ui/jetpack-compose';
import { fillMaxWidth, padding } from '@expo/ui/jetpack-compose/modifiers';
import { useReducedMotion } from 'react-native-reanimated';

import { useDesignTheme, type DesignTheme } from '../design/theme';
import { materialMenu, space } from '../design/tokens';
import { expressiveView } from '../primitives/expressive-view';
import { MaterialMenuGroup } from '../primitives/material-menu.android';
import type { ReactionChoice } from './message-menu-list';

const COLUMNS = { wide: 7, narrow: 5 };

export function reactionGroupWidth(theme: DesignTheme, columns: number): number {
  return columns * theme.touch + (columns - 1) * materialMenu.groupGap + space.x2 * 2;
}

export function reactionColumns(theme: DesignTheme, available: number): number {
  return reactionGroupWidth(theme, COLUMNS.wide) <= available ? COLUMNS.wide : COLUMNS.narrow;
}

type GroupProps = PrimitiveBaseProps & {
  items: readonly ReactionChoice[];
  columns: number;
  containerColor: string;
  checkedContainerColor: string;
  reduceMotion: boolean;
  onReaction(event: { nativeEvent: { emoji: string; checked: boolean } }): void;
};

const ReactionGroup = expressiveView<GroupProps>('ExpressiveReactionGroupView');

export function reactionGroupAvailable(): boolean {
  return ReactionGroup !== undefined;
}

export function MessageReactionGroup({
  reactions,
  width,
  onReact,
}: {
  reactions: readonly ReactionChoice[];
  width: number;
  onReact(emoji: string, checked: boolean): void;
}) {
  const theme = useDesignTheme();
  const reduced = useReducedMotion();
  if (ReactionGroup === undefined) return null;
  return (
    <MaterialMenuGroup items={[]}>
      <ReactionGroup
        items={reactions}
        columns={reactionColumns(theme, width)}
        containerColor={theme.tone.field.fill}
        checkedContainerColor={theme.tone.special.fill}
        reduceMotion={reduced}
        modifiers={[
          fillMaxWidth(),
          padding(space.x2, materialMenu.groupPadding, space.x2, materialMenu.groupPadding),
        ]}
        onReaction={({ nativeEvent }) => onReact(nativeEvent.emoji, nativeEvent.checked)}
      />
    </MaterialMenuGroup>
  );
}
