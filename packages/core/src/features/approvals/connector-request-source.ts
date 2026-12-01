import {
  connectorMember,
  connectorOriginLabel,
} from '@botharness/host-protocol/connector-request-origin';
import type { ConnectorRequestOrigin, ConnectorSender } from '@botharness/host-protocol/wire';
import type { ChannelStore } from '../../channels/store.js';
import type { OperationalDatabaseModulePort } from '../../database/owner.js';
import { humanContext, OWNER_HUMAN_CONTEXT, type HumanContext } from '../../humans/context.js';
import type { ExternalSource } from '../../messaging/inbound.js';
import type { OutboundMessaging } from '../../messaging/outbound.js';
import type { TurnSource } from '../../runtime/turn-sources.js';
import type { TeamService } from '../../team/service.js';
import { parseToolApprovalActor } from '../../workspaces/tool-approval-actor.js';

export type ConnectorReplyTarget =
  | { kind: 'external'; sourceEventId: string }
  | { kind: 'group'; sourceEventId: string; channelId: string; messageId: string };

export interface ConnectorSource {
  display: ConnectorRequestOrigin;
  reply?: ConnectorReplyTarget;
}

interface Place {
  kind: 'group' | 'dm' | 'external';
  name?: string;
}

interface Conversation {
  key: string;
  place(): Place | undefined;
  reply?: ConnectorReplyTarget;
}

interface SourceRow {
  source_event_id: string | null;
  source_kind: string | null;
  channel_id: string | null;
  message_id: string | null;
  human_id: string | null;
  bot_slug: string | null;
  actor: string | null;
}

export const CONNECTOR_TURN_SOURCES_SQL = `
  SELECT e.source_event_id, e.source_kind, e.channel_id, e.message_id, e.human_id, e.bot_slug,
         CASE WHEN json_valid(e.payload_json) THEN coalesce(
           json_extract(e.payload_json, '$.userQuestionResolution.actor'),
           json_extract(e.payload_json, '$.toolApprovalDecision.actor')) END AS actor
    FROM json_each(?) live LEFT JOIN source_events e ON e.source_event_id = live.value
   ORDER BY live.key`;

function unattributedAnswer(row: SourceRow): boolean {
  return (
    row.human_id === OWNER_HUMAN_CONTEXT.humanId &&
    row.message_id?.endsWith(':accepted-answer') === true
  );
}

export function createConnectorSources(ports: {
  channels: ChannelStore;
  database: OperationalDatabaseModulePort;
  externalMessaging: OutboundMessaging | undefined;
  team: Pick<TeamService, 'approvals'> | undefined;
}) {
  function human(value: HumanContext, connectorOwner: HumanContext): ConnectorSender {
    return value.humanId === connectorOwner.humanId
      ? { kind: 'owner' }
      : connectorMember(
          ports.channels.humanIdentity(value).displayName,
          ports.team?.approvals.username(value),
        );
  }

  function external(botSlug: string, sourceEventId: string): ExternalSource | undefined {
    try {
      return ports.externalMessaging?.inbound.readShared(botSlug, sourceEventId);
    } catch {
      return undefined;
    }
  }

  function externalConversation(source: ExternalSource, sourceEventId: string): Conversation {
    const { event } = source;
    return {
      key: JSON.stringify([
        event.channel,
        event.fingerprint,
        event.conversation.id,
        event.reply.threadId,
      ]),
      place() {
        const name = connectorOriginLabel(
          event.conversation.name ??
            (source.conversationName === event.conversation.id
              ? undefined
              : source.conversationName),
        );
        return { kind: 'external', ...(name === undefined ? {} : { name }) };
      },
      reply: { kind: 'external', sourceEventId },
    };
  }

  function localConversation(row: SourceRow, channelId: string): Conversation {
    return {
      key: JSON.stringify(['local', channelId]),
      place() {
        const channel = ports.channels.get(channelId);
        if (channel?.type !== 'group' && channel?.type !== 'dm') return undefined;
        const name = connectorOriginLabel(channel.name);
        return { kind: channel.type, ...(name === undefined ? {} : { name }) };
      },
      ...(row.source_event_id !== null && row.message_id !== null
        ? {
            reply: {
              kind: 'group' as const,
              channelId,
              sourceEventId: row.source_event_id,
              messageId: row.message_id,
            },
          }
        : {}),
    };
  }

  return function connectorSource(
    botSlug: string,
    turn: TurnSource,
    connectorOwner: HumanContext,
  ): ConnectorSource {
    const rows = ports.database.read((db) =>
      db
        .prepare(CONNECTOR_TURN_SOURCES_SQL)
        .all(JSON.stringify([...new Set([...turn.acceptedEventIds, ...turn.readAdmissions])])),
    ) as unknown as SourceRow[];
    const authors = new Map<string, () => ConnectorSender>();
    const author = (key: unknown[], sender: () => ConnectorSender) =>
      authors.set(JSON.stringify(key), sender);
    const outside = (fingerprint: string, id: string) =>
      author(['external', fingerprint, id], () => ({ kind: 'outside' }));
    const conversations = new Set<string>();
    let first: Conversation | undefined;
    let resolved = true;
    let unsure = false;
    for (const row of rows) {
      const id = row.source_event_id;
      let conversation: Conversation | undefined;
      if (id !== null && row.source_kind === 'bridge-message') {
        const source = external(botSlug, id);
        if (source !== undefined) {
          conversation = externalConversation(source, id);
          const { actor, fingerprint } = source.event;
          if (actor.kind === 'bot')
            author(['external', fingerprint, actor.id], () => ({ kind: 'bot' }));
          else outside(fingerprint, actor.id);
        }
      } else if (row.channel_id !== null) {
        conversation = localConversation(row, row.channel_id);
        const humanId = row.human_id;
        if (row.source_kind === 'human-message') {
          if (row.actor !== null) {
            const actor = parseToolApprovalActor(JSON.parse(row.actor));
            outside(actor?.fingerprint ?? '', actor?.actorId ?? row.actor);
          } else if (humanId === null || unattributedAnswer(row)) unsure = true;
          else author(['human', humanId], () => human(humanContext(humanId), connectorOwner));
        } else if (row.source_kind === 'bot-message' && row.bot_slug !== botSlug)
          author(['bot', row.bot_slug], () => ({ kind: 'bot' }));
      }
      if (conversation === undefined) resolved = false;
      else {
        conversations.add(conversation.key);
        first ??= conversation;
      }
    }
    const [only] = authors.size === 1 ? authors.values() : [];
    const sender: ConnectorSender =
      authors.size > 1
        ? { kind: 'several' }
        : unsure
          ? { kind: 'unknown' }
          : (only?.() ?? { kind: 'unknown' });
    const several = sender.kind === 'several' ? { sender } : {};
    const place = first?.place();
    if (!resolved || place === undefined) return { display: { kind: 'unknown', ...several } };
    if (turn.steeredChannelIds.size > 0 || conversations.size > 1)
      return { display: { kind: 'ambiguous', ...several } };
    const reply = turn.revisited || place.kind === 'dm' ? undefined : first?.reply;
    return {
      display: { ...place, ...(turn.revisited ? several : { sender }) },
      ...(reply === undefined ? {} : { reply }),
    };
  };
}
