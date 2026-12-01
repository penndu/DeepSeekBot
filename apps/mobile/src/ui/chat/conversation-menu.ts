import type { RosterSection } from '@botharness/host-client/client';
import type { DeletionTarget } from '../../host/deletion';
import type { ItemMenuAction } from '../primitives/item-menu';
import { t } from '../strings';
import {
  conversationActionGlyph,
  conversationActions,
  conversationActionSymbol,
  conversationChannelId,
  type ConversationActionKey,
} from './conversation-actions';
import type { Conversation } from './conversations';

export function conversationMenu(
  conversation: Conversation,
  options: {
    pinned: boolean;
    hostMuted: boolean;
    canDisband: boolean;
    sections: readonly RosterSection[];
    onAction(key: ConversationActionKey): void;
    onMove(sectionId: string | null): void;
    onDelete(target: DeletionTarget): void;
  },
): ItemMenuAction[] {
  const actions: ItemMenuAction[] = conversationActions(conversation, options).map((action) => ({
    ...action,
    icon: conversationActionSymbol(action.key),
    glyph: conversationActionGlyph(action.key),
    run: () => options.onAction(action.key),
  }));
  if (conversationChannelId(conversation)) {
    actions.push(
      ...options.sections.map((section) => ({
        key: `move:${section.id}`,
        glyph: 'folder' as const,
        icon: 'folder' as const,
        label: `${t.deletion.move}: ${section.name}`,
        section: { id: section.id, name: section.name },
        run: () => options.onMove(section.id),
      })),
    );
    if (options.sections.length > 0)
      actions.push({
        key: 'move:none',
        glyph: 'folder',
        icon: 'folder',
        label: t.deletion.unsectioned,
        section: { id: null, name: t.deletion.unsectioned },
        run: () => options.onMove(null),
      });
  }
  if (conversation.kind === 'channel' && conversation.person === true) return actions;
  if (conversation.kind === 'channel') {
    if (!options.canDisband) return actions;
    actions.push({
      key: 'delete',
      glyph: 'delete',
      icon: 'trash',
      label: t.deletion.disband,
      destructive: true,
      run: () =>
        options.onDelete({
          kind: 'group',
          id: conversation.channel.id,
          name: conversation.channel.name,
        }),
    });
  } else if (!conversation.bot.tob)
    actions.push({
      key: 'delete',
      glyph: 'delete',
      label: t.deletion.deleteBot,
      destructive: true,
      run: () =>
        options.onDelete({
          kind: 'bot',
          id: conversation.bot.slug,
          name: conversation.bot.displayName,
        }),
    });
  return actions;
}
