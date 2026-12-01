import type { Href } from 'expo-router';
import type { SymbolViewProps } from 'expo-symbols';

import type { SwipeAction } from '../primitives/swipe-row';
import { SystemSymbol } from '../primitives/system-symbol';
import { t } from '../strings';
import { conversationActions, type ConversationActionKey } from './conversation-actions';
import type { Conversation } from './conversations';

const symbol = (name: SymbolViewProps['name']): SwipeAction['icon'] =>
  function Symbol({ color, size }) {
    return <SystemSymbol name={name} color={color} size={size} />;
  };
const icons = {
  pin: symbol({ ios: 'pin.fill', android: 'keep' }),
  unpin: symbol({ ios: 'pin.slash.fill', android: 'keep_off' }),
  read: symbol({ ios: 'checkmark', android: 'done_all' }),
  settings: symbol({ ios: 'gearshape.fill', android: 'settings' }),
};

export function conversationSettingsHref(row: Conversation, hostId: string): Href | undefined {
  if (row.kind === 'bot')
    return {
      pathname: '/bot/[slug]',
      params: {
        slug: row.bot.slug,
        hostId,
        ...(row.bot.dmChannelId === undefined ? {} : { channelId: row.bot.dmChannelId }),
      },
    };
  if (row.person === true) return undefined;
  return { pathname: '/group/[id]', params: { id: row.channel.id, hostId } };
}

export function conversationSwipeActions(
  row: Conversation,
  state: {
    pinned: boolean;
    hostMuted: boolean;
    onAction(key: ConversationActionKey): void;
    onSettings: (() => void) | undefined;
  },
): SwipeAction[] {
  const available = conversationActions(row, state);
  const action = (key: 'pin' | 'unpin' | 'read', tone: SwipeAction['tone']): SwipeAction[] =>
    available
      .filter((item) => item.key === key)
      .map(({ label }) => ({
        key,
        label,
        tone,
        icon: icons[key],
        run: () => state.onAction(key),
      }));
  return [
    ...action('pin', 'pin'),
    ...action('unpin', 'pin'),
    ...action('read', 'read'),
    ...(state.onSettings === undefined
      ? []
      : [
          {
            key: 'settings',
            label: t.settings,
            tone: 'neutral' as const,
            icon: icons.settings,
            run: state.onSettings,
          },
        ]),
  ];
}
