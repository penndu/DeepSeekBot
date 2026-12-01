import {
  connectorMember,
  connectorOriginLabel,
  connectorSenderMixed,
} from '@botharness/host-protocol/connector-request-origin';
import type { ConnectorRequestOrigin, ConnectorSender } from '@botharness/host-protocol/wire';
import type { ChannelStore } from '../../channels/store.js';
import type { OperationalDatabaseModulePort } from '../../database/owner.js';
import { humanContext, type HumanContext } from '../../humans/context.js';
import type { ExternalSource } from '../../messaging/inbound.js';
import type { OutboundMessaging } from '../../messaging/outbound.js';
import type { TurnSource } from '../../runtime/turn-sources.js';
import type { TeamService } from '../../team/service.js';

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
  shared?: true;
}

interface Conversation {
  key: string;
  place(): Place | undefined;
  reply?: ConnectorReplyTarget;
}

interface SourceRow {
  live: number;
  source_event_id: string | null;
  source_kind: string | null;
  channel_id: string | null;
  message_id: string | null;
  human_id: string | null;
  bot_slug: string | null;
}

const TURN_SOURCES = `
  WITH turn(live, position, source_event_id) AS (
    SELECT 1, key, value FROM json_each(?)
    UNION ALL SELECT 0, key, value FROM json_each(?)
    UNION ALL SELECT 0, shown.key, p.source_event_id FROM json_each(?) shown
      JOIN channel_placements p
        ON p.channel_id = json_extract(shown.value, '$[0]')
       AND p.message_id = json_extract(shown.value, '$[1]')
  ), quoted(source_event_id) AS (
    SELECT p.source_event_id FROM turn
      JOIN source_events e ON e.source_event_id = turn.source_event_id
      JOIN json_each(CASE WHEN json_valid(e.payload_json) THEN e.payload_json END, '$.quotes') q
      JOIN channel_placements p
        ON p.channel_id = e.channel_id AND p.message_id = json_extract(q.value, '$.messageId')
  )
  SELECT turn.live, e.source_event_id, e.source_kind, e.channel_id, e.message_id, e.human_id,
         e.bot_slug
    FROM (SELECT * FROM turn UNION ALL SELECT 0, 0, source_event_id FROM quoted) turn
    LEFT JOIN source_events e ON e.source_event_id = turn.source_event_id
   ORDER BY turn.live DESC, turn.position`;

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
        return {
          kind: 'external',
          ...(name === undefined ? {} : { name }),
          ...(event.conversation.kind === 'group' ? { shared: true as const } : {}),
        };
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
        .prepare(TURN_SOURCES)
        .all(
          JSON.stringify([...new Set([...turn.acceptedEventIds, ...turn.readAdmissions])]),
          JSON.stringify([...turn.shown.eventIds]),
          JSON.stringify([...turn.shown.messages]),
        ),
    ) as unknown as SourceRow[];
    const people = new Map<string, () => ConnectorSender>();
    const person = (key: unknown[], sender: () => ConnectorSender) =>
      people.set(JSON.stringify(key), sender);
    const conversations = new Set<string>();
    let first: Conversation | undefined;
    let bots = false;
    let resolved = true;
    let liveResolved = true;
    let single = true;
    for (const row of rows) {
      const id = row.source_event_id;
      let conversation: Conversation | undefined;
      if (id !== null && row.source_kind === 'bridge-message') {
        const source = external(botSlug, id);
        if (source === undefined) {
          resolved = false;
          if (row.live === 1) liveResolved = false;
        } else {
          conversation = externalConversation(source, id);
          const { actor, fingerprint } = source.event;
          if (actor.kind === 'bot') bots = true;
          else person(['external', fingerprint, actor.id], () => ({ kind: 'outside' }));
        }
      } else if (row.channel_id !== null) {
        conversation = localConversation(row, row.channel_id);
        const humanId = row.human_id;
        if (row.source_kind === 'human-message')
          person(['human', humanId], () =>
            humanId === null ? { kind: 'unknown' } : human(humanContext(humanId), connectorOwner),
          );
        else if (row.source_kind === 'bot-message' && row.bot_slug !== botSlug) bots = true;
      } else if (row.live === 1) liveResolved = false;
      if (conversation === undefined) continue;
      conversations.add(conversation.key);
      if (row.live === 0) continue;
      if (first !== undefined && first.key !== conversation.key) single = false;
      first ??= conversation;
    }
    for (const { human: answered, actor } of turn.shown.answers)
      if (actor === undefined)
        person(['human', answered.humanId], () => human(answered, connectorOwner));
      else person(['external', actor.fingerprint, actor.actorId], () => ({ kind: 'outside' }));

    const [only] = people.size === 1 ? people.values() : [];
    const sender: ConnectorSender =
      people.size > 1
        ? { kind: 'several' }
        : only === undefined
          ? { kind: bots ? 'bot' : 'unknown' }
          : bots
            ? { kind: 'mixed' }
            : only();
    const crowd = connectorSenderMixed(sender) ? { sender } : {};
    const place = first?.place();
    const steered = turn.steeredChannelIds.size > 0;
    if (!liveResolved || place === undefined) return { display: { kind: 'unknown', ...crowd } };
    const reply =
      single && !steered && !turn.revisited && place.kind !== 'dm' ? first?.reply : undefined;
    return {
      display:
        steered || conversations.size > 1
          ? { kind: 'ambiguous', ...crowd }
          : !resolved
            ? { kind: 'unknown', ...crowd }
            : { ...place, ...(turn.revisited ? crowd : { sender }) },
      ...(reply === undefined ? {} : { reply }),
    };
  };
}
