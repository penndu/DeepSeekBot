import type { TeamBots } from './bots.js';
import type { TeamChannels } from './channels.js';
import { channelRoleEligibleSql } from '../team-policy/channel-contract.js';
import { z } from 'zod';
import type { OperationalDatabaseModulePort } from '../database/owner.js';
import type { ChannelStore } from '../channels/store.js';
import type { ChannelMessage, ChannelRecord } from '../channels/channel.js';
import type { ChannelMessageAuthor } from '../channels/message-author.js';
import { type HumanContext } from '../humans/context.js';
import { isDshGovernedTool } from '../workspaces/grant-execution.js';

type ApprovalGate = boolean | 'host-owner';

const HOST_OWNER_TOOLS = new Set(['connector_request', 'im_connect']);

function approvalGate(toolName: string): ApprovalGate {
  return HOST_OWNER_TOOLS.has(toolName) ? 'host-owner' : isDshGovernedTool(toolName);
}

function isConnectorRequest(message: ChannelMessage): boolean {
  return message.toolApprovalRequest?.toolName === 'connector_request';
}

function gateFor(message: ChannelMessage): ApprovalGate {
  return message.toolApprovalRequest === undefined
    ? false
    : approvalGate(message.toolApprovalRequest.toolName);
}
import type { TeamRoles } from './roles.js';
import { TeamError } from '../team-policy/error.js';

import { type ApprovalKind, type ApprovalCard, type ApprovalDecider } from './approval-contract.js';
export { maskedApprovalCardSchema, isMaskedApprovalCard } from './approval-contract.js';
export type {
  ApprovalKind,
  ApprovalCard,
  ApprovalDecider,
  MaskedApprovalCard,
  ProjectedApprovalMessage,
} from './approval-contract.js';
const botSchema = z.object({ owner: z.string() });
const object = (value: unknown): Record<string, unknown> | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : undefined;
const kinds = ['toolApprovalRequest', 'userQuestionRequest', 'privateInputRequest'] as const;
const resolutions = [
  'toolApprovalDecision',
  'userQuestionResolution',
  'privateInputResolution',
] as const;

function hiddenConnectorReview(review: Record<string, unknown>): Record<string, unknown> {
  const { connector, ...rest } = review;
  const apps = (Array.isArray(connector) ? connector : []).flatMap((entry) => {
    const app = object(entry)?.['app'];
    return typeof app === 'string' ? [app] : [];
  });
  return { ...rest, input: '', reason: [...new Set(apps)].join(', ') || 'App' };
}

const envelopeFields = new Set([
  'approval',
  'id',
  'at',
  'author',
  'replyTo',
  'channelId',
  'messageId',
  'category',
  'kind',
  'botSlug',
  'createdAt',
  'sourceEventId',
  'status',
  'revision',
  'isUnread',
]);

type ApprovalStatusReader = (
  kind: ApprovalKind,
  botSlug: string,
  channelId: string,
  messageId: string,
) => string;

export class TeamApprovals {
  private status: ApprovalStatusReader | undefined;

  bindStatus(read: ApprovalStatusReader): () => void {
    this.status = read;
    return () => {
      if (this.status === read) this.status = undefined;
    };
  }

  constructor(
    private readonly database: OperationalDatabaseModulePort,
    private readonly channels: ChannelStore,
    private readonly roles: TeamRoles,
    private readonly bots: Pick<TeamBots, 'privateSessions'>,
    private readonly access: Pick<
      TeamChannels,
      'canRead' | 'allowsAction' | 'usesChannelApprovalPolicy'
    >,
  ) {}

  botOwner(botSlug: string): string | undefined {
    const row = this.database.read((db) =>
      db.prepare('SELECT owner_human_id AS owner FROM persona_bots WHERE slug = ?').get(botSlug),
    );
    return row === undefined ? undefined : botSchema.parse(row).owner;
  }

  canApprove(human: HumanContext, botSlug: string, opaque: ApprovalGate = false): boolean {
    try {
      this.require(human, botSlug, opaque);
      return true;
    } catch (error) {
      if (error instanceof TeamError) return false;
      throw error;
    }
  }

