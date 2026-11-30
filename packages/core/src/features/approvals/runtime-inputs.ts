import type { DatabaseSync } from 'node:sqlite';
import {
  connectorMember,
  connectorOriginLabel,
} from '@botharness/host-protocol/connector-request-origin';
import type { ConnectorRequester, ConnectorRequestOrigin } from '@botharness/host-protocol/wire';
import type { PersonaBotRecord } from '../../bots/persona-bot.js';
import type { PersonaBotRegistry } from '../../bots/registry.js';
import type { ChannelRecord } from '../../channels/channel.js';
import type { ChannelStore } from '../../channels/store.js';
import {
  NativeQuestionSessionMissing,
  type NativeDelivery,
  type NativeDeliveryResult,
} from '../../channels/user-questions.js';
import { PrivateInputRefusal, type PrivateInputOrigin } from '../../credentials/im-origin.js';
import type { OperationalDatabaseModulePort } from '../../database/owner.js';
import { humanContext, OWNER_HUMAN_CONTEXT, type HumanContext } from '../../humans/context.js';
import { MemoryAcceptError } from '../../memory/accepted.js';
import type { OutboundMessaging } from '../../messaging/outbound.js';
import { requireSourceEffects, SourceUnavailableError } from '../../database/source-fence.js';
import { channelSql } from '../../runtime/attention.js';
import type { BotRuntime, BotRuntimeOptions } from '../../runtime/bot-runtime.js';
import type { InboxUnit } from '../../runtime/inbox-render.js';
import type { SessionOwnership } from '../../sessions/ownership.js';
import type { TeamService } from '../../team/service.js';
import type {
  ToolApprovalOrigin,
  ToolApprovalOriginQuery,
} from '../../workspaces/tool-approval.js';
import type { ActiveDirectTool } from '../sessions/direct-tools.js';

type ConnectorSource = {
  display: ConnectorRequestOrigin;
  reply?:
    | { kind: 'external'; sourceEventId: string }
    | { kind: 'group'; sourceEventId: string; channelId: string; messageId: string };
};

interface RuntimeInputPorts {
  activeDirectTools: ReadonlyMap<string, ActiveDirectTool>;
  bindPrivateInputOrigin: NonNullable<BotRuntime['bindPrivateInputOrigin']>;
  channels: ChannelStore;
  closed: () => boolean;
  database: OperationalDatabaseModulePort;
  enqueue(turnKey: string, task: () => Promise<void>): Promise<void>;
  externalMessaging: OutboundMessaging | undefined;
  markSideEffectStarted: (sourceEventId: string, database?: DatabaseSync) => void;
  nativeQuestionAvailable: NonNullable<BotRuntime['nativeQuestionAvailable']>;
  ownership: SessionOwnership;
  recoverNativeQuestionInput: NonNullable<BotRuntime['recoverNativeQuestionInput']>;
  registry: PersonaBotRegistry;
  runOrchestratorTurn: (
    bot: PersonaBotRecord,
    orchestrator: { sessionId: string; resume: boolean },
    sourceEventId: string,
    channelId: string,
    body: string,
    inboxUnits: InboxUnit[],
    coordinateBranchSwitch: boolean,
    markAttemptSideEffect: (database?: DatabaseSync) => void,
    reportEventIds: readonly string[],
    wakeEventIds: readonly string[],
    acceptNativeInput: () => boolean,
    nativeSourceIds: readonly string[],
    memoryObservation: 'source-event' | 'recovered-question',
  ) => Promise<void>;
  sessionArchived: (sessionId: string) => boolean | undefined;
  team: Pick<TeamService, 'usernameOf'> | undefined;
  turnSources: ReadonlyMap<
    string,
    {
      sessionId: string;
      acceptedEventIds: ReadonlySet<string>;
      readAdmissions: ReadonlySet<string>;
      inboundChannelId: string | undefined;
      steeredChannelIds: ReadonlySet<string>;
      memoryObservation: 'source-event' | 'recovered-question';
    }
  >;
  warn: BotRuntimeOptions['warn'];
}

