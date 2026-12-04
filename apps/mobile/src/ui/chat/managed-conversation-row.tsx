import { applyRosterBatch } from '@botharness/host-client/roster-readers';
import { prepareConversation } from '../../host/host-session';
import { Platform } from 'react-native';
import { showActionMenu } from '../primitives/app-dialog';
import { useStrings } from '../strings';
import { useNavigationContainerRef, useRouter } from 'expo-router';
import type { HostClient, RosterArrangement } from '@botharness/host-client/client';
import type { DeletionTarget } from '../../host/deletion';
import type { Inbox } from '@botharness/host-client/inbox';
import type { HostLook } from '@botharness/host-client/ui/design/host-look';
import { ItemMenu } from '../primitives/item-menu';
import { SwipeRow } from '../primitives/swipe-row';
import { conversationPeek } from '../shell/conversation-peek';
import { conversationHref, openConversation } from '../shell/open-conversation';
import {
  conversationActions,
  conversationChannelId,
  runConversationAction,
} from './conversation-actions';
import { conversationMenu } from './conversation-menu';
import { profileTabMemory } from './native-profile-tab-memory';
import { conversationMenuEntries } from './conversation-menu-entries';
import { ConversationRow } from './conversation-row';
import { conversationDraftKey } from './draft-preview';
import { conversationSettingsHref, conversationSwipeActions } from './conversation-swipe';
import { titleOf, type Conversation } from './conversations';

export function ManagedConversationRow({
  row,
  pinned,
  client,
  inbox,
  hostId,
  look,
  sourceLabel,
  arrangement,
  canDisband,
  onDelete,
  onError,
}: {
  row: Conversation;
  pinned: boolean;
  client: HostClient | undefined;
  inbox: Inbox | undefined;
  hostId: string | undefined;
  look: HostLook;
  sourceLabel?: string;
  arrangement: RosterArrangement | undefined;
  canDisband: boolean;
  onDelete(target: DeletionTarget): void;
  onError(): void;
}) {
  useStrings();
  const router = useRouter();
  const navigation = useNavigationContainerRef();
  const openChannel = () => {
    if (!openConversation(navigation, row, hostId)) {
      onError();
      return;
    }
    const channelId = conversationChannelId(row);
    if (Platform.OS === 'android' && client && hostId && channelId)
      prepareConversation(client, hostId, {
        channelId,
        ...(row.kind === 'bot' ? { bot: row.bot } : {}),
      });
  };
  const channelId = conversationChannelId(row);
  const state = { pinned, hostMuted: arrangement?.muted?.includes(channelId ?? '') === true };
  const onAction = (key: Parameters<typeof runConversationAction>[3]) => {
    if (key === 'section') {
      if (hostId && channelId)
        router.push({ pathname: '/conversation-section', params: { hostId, channelId } });
      return;
    }
    if (client) void runConversationAction(client, inbox, row, key).catch(onError);
  };
  const actions = client
    ? conversationMenu(row, {
        ...state,
        canDisband,
        sections: arrangement?.sections ?? [],
        onAction,
        onDelete,
        onMove: (sectionId) => {
          if (!channelId) return;
          void applyRosterBatch(client, { action: 'move', channelIds: [channelId], sectionId })
            .then(() => client.refresh())
            .catch(onError);
        },
      })
    : [];
  const settings = hostId === undefined ? undefined : conversationSettingsHref(row, hostId);
  const swipeActions = client
    ? conversationSwipeActions(row, {
        ...state,
        onAction,
        onSettings:
          settings === undefined
            ? undefined
            : () => {
                profileTabMemory.remember(row.kind === 'bot' ? 'bot' : 'group', 'settings');
                router.push(settings);
              },
      })
    : [];
  const common = {
    row,
    draftKey: hostId === undefined ? undefined : conversationDraftKey(row, hostId),
    now: new Date(),
    look,
    sourceLabel,
    actions: conversationActions(row, state),
    onAction,
  };
  const openMenu = () =>
    showActionMenu(
      titleOf(row),
      conversationMenuEntries(
        actions,
        Platform.OS === 'android',
        arrangement?.sections?.find((section) => section.channelIds.includes(channelId ?? ''))
          ?.id ?? null,
      ),
    );
  return (
    <SwipeRow
      actions={swipeActions}
      contextMenu={false}
      fullSwipe={false}
      testID={`conversation-swipe-${row.key}`}
    >
      {conversationPeek || Platform.OS === 'android' ? (
        <ConversationRow
          {...common}
          previewHref={conversationPeek && hostId ? conversationHref(row, hostId) : undefined}
          menuActions={actions}
          onLongPress={conversationPeek ? undefined : openMenu}
          onMenu={openMenu}
          onPress={openChannel}
        />
      ) : (
        <ItemMenu title={titleOf(row)} actions={actions}>
          {(open) => (
            <ConversationRow {...common} onLongPress={open} onMenu={open} onPress={openChannel} />
          )}
        </ItemMenu>
      )}
    </SwipeRow>
  );
}