  require(
    human: HumanContext,
    botSlug: string,
    opaque: ApprovalGate = false,
    channelDecision = false,
  ): void {
    const owner = this.botOwner(botSlug);
    const permissions = this.roles.permissions(human);
    if (
      owner === undefined ||
      !this.active(human) ||
      (owner !== human.humanId &&
        !permissions.includes('approvals.opaqueTools') &&
        !channelDecision)
    )
      throw new TeamError('approval-not-allowed');
    if (
      opaque &&
      owner !== this.roles.ownerContext().humanId &&
      !permissions.includes('approvals.opaqueTools')
    )
      throw new TeamError('permission-required', undefined, {
        permission: 'approvals.opaqueTools',
      });
    if (opaque === 'host-owner' && human.humanId !== this.roles.ownerContext().humanId)
      throw new TeamError('approval-not-allowed');
  }

  connectorRuleScope(botSlug: string): string | undefined {
    const owner = this.botOwner(botSlug);
    return owner === undefined
      ? undefined
      : JSON.stringify([owner, this.roles.ownerContext().humanId]);
  }

  maySaveConnectorRule(human: HumanContext, botSlug: string, toolName: string): boolean {
    return human.caller !== 'bot' && this.canApprove(human, botSlug, approvalGate(toolName));
  }

  offeredTo<T extends { botSlug: string; toolName: string; connectorRule?: unknown }>(
    human: HumanContext,
    notice: T,
  ): T {
    if (
      notice.connectorRule === undefined ||
      this.maySaveConnectorRule(human, notice.botSlug, notice.toolName)
    )
      return notice;
    const { connectorRule: _connectorRule, ...rest } = notice;
    return { ...rest, connectorRuleOff: 'authority' } as unknown as T;
  }

  private seesConnectorReview(
    human: HumanContext,
    review: Record<string, unknown>,
    channelId: string | undefined,
  ): boolean {
    const { botSlug, toolName } = review;
    if (typeof botSlug !== 'string' || typeof toolName !== 'string') return false;
    if (this.canApprove(human, botSlug, approvalGate(toolName))) return true;
    const channel = channelId === undefined ? undefined : this.channels.get(channelId);
    return (
      channel?.type === 'group' &&
      channel.deletedAt === undefined &&
      this.access.usesChannelApprovalPolicy(channel.id) &&
      this.access.allowsAction(human, channel.id, 'seeApprovals')
    );
  }

  private active(human: HumanContext): boolean {
    return (
      this.database.read((db) =>
        db
          .prepare("SELECT 1 FROM humans WHERE human_id = ? AND status = 'active'")
          .get(human.humanId),
      ) !== undefined
    );
  }

  decider(human: HumanContext): ApprovalDecider {
    const row = this.database.read((db) =>
      db.prepare('SELECT display_name FROM humans WHERE human_id = ?').get(human.humanId),
    );
    return {
      humanId: human.humanId,
      ...(typeof row?.display_name === 'string' ? { displayName: row.display_name } : {}),
    };
  }

  username(human: HumanContext): string | undefined {
    const row = this.database.read((db) =>
      db.prepare('SELECT username FROM member_credentials WHERE human_id = ?').get(human.humanId),
    );
    return typeof row?.username === 'string' ? row.username : undefined;
  }

  request(channelId: string, messageId: string): ChannelMessage | undefined {
    const message = this.channels.message(channelId, messageId);
    return message && kinds.some((key) => message[key] !== undefined) ? message : undefined;
  }

  isHostOwnerRequestDm(channel: ChannelRecord, message: ChannelMessage): boolean {
    return (
      isConnectorRequest(message) &&
      channel.type === 'dm' &&
      channel.dmHumanId === this.roles.ownerContext().humanId &&
      message.author.kind === 'bot' &&
      channel.botSlug === message.author.slug
    );
  }

  private audience(human: HumanContext, channelId: string): boolean {
    return (
      this.database.read((db) =>
        db
          .prepare(`SELECT 1 FROM channel_records c WHERE c.channel_id = $channelId
      AND (json_extract(c.record_json, '$.type') <> 'group' OR ${channelRoleEligibleSql('c', '$humanId')})
      AND (json_extract(c.record_json,'$.dmHumanId') IS NULL OR json_extract(c.record_json,'$.dmHumanId')=$humanId)
      AND (json_extract(c.record_json, '$.humanParticipants') IS NULL OR EXISTS (
        SELECT 1 FROM json_each(c.record_json, '$.humanParticipants') participant WHERE participant.value = $humanId))`)
          .get({ channelId, humanId: human.humanId }),
      ) !== undefined
    );
  }

