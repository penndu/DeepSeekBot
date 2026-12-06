import { hasChannelBots } from '../../channel-kind.js';
import type { ChannelSidebarEntry, ChannelSidebarScope } from '../../channel-sidebar.js';
import type { ChannelSummary, ConversationStateView } from '../../store.js';

export function showsDockEntry(
  entry: ChannelSidebarEntry,
  {
    channel,
    teamMode,
    scope,
    state,
  }: {
    channel: ChannelSummary | undefined;
    teamMode: boolean;
    scope: ChannelSidebarScope;
    state: ConversationStateView;
  },
): boolean {
  return (
    (hasChannelBots(channel) ||
      (entry.scope !== 'personabot' &&
        entry.id !== 'sessions' &&
        (entry.id !== 'members' || teamMode || channel?.type === 'group'))) &&
    (entry.scope === 'both' || entry.scope === scope) &&
    (entry.visible?.(state) ?? true)
  );
}