export function createRuntimeInputs(ports: RuntimeInputPorts) {
  function askOrigin({
    sessionId,
    callId,
    connectorOwner,
  }: Pick<ToolApprovalOriginQuery, 'connectorOwner'> & {
    sessionId: string;
    callId?: string;
  }): ToolApprovalOrigin | undefined {
    const owner = ports.ownership.resolve(sessionId);
    if (ports.closed() || owner?.rootRole !== 'orchestrator') return undefined;
    const direct = ports.activeDirectTools.get(callId ?? sessionId);
    if (direct !== undefined) {
      if (direct.botSlug !== owner.botSlug || direct.agentSessionId !== sessionId) return undefined;
      const channel =
        direct.approvalHuman === undefined
          ? undefined
          : ports.channels.getOrCreateDm(
              direct.approvalHuman,
              owner.botSlug,
              ports.registry.get(owner.botSlug)?.displayName,
            );
      const name = connectorOriginLabel(channel?.name);
      return channel?.type === 'dm' && channel.botSlug === owner.botSlug
        ? {
            kind: 'direct',
            channelId: channel.id,
            ...(connectorOwner === undefined || direct.approvalHuman === undefined
              ? {}
              : {
                  connectorRequestOrigin: {
                    kind: 'dm',
                    ...(name === undefined ? {} : { name }),
                    requester: humanRequester(direct.approvalHuman, connectorOwner),
                  },
                }),
          }
        : undefined;
    }
    const turn = ports.turnSources.get(owner.botSlug);
    if (turn?.sessionId !== sessionId) return undefined;
    if (connectorOwner === undefined && turn.steeredChannelIds.size > 0) return undefined;
    let channel: ChannelRecord | undefined;
    if (turn.inboundChannelId !== undefined) {
      channel = ports.channels.get(turn.inboundChannelId);
    } else {
      if (!bridged(owner.botSlug, turn.acceptedEventIds)) return undefined;
      channel = ports.channels.getOrCreateDm(
        connectorOwner ?? OWNER_HUMAN_CONTEXT,
        owner.botSlug,
        ports.registry.get(owner.botSlug)?.displayName,
      );
    }
    if (
      channel === undefined ||
      (channel.type === 'group'
        ? !channel.members.includes(owner.botSlug)
        : channel.botSlug !== owner.botSlug)
    )
      return undefined;
    const origin: ToolApprovalOrigin = { kind: 'turn', channelId: channel.id };
    if (connectorOwner === undefined) return origin;
    if (turn.steeredChannelIds.size > 0)
      return { ...origin, connectorRequestOrigin: { kind: 'ambiguous' } };
    const currentSource = () =>
      connectorStatusSource(
        owner.botSlug,
        new Set([...turn.acceptedEventIds, ...turn.readAdmissions]),
        connectorOwner,
      );
    const source = currentSource();
    origin.connectorRequestOrigin = source.display;
    const target = source.reply;
    if (target === undefined) return origin;
    const reply = connectorStatusReply(owner.botSlug, channel, target);
    if (reply === undefined) return origin;
    const current = () =>
      !ports.closed() &&
      ports.turnSources.get(owner.botSlug) === turn &&
      turn.steeredChannelIds.size === 0 &&
      currentSource().reply?.sourceEventId === target.sourceEventId;
    let queued = Promise.resolve();
    return {
      ...origin,
      replyToOrigin(id, body) {
        if (!current()) return undefined;
        const delivery = queued.then(() => {
          if (!current()) throw new Error('Connector request origin is no longer live');
          return reply(id, body);
        });
        queued = delivery.catch(() => {});
        return delivery;
      },
    };
  }

  function humanRequester(human: HumanContext, connectorOwner: HumanContext): ConnectorRequester {
    return human.humanId === connectorOwner.humanId
      ? { kind: 'owner' }
      : connectorMember(
          ports.channels.humanIdentity(human).displayName,
          ports.team?.usernameOf(human.humanId),
        );
  }

  function connectorStatusSource(
    botSlug: string,
    acceptedEventIds: ReadonlySet<string>,
    connectorOwner: HumanContext,
  ): ConnectorSource {
    const sources = ports.database.read((db) =>
      db
        .prepare(
          `SELECT e.source_event_id, e.source_kind, e.message_id, e.channel_id, e.human_id, e.bot_slug
           FROM json_each(?) accepted LEFT JOIN source_events e ON e.source_event_id = accepted.value
           ORDER BY accepted.key`,
        )
        .all(JSON.stringify([...acceptedEventIds])),
    );
    let conversation: string | undefined;
    let place: { kind: 'group' | 'dm' | 'external'; name?: string } | undefined;
    let reply: ConnectorSource['reply'];
    const authors = new Set<string>();
    let requester: ConnectorRequester = { kind: 'unknown' };
    for (const source of sources) {
      const sourceId = source['source_event_id'];
      if (typeof sourceId !== 'string') return { display: { kind: 'unknown' } };
      let key: string;
      if (source['source_kind'] === 'bridge-message') {
        try {
          const bridged = ports.externalMessaging?.inbound.readShared(botSlug, sourceId);
          if (bridged === undefined) return { display: { kind: 'unknown' } };
          const { event } = bridged;
          key = JSON.stringify([
            event.channel,
            event.fingerprint,
            event.conversation.id,
            event.reply.threadId,
          ]);
          authors.add(JSON.stringify(['external', event.actor.id]));
          requester = { kind: 'outside' };
          if (conversation === undefined) {
            const name = connectorOriginLabel(
              event.conversation.name ??
                (bridged.conversationName === event.conversation.id
                  ? undefined
                  : bridged.conversationName),
            );
            place = { kind: 'external', ...(name === undefined ? {} : { name }) };
            reply = { kind: 'external', sourceEventId: sourceId };
          }
        } catch {
          return { display: { kind: 'unknown' } };
        }
      } else {
        const channelId = source['channel_id'];
        if (typeof channelId !== 'string') return { display: { kind: 'unknown' } };
        key = JSON.stringify(['local', channelId]);
        if (conversation === undefined) {
          const channel = ports.channels.get(channelId);
          if (channel?.type !== 'group' && channel?.type !== 'dm')
            return { display: { kind: 'unknown' } };
          const name = connectorOriginLabel(channel.name);
          place = { kind: channel.type, ...(name === undefined ? {} : { name }) };
          const messageId = source['message_id'];
          if (channel.type === 'group' && typeof messageId === 'string')
            reply = { kind: 'group', channelId, sourceEventId: sourceId, messageId };
        }
        const humanId = source['human_id'];
        authors.add(JSON.stringify([source['source_kind'], humanId ?? source['bot_slug']]));
        requester =
          source['source_kind'] === 'human-message' && typeof humanId === 'string'
            ? humanRequester(humanContext(humanId), connectorOwner)
            : { kind: 'unknown' };
      }
      if (conversation !== undefined && conversation !== key)
        return { display: { kind: 'ambiguous' } };
      conversation = key;
    }
    if (place === undefined) return { display: { kind: 'unknown' } };
    if (authors.size > 1) requester = { kind: 'several' };
    return { display: { ...place, requester }, ...(reply === undefined ? {} : { reply }) };
  }

  function connectorStatusReply(
    botSlug: string,
    channel: ChannelRecord,
    target: NonNullable<ConnectorSource['reply']>,
  ): ToolApprovalOrigin['replyToOrigin'] {
    const messaging = ports.externalMessaging;
    const { sourceEventId } = target;
    if (target.kind === 'external')
      return messaging === undefined
        ? undefined
        : (id, body) => messaging.replyNotice(botSlug, sourceEventId, id, body);
    if (channel.type !== 'group' || target.channelId !== channel.id) return undefined;
    const replyTo = target.messageId;
    return async (id, body) => {
      const placed = await ports.channels.appendMessageOnce(
        OWNER_HUMAN_CONTEXT,
        channel.id,
        { id, at: new Date().toISOString(), author: { kind: 'bot', slug: botSlug }, body, replyTo },
        undefined,
        undefined,
        (db) => {
          if (!db) return false;
          requireSourceEffects(db, sourceEventId, botSlug);
          return true;
        },
      );
      if (placed.status !== 'appended' && placed.status !== 'existing')
        throw new Error('Connector request status was not placed');
    };
  }

  function bridged(botSlug: string, sourceEventIds: Iterable<string>): boolean {
    const ids = [...sourceEventIds];
    if (ids.length === 0) return false;
    return ports.database.read(
      (db) =>
        db
          .prepare(
            `SELECT 1 FROM source_events WHERE bot_slug = ? AND source_kind = 'bridge-message' AND source_event_id IN (${ids.map(() => '?').join(', ')}) LIMIT 1`,
          )
          .get(botSlug, ...ids) !== undefined,
    );
  }

  function canRequestPrivateInput(sessionId: string, selected?: string): boolean {
    const owner = ports.ownership.resolve(sessionId);
    if (
      ports.closed() ||
      owner?.rootRole !== 'orchestrator' ||
      !ports.ownership.contentAvailable(sessionId)
    )
      return false;
    const turn = ports.turnSources.get(owner.botSlug);
    if (turn?.sessionId !== sessionId) return false;
    try {
      if (ports.bindPrivateInputOrigin(sessionId, selected) !== undefined) return true;
    } catch {
      return false;
    }
    return hasLocalPrivateInputSource(owner.botSlug, turn.acceptedEventIds);
  }

  function hasLocalPrivateInputSource(botSlug: string, sourceEventIds: Iterable<string>): boolean {
    return ports.database.read((db) => {
      const human = db.prepare(
        `SELECT e.channel_id FROM source_events e
         JOIN inbox_admissions a ON a.source_event_id = e.source_event_id
         WHERE e.source_event_id = ? AND a.bot_slug = ? AND e.source_kind = 'human-message'
           AND a.reason IN ('human-dm', 'group-mention', 'group-ordinary')`,
      );
      return [...sourceEventIds].some((id) => {
        const source = human.get(id, botSlug);
        if (
          typeof source?.channel_id !== 'string' ||
          ports.channels.get(source.channel_id) === undefined
        )
          return false;
        try {
          requireSourceEffects(db, id, botSlug);
          return true;
        } catch {
          return false;
        }
      });
    });
  }

  function bindPrivateInputOrigin(
    sessionId: string,
    selected?: string,
  ): PrivateInputOrigin | undefined {
    const owner = ports.ownership.resolve(sessionId);
    const turn = owner === undefined ? undefined : ports.turnSources.get(owner.botSlug);
    if (owner?.rootRole !== 'orchestrator' || turn?.sessionId !== sessionId) {
      if (selected !== undefined) throw new PrivateInputRefusal('private-source-invalid');
      return undefined;
    }
    if (selected === undefined && hasLocalPrivateInputSource(owner.botSlug, turn.acceptedEventIds))
      return undefined;
    const ids = ports.database.read((db) => {
      const query = db.prepare('SELECT source_kind FROM source_events WHERE source_event_id = ?');
      return [...turn.acceptedEventIds].filter(
        (id) => query.get(id)?.source_kind === 'bridge-message',
      );
    });
    if (ids.length === 0 && selected === undefined) return undefined;
    const id = selected ?? (ids.length === 1 ? ids[0] : undefined);
    if (id === undefined) throw new PrivateInputRefusal('private-source-required');
    if (!ids.includes(id)) throw new PrivateInputRefusal('private-source-invalid');
    if (ports.externalMessaging === undefined)
      throw new PrivateInputRefusal('private-source-unavailable');
    const messaging = ports.externalMessaging;
    const bot = ports.registry.get(owner.botSlug);
    if (bot === undefined) throw new PrivateInputRefusal('private-source-revoked');
    const signal = messaging.inbound.sourceSignal(owner.botSlug, id);
    const applies = () => ports.turnSources.get(owner.botSlug) === turn;
    const current = () => {
      const currentOwner = ports.ownership.resolve(sessionId);
      const currentBot = ports.registry.get(owner.botSlug);
      if (
        ports.closed() ||
        signal.aborted ||
        currentBot?.createdAt !== bot.createdAt ||
        currentBot.paused === true ||
        currentOwner?.rootRole !== 'orchestrator' ||
        currentOwner.botSlug !== owner.botSlug ||
        !ports.ownership.contentAvailable(sessionId) ||
        !applies() ||
        !turn.acceptedEventIds.has(id) ||
        !messaging.inbound.available(owner.botSlug, id)
      )
        return false;
      try {
        ports.database.read((db) => requireSourceEffects(db, id, owner.botSlug));
        return true;
      } catch {
        return false;
      }
    };
    if (!current()) throw new PrivateInputRefusal('private-source-revoked');
    const { event } = messaging.inbound.read(owner.botSlug, id);
    const conversationKey = JSON.stringify([
      event.channel,
      event.fingerprint,
      event.conversation.kind,
      event.conversation.id,
      event.reply.threadId,
    ]);
    return { sourceEventId: id, conversationKey, signal, applies, current };
  }

  function bindNativeQuestionInput(
    sessionId: string,
    channelId: string,
    question?: { messageId: string; callId: string },
  ): NativeDelivery | undefined {
    const owner = ports.ownership.resolve(sessionId);
    const turn = owner === undefined ? undefined : ports.turnSources.get(owner.botSlug);
    const sources = turn?.sessionId === sessionId ? turn.acceptedEventIds : undefined;
    const sourceEventId = sources?.values().next().value;
    if (owner?.rootRole !== 'orchestrator' || sourceEventId === undefined) return undefined;
    if (turn?.memoryObservation === 'recovered-question') {
      if (question === undefined) return undefined;
      return (deliver) => {
        const request = ports.channels.message(channelId, question.messageId)?.userQuestionRequest;
        if (request?.callId !== question.callId) {
          ports.warn?.(
            'native-question-input-refused phase=binding reason=question-card-unavailable',
          );
          return Promise.resolve('lost');
        }
        return (
          ports.recoverNativeQuestionInput(sessionId, channelId, question.messageId)?.(deliver) ??
          Promise.resolve('lost')
        );
      };
    }
    return nativeQuestionInput(
      owner.botSlug,
      sessionId,
      channelId,
      sourceEventId,
      [...(sources ?? [])],
      (database) => ports.markSideEffectStarted(sourceEventId, database),
    );
  }

  function recoverNativeQuestionInput(
    sessionId: string,
    channelId: string,
    requestMessageId: string,
  ): NativeDelivery | undefined {
    const owner = ports.ownership.resolve(sessionId);
    if (owner?.rootRole !== 'orchestrator') return undefined;
    const request = ports.channels.message(channelId, requestMessageId)?.userQuestionRequest;
    const callId = request?.callId;
    const holdsCard = (): boolean => {
      const card = ports.channels.message(channelId, requestMessageId);
      return (
        callId !== undefined &&
        card?.author.kind === 'bot' &&
        card.author.slug === owner.botSlug &&
        card.userQuestionRequest?.sessionId === sessionId &&
        card.userQuestionRequest.callId === callId
      );
    };
    if (!holdsCard()) {
      ports.warn?.('native-question-input-refused phase=recovery reason=question-card-unavailable');
      return undefined;
    }
    const row = ports.database.read((db) =>
      db
        .prepare(
          `
          SELECT e.source_event_id FROM source_events e
           WHERE e.message_id = ? AND e.bot_slug = ? AND e.source_kind = 'bot-message'
             AND ${channelSql('e')} = ?
        `,
        )
        .get(requestMessageId, owner.botSlug, channelId),
    ) as { source_event_id: string } | undefined;
    if (row === undefined || !ports.nativeQuestionAvailable(sessionId, channelId)) return undefined;
    return nativeQuestionInput(
      owner.botSlug,
      sessionId,
      channelId,
      row.source_event_id,
      [row.source_event_id],
      () => undefined,
      { kind: 'recovered-question', holdsCard },
    );
  }

  function nativeQuestionOwner(
    sessionId: string,
    channelId: string,
    expectedBot?: string,
  ): PersonaBotRecord | undefined {
    const owner = ports.ownership.resolve(sessionId);
    if (
      owner?.rootRole !== 'orchestrator' ||
      (expectedBot !== undefined && owner.botSlug !== expectedBot) ||
      !ports.ownership.contentAvailable(sessionId) ||
      ports.sessionArchived(sessionId) === true
    )
      return undefined;
    const channel = ports.channels.get(channelId);
    const holdsChannel =
      channel?.type === 'group'
        ? channel.members.includes(owner.botSlug)
        : channel?.botSlug === owner.botSlug;
    return holdsChannel ? ports.registry.get(owner.botSlug) : undefined;
  }

  function nativeQuestionAvailable(sessionId: string, channelId: string): boolean {
    return nativeQuestionOwner(sessionId, channelId) !== undefined;
  }

  function nativeQuestionInput(
    botSlug: string,
    sessionId: string,
    channelId: string,
    sourceEventId: string,
    sourceIds: readonly string[],
    markAttemptSideEffect: (database?: DatabaseSync) => void,
    input: { kind: 'source-event' } | { kind: 'recovered-question'; holdsCard(): boolean } = {
      kind: 'source-event',
    },
  ): NativeDelivery | undefined {
    if (nativeQuestionOwner(sessionId, channelId, botSlug) === undefined) return undefined;
    const checkAuthority = (): PersonaBotRecord | 'retry' | 'lost' => {
      if (ports.closed()) return 'retry';
      const bot = nativeQuestionOwner(sessionId, channelId, botSlug);
      if (bot === undefined || (input.kind === 'recovered-question' && !input.holdsCard()))
        return 'lost';
      try {
        ports.database.read((db) => {
          for (const id of sourceIds) requireSourceEffects(db, id, botSlug);
        });
      } catch (error) {
        if (error instanceof SourceUnavailableError) return 'lost';
        throw error;
      }
      return bot.paused === true ? 'retry' : bot;
    };
    return (deliver) => {
      let phase:
        | 'queue'
        | 'authority'
        | 'resume'
        | 'native-delivery'
        | 'continuation'
        | 'completed' = 'queue';
      const correlation = `bot=${botSlug.slice(0, 120)} session=${sessionId.slice(0, 120)} source=${sourceEventId.slice(0, 120)}`;
      const refused = (
        reason: 'owner-unavailable' | 'native-refused' | 'run-failed',
        kind?: string,
      ): void =>
        ports.warn?.(
          `native-question-input-refused phase=${phase} reason=${reason}${kind === undefined ? '' : ` kind=${kind}`} ${correlation}`,
        );
      let accept!: (value: NativeDeliveryResult) => void;
      const accepted = new Promise<NativeDeliveryResult>((resolve) => {
        accept = resolve;
      });
      const done = ports.enqueue(botSlug, async () => {
        try {
          phase = 'authority';
          const bot = checkAuthority();
          if (typeof bot === 'string') {
            refused('owner-unavailable');
            accept(bot);
            return;
          }
          phase = 'resume';
          await ports.runOrchestratorTurn(
            bot,
            { sessionId, resume: true },
            sourceEventId,
            channelId,
            '',
            [],
            false,
            markAttemptSideEffect,
            [],
            [],
            () => {
              phase = 'native-delivery';
              const current = checkAuthority();
              if (typeof current === 'string') {
                refused('owner-unavailable');
                accept(current);
                return false;
              }
              const result = deliver();
              if (result !== 'accepted') refused('native-refused');
              else phase = 'continuation';
              accept(result);
              return result === 'accepted';
            },
            sourceIds,
            input.kind,
          );
          phase = 'completed';
        } catch (error) {
          if (!(error instanceof NativeQuestionSessionMissing)) throw error;
          refused('native-refused', 'session-missing');
          accept('lost');
        }
      });
      void done.then(
        () => accept('retry'),
        (error: unknown) => {
          accept('retry');
          const kind =
            error instanceof MemoryAcceptError
              ? 'memory'
              : error instanceof TypeError
                ? 'type'
                : error instanceof RangeError
                  ? 'range'
                  : error instanceof SyntaxError
                    ? 'syntax'
                    : error instanceof Error
                      ? 'error'
                      : 'non-error';
          refused('run-failed', kind);
        },
      );
      return accepted;
    };
  }

  return {
    askOrigin,
    canRequestPrivateInput,
    bindPrivateInputOrigin,
    bindNativeQuestionInput,
    recoverNativeQuestionInput,
    nativeQuestionAvailable,
  };
}