  ownsRequest(human: HumanContext, channelId: string, messageId: string): boolean {
    const message = this.request(channelId, messageId);
    return (
      message?.author.kind === 'bot' &&
      this.botOwner(message.author.slug) === human.humanId &&
      this.audience(human, channelId)
    );
  }

  requireRequest(human: HumanContext, channelId: string, messageId: string): void {
    const message = this.request(channelId, messageId);
    if (message === undefined) throw new TeamError('approval-not-allowed');
    this.requireMessageDecision(human, channelId, message);
  }

  channelDecisionForActivity(
    human: HumanContext,
    channelId: string,
    messageId: string,
  ): boolean | undefined {
    const message = this.request(channelId, messageId);
    if (message && this.usesChannelPolicy(channelId, message))
      return this.canDecideMessage(human, channelId, message, true);
    return undefined;
  }

  canReadToolHistory(human: HumanContext, channelId: string, messageId: string): boolean {
    const message = this.request(channelId, messageId);
    return (
      message !== undefined &&
      (!this.usesChannelPolicy(channelId, message) ||
        this.messageAccess(human, channelId, message, true).canSee)
    );
  }

  private messageAccess(
    human: HumanContext,
    channelId: string,
    message: ChannelMessage,
    channelPolicy = this.usesChannelPolicy(channelId, message),
  ): { canDecide: boolean; canSee: boolean } {
    const canDecide = this.canDecideMessage(human, channelId, message, channelPolicy);
    return {
      canDecide,
      canSee:
        canDecide || (channelPolicy && this.access.allowsAction(human, channelId, 'seeApprovals')),
    };
  }

  private canDecideMessage(
    human: HumanContext,
    channelId: string,
    message: ChannelMessage,
    channelPolicy: boolean,
  ): boolean {
    if (message.author.kind !== 'bot') return false;
    if (!channelPolicy)
      return (
        this.canApprove(human, message.author.slug, gateFor(message)) &&
        this.decisionAudience(human, channelId, message.author.slug, message)
      );
    try {
      this.requireMessageDecision(human, channelId, message, channelPolicy);
      return true;
    } catch (error) {
      if (error instanceof TeamError) return false;
      throw error;
    }
  }

  private usesChannelPolicy(channelId: string, message: ChannelMessage): boolean {
    if (message.toolApprovalRequest === undefined) return false;
    const channel = this.channels.get(channelId);
    return (
      channel?.type === 'group' &&
      channel.deletedAt === undefined &&
      this.access.usesChannelApprovalPolicy(channelId)
    );
  }

  private requireMessageDecision(
    human: HumanContext,
    channelId: string,
    message: ChannelMessage,
    channelPolicy = this.usesChannelPolicy(channelId, message),
  ): void {
    if (message.author.kind !== 'bot') throw new TeamError('approval-not-allowed');
    const inAudience = channelPolicy
      ? this.access.canRead(human, channelId, true)
      : this.decisionAudience(human, channelId, message.author.slug, message);
    if (!inAudience) throw new TeamError('approval-not-allowed');
    this.require(
      human,
      message.author.slug,
      gateFor(message),
      channelPolicy && this.access.allowsAction(human, channelId, 'decideApprovals'),
    );
  }

  private decisionAudience(
    human: HumanContext,
    channelId: string,
    botSlug: string,
    message: ChannelMessage,
  ): boolean {
    if (!this.audience(human, channelId)) return false;
    const channel = this.channels.get(channelId);
    return (
      this.botOwner(botSlug) === human.humanId ||
      (channel?.dmHumanId === human.humanId && isConnectorRequest(message)) ||
      channel?.humanParticipants?.includes(human.humanId) === true ||
      (channel?.type === 'group' &&
        this.channels
          .listHumanMembers(human, channelId)
          .some((member) => member.humanId === human.humanId))
    );
  }

  card(human: HumanContext, channelId: string, message: ChannelMessage): ApprovalCard | undefined {
    if (message.author.kind !== 'bot') return undefined;
    const index = kinds.findIndex((key) => message[key] !== undefined);
    if (index === -1) return undefined;
    const kind: ApprovalKind =
      index === 0 ? 'tool-approval' : index === 1 ? 'user-question' : 'private-input';
    const opaque = gateFor(message);
    const row = this.database.read((db) =>
      db
        .prepare(`SELECT created_at, payload_json FROM source_events
      WHERE channel_id = ? AND (json_extract(payload_json, '$.toolApprovalDecision.requestMessageId') = ?
        OR json_extract(payload_json, '$.userQuestionResolution.requestMessageId') = ?
        OR json_extract(payload_json, '$.privateInputResolution.requestMessageId') = ?) LIMIT 1`)
        .get(channelId, message.id, message.id, message.id),
    );
    const payload =
      typeof row?.payload_json === 'string' ? object(JSON.parse(row.payload_json)) : undefined;
    const decision = payload && resolutions.map((key) => object(payload[key])).find(Boolean);
    const state =
      typeof decision?.['outcome'] === 'string'
        ? decision['outcome']
        : typeof decision?.['state'] === 'string'
          ? decision['state']
          : (this.status?.(kind, message.author.slug, channelId, message.id) ?? 'pending');
    const base = {
      kind,
      botSlug: message.author.slug,
      state,
      requestedAt: message.at,
      ...(typeof row?.created_at === 'string' ? { decidedAt: row.created_at } : {}),
    };
    const { canDecide, canSee } = this.messageAccess(human, channelId, message);
    if (!canSee) return { masked: true, ...base };
    const decidedBy = z
      .object({ humanId: z.string(), displayName: z.string().optional() })
      .safeParse(decision?.['decidedBy']);
    return {
      masked: false,
      ...base,
      opaque: opaque !== false,
      ...(canDecide ? {} : { canDecide: false }),
      ...(decidedBy.success ? { decidedBy: decidedBy.data } : {}),
    };
  }

  searchText(human: HumanContext, channelId: string, messageId: string, text: string): string {
    const projected = this.project(human, { channelId, messageId, body: text });
    const card = object(Reflect.get(projected, 'approval'));
    return card?.['masked'] === true
      ? [card['kind'], card['botSlug'], card['state'], card['requestedAt'], card['decidedAt']]
          .filter((value) => typeof value === 'string')
          .join(' ')
      : projected.body;
  }

  project<T>(human: HumanContext, input: T, channelId?: string): T {
    const value = structuredClone(input);
    const humanAuthors = new Map<
      string,
      Extract<ChannelMessageAuthor, { kind: 'human' }> | undefined
    >();
    const humanAuthorOf = (channel: string, id: string) => {
      const key = channel + ':' + id;
      if (!humanAuthors.has(key)) {
        const row = this.database.read((db) =>
          db
            .prepare(`
          SELECT e.human_id AS humanId, COALESCE(n.default_display_name, h.display_name, 'Human') AS displayName
          FROM channel_placements p JOIN source_events e USING(source_event_id)
          LEFT JOIN humans h ON h.human_id = e.human_id
          LEFT JOIN local_human_names n ON n.human_id = e.human_id
          WHERE p.channel_id = ? AND p.message_id = ? AND e.human_id IS NOT NULL
        `)
            .get(channel, id),
        );
        humanAuthors.set(
          key,
          typeof row?.humanId === 'string' && typeof row.displayName === 'string'
            ? { kind: 'human', humanId: row.humanId, displayName: row.displayName }
            : undefined,
        );
      }
      return humanAuthors.get(key);
    };
    const authors = new Map<string, Extract<ChannelMessageAuthor, { kind: 'bot' }>>();
    const authorOf = (slug: string, recordedName?: string) => {
      const cached = authors.get(slug);
      if (cached) return cached;
      const row = this.database.read((db) =>
        db
          .prepare(
            "SELECT json_extract(body, '$.displayName') AS display_name FROM persona_bots WHERE slug = ?",
          )
          .get(slug),
      );
      const displayName = typeof row?.display_name === 'string' ? row.display_name : recordedName;
      const author = {
        kind: 'bot',
        slug,
        ...(displayName === undefined ? {} : { displayName }),
      } satisfies ChannelMessageAuthor;
      authors.set(slug, author);
      return author;
    };
    const cards = new Map<string, ApprovalCard | undefined>();
    const messages = new Map<string, ChannelMessage | undefined>();
    const read = (channel: string, id: string): ChannelMessage | undefined => {
      const key = channel + ':' + id;
      if (!messages.has(key)) messages.set(key, this.channels.message(channel, id));
      return messages.get(key);
    };
    const cardOf = (channel: string, message: ChannelMessage) => {
      const key = channel + ':' + message.id;
      if (!cards.has(key)) cards.set(key, this.card(human, channel, message));
      return cards.get(key);
    };
    const hidesPreview = (channel: string, id: string): boolean => {
      const target = read(channel, id);
      if (!target || Reflect.get(target, 'contentPurge') !== undefined) return true;
      const requestId = resolutions
        .map((key) => target[key]?.requestMessageId)
        .find((reference) => reference !== undefined);
      const request = requestId === undefined ? target : read(channel, requestId);
      if (!request || Reflect.get(request, 'contentPurge') !== undefined) return true;
      const card = cardOf(channel, request);
      return (requestId !== undefined && card === undefined) || card?.masked === true;
    };
    const opaqueReaders = new Map<string, boolean>();
    let privateSessions: ReadonlySet<string> | undefined;
    const visit = (entry: unknown, inherited?: string, inheritedBot?: string): void => {
      if (Array.isArray(entry)) {
        for (const item of entry) visit(item, inherited, inheritedBot);
        return;
      }
      if (entry === null || typeof entry !== 'object') return;
      const record = object(entry)!;
      const bot = typeof record['slug'] === 'string' ? record['slug'] : inheritedBot;
      if (bot && ['sessions', 'activity', 'attention'].some((key) => record[key] !== undefined)) {
        privateSessions ??= this.bots.privateSessions(human);
        if (privateSessions.has(bot)) {
          for (const key of ['activity', 'attention']) Reflect.deleteProperty(entry, key);
          if (record['sessions'] !== undefined)
            Reflect.set(entry, 'sessions', Array.isArray(record['sessions']) ? [] : {});
        }
      }
      if (
        bot &&
        typeof record['activeToolCount'] === 'number' &&
        typeof record['startedAt'] === 'number'
      ) {
        if (!opaqueReaders.has(bot)) opaqueReaders.set(bot, this.canApprove(human, bot, true));
        if (!opaqueReaders.get(bot))
          for (const field of ['toolName', 'publicDetail', 'detailRefs'])
            Reflect.deleteProperty(entry, field);
      }
      const channel =
        typeof record['channelId'] === 'string'
          ? record['channelId']
          : (record['type'] === 'dm' || record['type'] === 'group') &&
              typeof record['id'] === 'string'
            ? record['id']
            : inherited;
      const messageId =
        typeof record['messageId'] === 'string'
          ? record['messageId']
          : typeof record['id'] === 'string' && record['author'] !== undefined
            ? record['id']
            : undefined;
      let message =
        channel &&
        messageId &&
        (record['author'] === undefined || kinds.some((key) => record[key] !== undefined))
          ? read(channel, messageId)
          : undefined;
      const reference = resolutions
        .map((key) => object(record[key] ?? message?.[key])?.['requestMessageId'])
        .find((id) => typeof id === 'string');
      if (channel && typeof reference === 'string') message = read(channel, reference);
      const author = object(record['author']) ?? message?.author;
      if (
        channel &&
        messageId &&
        author?.kind === 'human' &&
        author.deleted !== true &&
        (typeof author.humanId !== 'string' || typeof author.displayName !== 'string')
      ) {
        const attributed = humanAuthorOf(channel, messageId);
        if (attributed) Reflect.set(entry, 'author', attributed);
      }
      const preview = object(record['replyToPreview']);
      const previewAuthor = object(preview?.['author']);
      if (
        channel &&
        typeof record['replyTo'] === 'string' &&
        previewAuthor?.['kind'] === 'human' &&
        previewAuthor['deleted'] !== true &&
        (typeof previewAuthor['humanId'] !== 'string' ||
          typeof previewAuthor['displayName'] !== 'string')
      ) {
        const attributed = humanAuthorOf(channel, record['replyTo']);
        if (attributed) Reflect.set(Reflect.get(entry, 'replyToPreview'), 'author', attributed);
      }
      if (channel && typeof record['replyTo'] === 'string' && preview) {
        if (hidesPreview(channel, record['replyTo'])) Reflect.set(entry, 'replyToPreview', null);
      }
      const quotes = record['quotes'];
      if (channel && Array.isArray(quotes))
        for (const quote of quotes) {
          const cited = object(quote);
          if (typeof cited?.['messageId'] !== 'string') continue;
          const quotedAuthor = object(object(cited['preview'])?.['author']);
          if (
            quotedAuthor?.['kind'] === 'human' &&
            quotedAuthor['deleted'] !== true &&
            (typeof quotedAuthor['humanId'] !== 'string' ||
              typeof quotedAuthor['displayName'] !== 'string')
          ) {
            const attributed = humanAuthorOf(channel, cited['messageId']);
            if (attributed) Reflect.set(Reflect.get(quote, 'preview'), 'author', attributed);
          }
          if (cited['preview'] && hidesPreview(channel, cited['messageId'])) {
            Reflect.set(quote, 'preview', null);
            Reflect.deleteProperty(quote, 'text');
          }
        }
      const post = object(record['botChannelPost']);
      if (
        typeof post?.['channelId'] === 'string' &&
        typeof post['messageId'] === 'string' &&
        hidesPreview(post['channelId'], post['messageId'])
      )
        Reflect.set(entry, 'botChannelPostPreview', null);
      if (channel && author?.kind === 'bot' && typeof author.slug === 'string')
        Reflect.set(
          entry,
          'author',
          authorOf(
            author.slug,
            typeof author.displayName === 'string' ? author.displayName : undefined,
          ),
        );
      const review = object(record['toolAutoApproval']);
      if (review?.['connector'] !== undefined && !this.seesConnectorReview(human, review, channel))
        Reflect.set(entry, 'toolAutoApproval', hiddenConnectorReview(review));
      const card = channel && message ? cardOf(channel, message) : undefined;
      if (
        !card &&
        (kinds.some((key) => record[key] !== undefined) || typeof reference === 'string')
      ) {
        for (const key of Object.keys(record))
          if (!envelopeFields.has(key) || key === 'approval') Reflect.deleteProperty(entry, key);
        if (record['body'] !== undefined) Reflect.set(entry, 'body', '');
        if (record['summary'] !== undefined) Reflect.set(entry, 'summary', '');
        return;
      }
      if (card) {
        Reflect.set(entry, 'approval', card);
        if (card.masked) {
          for (const key of Object.keys(record))
            if (!envelopeFields.has(key)) Reflect.deleteProperty(entry, key);
          for (const field of kinds)
            if (record[field] !== undefined) Reflect.set(entry, field, card);
          if (record['body'] !== undefined) Reflect.set(entry, 'body', '');
          if (record['summary'] !== undefined) Reflect.set(entry, 'summary', '');
          return;
        }
        for (const field of kinds) {
          const request = object(record[field]);
          if (request) {
            if (
              request['connectorRule'] !== undefined &&
              (typeof request['toolName'] !== 'string' ||
                !this.maySaveConnectorRule(human, card.botSlug, request['toolName']))
            ) {
              Reflect.deleteProperty(Reflect.get(entry, field), 'connectorRule');
              Reflect.set(Reflect.get(entry, field), 'connectorRuleOff', 'authority');
            }
            Reflect.set(Reflect.get(entry, field), 'opaque', card.opaque);
            if (card.decidedBy) Reflect.set(Reflect.get(entry, field), 'decidedBy', card.decidedBy);
          }
        }
        for (const key of resolutions)
          if (object(record[key]) && card.decidedBy)
            Reflect.set(Reflect.get(entry, key), 'decidedBy', card.decidedBy);
      }
      for (const item of Object.values(record)) visit(item, channel, bot);
      const nested = object(record['message']);
      if (
        nested &&
        object(Reflect.get(nested, 'approval'))?.['masked'] === true &&
        record['snippet'] !== undefined
      )
        Reflect.set(entry, 'snippet', '');
    };
    visit(value, channelId);
    return value;
  }
}
