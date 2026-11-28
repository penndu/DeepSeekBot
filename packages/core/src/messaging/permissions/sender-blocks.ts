import {
  contactId,
  hasGlobalContactIds,
  personBlocked,
  type ContactBinding,
} from '../contact-identity.js';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import type { ConversationRef } from '../conversations.js';
import { readMessagingIdentity } from '../identity.js';
import { MessagingError } from '../provider.js';
import { platformPeople } from './people.js';

export interface SenderBlock {
  botSlug: string;
  bindingId: string;
  fingerprint: string;
  actorId: string;
  actorName?: string;
  revision: number;
  blockedAt: string;
  blockedBy: SourceBlocker;
  reviewerActorId?: string;
  unblockedAt?: string;
  bindingIds?: string[];
}

export type SourceBlocker = 'authenticated-web' | 'paired-reviewer' | 'bot';

export function channelBlockedBots(db: DatabaseSync, channelId: string, humanId: string) {
  const rows = db
    .prepare(`SELECT bot_slug AS id FROM messaging_sender_blocks
    WHERE channel_id = ? AND channel_id <> '' AND actor_id = ?
      AND json_extract(body, '$.unblockedAt') IS NULL`)
    .all(channelId, humanId);
  return new Set(
    z
      .array(z.object({ id: z.string() }))
      .parse(rows)
      .map((row) => row.id),
  );
}

export function channelBlockedHumans(db: DatabaseSync, channelId: string, botSlug: string) {
  const rows = db
    .prepare(`SELECT actor_id AS id FROM messaging_sender_blocks
    WHERE bot_slug = ? AND fingerprint = '' AND channel_id = ?
      AND json_extract(body, '$.unblockedAt') IS NULL ORDER BY actor_id`)
    .all(botSlug, channelId);
  return z
    .array(z.object({ id: z.string() }))
    .parse(rows)
    .map((row) => row.id);
}

export function setChannelSenderBlock(
  db: DatabaseSync,
  input: {
    botSlug: string;
    humanId: string;
    channelId: string;
    blocked: boolean;
  },
): void {
  const { botSlug, humanId, channelId, blocked } = input;
  const at = new Date().toISOString();
  if (blocked) {
    db.prepare(`INSERT INTO messaging_sender_blocks (bot_slug, fingerprint, actor_id, channel_id, revision, body)
      VALUES (?, '', ?, ?, 1, ?) ON CONFLICT DO UPDATE SET
        revision = revision + 1, body = json_set(excluded.body, '$.revision', revision + 1)
      WHERE json_extract(body, '$.unblockedAt') IS NOT NULL`).run(
      botSlug,
      humanId,
      channelId,
      JSON.stringify({
        botSlug,
        actorId: humanId,
        channelId,
        revision: 1,
        blockedAt: at,
        blockedBy: 'authenticated-web',
      }),
    );
    return;
  }
  db.prepare(`UPDATE messaging_sender_blocks SET revision = revision + 1,
      body = json_set(body, '$.revision', revision + 1, '$.unblockedAt', ?)
    WHERE bot_slug = ? AND fingerprint = '' AND actor_id = ? AND channel_id = ?
      AND json_extract(body, '$.unblockedAt') IS NULL`).run(at, botSlug, humanId, channelId);
}

export interface ConversationSourceBlock {
  botSlug: string;
  bindingId: string;
  fingerprint: string;
  conversation: ConversationRef;
  name?: string;
  revision: number;
  blockedAt: string;
  blockedBy: Exclude<SourceBlocker, 'paired-reviewer'>;
  unblockedAt?: string;
  bindingIds?: string[];
}

export function ownerActor(
  db: DatabaseSync,
  botSlug: string,
  fingerprint: string,
  actorId: string,
): boolean {
  const bindings = senderBlockBindingIds(db, botSlug, fingerprint);
  if (!bindings.length) return false;
  const marks = bindings.map(() => '?').join(', ');
  if (
    db
      .prepare(
        `SELECT 1 FROM messaging_pairings WHERE bot_slug = ? AND actor_id = ? AND purpose = 'management' AND status = 'approved' AND binding_id IN (${marks}) LIMIT 1`,
      )
      .get(botSlug, actorId, ...bindings)
  )
    return true;
  const route = db
    .prepare('SELECT body FROM messaging_approval_routes WHERE bot_slug = ?')
    .get(botSlug) as { body: string | null } | undefined;
  const pairingId = route?.body
    ? (JSON.parse(route.body) as { pairingId?: string }).pairingId
    : undefined;
  return (
    !!pairingId &&
    !!db
      .prepare(
        `SELECT 1 FROM messaging_pairings WHERE id = ? AND bot_slug = ? AND actor_id = ? AND status = 'approved' AND binding_id IN (${marks})`,
      )
      .get(pairingId, botSlug, actorId, ...bindings)
  );
}

export function senderBlockBindingIds(
  db: DatabaseSync,
  botSlug: string,
  fingerprint: string,
): string[] {
  return (
    db
      .prepare('SELECT id FROM messaging_bindings WHERE bot_slug = ? AND fingerprint = ?')
      .all(botSlug, fingerprint) as { id: string }[]
  ).map((row) => row.id);
}

function usableBinding(db: DatabaseSync, botSlug: string, bindingId: string) {
  const binding = readMessagingIdentity(db, bindingId);
  if (binding.botSlug !== botSlug) throw new MessagingError('sender-block-scope');
  const current =
    binding.revokedAt || !binding.enabled
      ? (
          db
            .prepare(
              'SELECT id FROM messaging_bindings WHERE bot_slug = ? AND fingerprint = ? AND revoked_at IS NULL',
            )
            .all(botSlug, binding.fingerprint) as { id: string }[]
        )
          .map((row) => readMessagingIdentity(db, row.id))
          .find((candidate) => candidate.enabled)
      : binding;
  if (!current || !platformPeople(current.platform)) throw new MessagingError('sender-block-scope');
  return current;
}

function readStoredBlock(
  db: DatabaseSync,
  botSlug: string,
  fingerprint: string,
  actorId: string,
): SenderBlock | undefined {
  const row = db
    .prepare(
      "SELECT body FROM messaging_sender_blocks WHERE bot_slug = ? AND fingerprint = ? AND actor_id = ? AND channel_id = ''",
    )
    .get(botSlug, fingerprint, actorId) as { body: string } | undefined;
  return row ? (JSON.parse(row.body) as SenderBlock) : undefined;
}

export function readSenderBlock(
  db: DatabaseSync,
  botSlug: string,
  fingerprint: string,
  actorId: string,
): SenderBlock | undefined {
  const block = readStoredBlock(db, botSlug, fingerprint, actorId);
  return block && !block.unblockedAt ? block : undefined;
}

export function senderBlocked(
  db: DatabaseSync,
  botSlug: string,
  event: { fingerprint: string; actor: { kind: string; id: string } },
): boolean {
  return (
    event.actor.kind === 'user' &&
    readSenderBlock(db, botSlug, event.fingerprint, event.actor.id) !== undefined &&
    !ownerActor(db, botSlug, event.fingerprint, event.actor.id)
  );
}

export function personBlockApplies(
  db: DatabaseSync,
  botSlug: string,
  binding: ContactBinding & { fingerprint: string },
  actorId: string,
): boolean {
  if (!personBlocked(db, botSlug, contactId(binding, actorId))) return false;
  const global = hasGlobalContactIds(binding.platform);
  if (!global && !binding.contactWorkspaceId)
    return !ownerActor(db, botSlug, binding.fingerprint, actorId);
  const apps = db
    .prepare(`SELECT fingerprint FROM messaging_bindings
    WHERE bot_slug = ? AND platform = ? AND revoked_at IS NULL
      AND (? OR (provider_id = ? AND contact_workspace_id = ?))`)
    .all(
      botSlug,
      binding.platform,
      Number(global),
      binding.providerId,
      binding.contactWorkspaceId ?? null,
    );
  return !apps.some((app) => ownerActor(db, botSlug, String(app.fingerprint), actorId));
}

type BlockableSource = {
  fingerprint: string;
  actor: { kind: string; id: string };
  conversation: ConversationRef;
  botId?: string;
  channel?: string;
};

export function legacySourceBlocked(
  db: DatabaseSync,
  botSlug: string,
  event: BlockableSource,
): boolean {
  if (senderBlocked(db, botSlug, event)) return true;
  return (
    readConversationSourceBlock(db, botSlug, event.fingerprint, event.conversation) !== undefined &&
    !(event.actor.kind === 'user' && ownerActor(db, botSlug, event.fingerprint, event.actor.id))
  );
}

export function sourceBlocked(db: DatabaseSync, botSlug: string, event: BlockableSource): boolean {
  if (event.actor.kind === 'user' && event.botId && event.channel) {
    const providerId = `dsh-im/${event.channel}`;
    const binding = db
      .prepare(`SELECT id, contact_workspace_id FROM messaging_bindings
      WHERE provider_id = ? AND platform = ? AND account_ref = ? AND fingerprint = ?
        AND revoked_at IS NULL
        AND EXISTS (SELECT 1 FROM messaging_person_blocks WHERE bot_slug = ?)`)
      .get(providerId, event.channel, event.botId, event.fingerprint, botSlug);
    if (
      binding &&
      personBlockApplies(
        db,
        botSlug,
        {
          id: String(binding.id),
          providerId,
          platform: event.channel,
          fingerprint: event.fingerprint,
          ...(typeof binding.contact_workspace_id === 'string'
            ? { contactWorkspaceId: binding.contact_workspace_id }
            : {}),
        },
        event.actor.id,
      )
    )
      return true;
  }
  return legacySourceBlocked(db, botSlug, event);
}

export function listSenderBlocks(db: DatabaseSync, botSlug: string): SenderBlock[] {
  return (
    db
      .prepare(
        "SELECT body FROM messaging_sender_blocks WHERE bot_slug = ? AND channel_id = '' AND json_extract(body, '$.unblockedAt') IS NULL ORDER BY json_extract(body, '$.blockedAt') DESC",
      )
      .all(botSlug) as { body: string }[]
  ).map((row) => JSON.parse(row.body) as SenderBlock);
}

export function blockSender(
  db: DatabaseSync,
  botSlug: string,
  input: { bindingId: string; actorId: string; actorName?: string | undefined },
  reviewerActorId?: string,
  by?: 'bot',
): SenderBlock {
  const binding = usableBinding(db, botSlug, input.bindingId);
  if (ownerActor(db, botSlug, binding.fingerprint, input.actorId))
    throw new MessagingError('sender-block-owner');
  const stored = readStoredBlock(db, botSlug, binding.fingerprint, input.actorId);
  if (stored && !stored.unblockedAt) return stored;
  const block: SenderBlock = {
    botSlug,
    bindingId: binding.id,
    fingerprint: binding.fingerprint,
    actorId: input.actorId,
    ...(input.actorName ? { actorName: input.actorName } : {}),
    revision: (stored?.revision ?? 0) + 1,
    blockedAt: new Date().toISOString(),
    blockedBy: by ?? (reviewerActorId ? 'paired-reviewer' : 'authenticated-web'),
    ...(reviewerActorId ? { reviewerActorId } : {}),
  };
  db.prepare(
    'INSERT OR REPLACE INTO messaging_sender_blocks (bot_slug, fingerprint, actor_id, revision, body) VALUES (?, ?, ?, ?, ?)',
  ).run(botSlug, block.fingerprint, block.actorId, block.revision, JSON.stringify(block));
  return block;
}

export function unblockSender(
  db: DatabaseSync,
  botSlug: string,
  input: { bindingId: string; actorId: string; expectedRevision?: number | undefined },
): boolean {
  const binding = readMessagingIdentity(db, input.bindingId);
  if (binding.botSlug !== botSlug) throw new MessagingError('sender-block-scope');
  const current = readSenderBlock(db, botSlug, binding.fingerprint, input.actorId);
  if (!current) return false;
  if (input.expectedRevision !== undefined && current.revision !== input.expectedRevision)
    throw new MessagingError('sender-block-stale');
  const unblocked: SenderBlock = {
    ...current,
    revision: current.revision + 1,
    unblockedAt: new Date().toISOString(),
  };
  db.prepare(
    "UPDATE messaging_sender_blocks SET revision = ?, body = ? WHERE bot_slug = ? AND fingerprint = ? AND actor_id = ? AND channel_id = ''",
  ).run(unblocked.revision, JSON.stringify(unblocked), botSlug, binding.fingerprint, input.actorId);
  return true;
}

function readStoredConversationBlock(
  db: DatabaseSync,
  botSlug: string,
  fingerprint: string,
  conversation: ConversationRef,
): ConversationSourceBlock | undefined {
  const row = db
    .prepare(
      'SELECT body FROM messaging_source_blocks WHERE bot_slug = ? AND fingerprint = ? AND conversation_kind = ? AND conversation_id = ?',
    )
    .get(botSlug, fingerprint, conversation.kind, conversation.id) as { body: string } | undefined;
  return row ? (JSON.parse(row.body) as ConversationSourceBlock) : undefined;
}

function ownerConversation(
  db: DatabaseSync,
  botSlug: string,
  fingerprint: string,
  conversationId: string,
): boolean {
  const bindings = senderBlockBindingIds(db, botSlug, fingerprint);
  if (!bindings.length) return false;
  const marks = bindings.map(() => '?').join(', ');
  return (
    db
      .prepare(
        `SELECT actor_id FROM messaging_pairings WHERE bot_slug = ? AND status = 'approved' AND binding_id IN (${marks}) AND json_extract(body, '$.conversationId') = ?`,
      )
      .all(botSlug, ...bindings, conversationId) as { actor_id: string }[]
  ).some((row) => ownerActor(db, botSlug, fingerprint, row.actor_id));
}

export function readConversationSourceBlock(
  db: DatabaseSync,
  botSlug: string,
  fingerprint: string,
  conversation: ConversationRef,
): ConversationSourceBlock | undefined {
  const block = readStoredConversationBlock(db, botSlug, fingerprint, conversation);
  return block && !block.unblockedAt ? block : undefined;
}

export function listConversationSourceBlocks(
  db: DatabaseSync,
  botSlug: string,
): ConversationSourceBlock[] {
  return (
    db
      .prepare(
        "SELECT body FROM messaging_source_blocks WHERE bot_slug = ? AND json_extract(body, '$.unblockedAt') IS NULL ORDER BY json_extract(body, '$.blockedAt') DESC",
      )
      .all(botSlug) as { body: string }[]
  ).map((row) => JSON.parse(row.body) as ConversationSourceBlock);
}

export function blockConversationSource(
  db: DatabaseSync,
  botSlug: string,
  input: { bindingId: string; conversation: ConversationRef; name?: string | undefined },
  by: ConversationSourceBlock['blockedBy'] = 'authenticated-web',
): ConversationSourceBlock {
  const binding = usableBinding(db, botSlug, input.bindingId);
  if (
    input.conversation.kind === 'dm' &&
    ownerConversation(db, botSlug, binding.fingerprint, input.conversation.id)
  )
    throw new MessagingError('sender-block-owner');
  const stored = readStoredConversationBlock(db, botSlug, binding.fingerprint, input.conversation);
  if (stored && !stored.unblockedAt) return stored;
  const block: ConversationSourceBlock = {
    botSlug,
    bindingId: binding.id,
    fingerprint: binding.fingerprint,
    conversation: { kind: input.conversation.kind, id: input.conversation.id },
    ...(input.name ? { name: input.name } : {}),
    revision: (stored?.revision ?? 0) + 1,
    blockedAt: new Date().toISOString(),
    blockedBy: by,
  };
  db.prepare(
    'INSERT OR REPLACE INTO messaging_source_blocks (bot_slug, fingerprint, conversation_kind, conversation_id, revision, body) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(
    botSlug,
    block.fingerprint,
    block.conversation.kind,
    block.conversation.id,
    block.revision,
    JSON.stringify(block),
  );
  return block;
}

export function unblockConversationSource(
  db: DatabaseSync,
  botSlug: string,
  input: {
    bindingId: string;
    conversation: ConversationRef;
    expectedRevision?: number | undefined;
  },
): boolean {
  const binding = readMessagingIdentity(db, input.bindingId);
  if (binding.botSlug !== botSlug) throw new MessagingError('sender-block-scope');
  const current = readConversationSourceBlock(db, botSlug, binding.fingerprint, input.conversation);
  if (!current) return false;
  if (input.expectedRevision !== undefined && current.revision !== input.expectedRevision)
    throw new MessagingError('sender-block-stale');
  const unblocked: ConversationSourceBlock = {
    ...current,
    revision: current.revision + 1,
    unblockedAt: new Date().toISOString(),
  };
  db.prepare(
    'UPDATE messaging_source_blocks SET revision = ?, body = ? WHERE bot_slug = ? AND fingerprint = ? AND conversation_kind = ? AND conversation_id = ?',
  ).run(
    unblocked.revision,
    JSON.stringify(unblocked),
    botSlug,
    binding.fingerprint,
    input.conversation.kind,
    input.conversation.id,
  );
  return true;
}

export type BotSourceBlockInput =
  | { action: 'list' }
  | { action: 'preview'; scope: 'sender' | 'conversation' }
  | { action: 'block'; scope: 'sender' | 'conversation'; targetName: string; app: string }
  | {
      action: 'unblock';
      blockId: string;
      targetName: string;
      expectedRevision?: number | undefined;
    };

export interface BotSourceBlockTarget {
  scope: 'sender' | 'conversation';
  name: string;
  conversationKind?: 'dm' | 'group';
  app: string;
}

export interface BotSourceBlockView extends BotSourceBlockTarget {
  blockId: string;
  revision: number;
  blockedAt: string;
  blockedBy: SourceBlocker;
}

export type BotSourceBlockResult =
  | { blocks: BotSourceBlockView[] }
  | { target: BotSourceBlockTarget }
  | { block: BotSourceBlockView }
  | { unblocked: boolean };

const blockKey = z.discriminatedUnion('scope', [
  z.object({ scope: z.literal('sender'), bindingId: z.string(), actorId: z.string() }).strict(),
  z
    .object({
      scope: z.literal('conversation'),
      bindingId: z.string(),
      conversation: z.object({ kind: z.enum(['dm', 'group']), id: z.string() }).strict(),
    })
    .strict(),
]);
type BlockKey = z.infer<typeof blockKey>;

function blockId(key: BlockKey): string {
  return Buffer.from(JSON.stringify(key)).toString('base64url');
}

function readBlockId(value: string): BlockKey {
  let decoded: unknown;
  try {
    decoded = JSON.parse(Buffer.from(value, 'base64url').toString());
  } catch {
    throw new MessagingError('sender-block-unknown');
  }
  const parsed = blockKey.safeParse(decoded);
  if (!parsed.success) throw new MessagingError('sender-block-unknown');
  return parsed.data;
}

function appName(db: DatabaseSync, bindingId: string): string {
  try {
    return readMessagingIdentity(db, bindingId).name;
  } catch {
    return bindingId;
  }
}

function senderView(db: DatabaseSync, block: SenderBlock): BotSourceBlockView {
  return {
    blockId: blockId({ scope: 'sender', bindingId: block.bindingId, actorId: block.actorId }),
    scope: 'sender',
    name: block.actorName ?? block.actorId,
    app: appName(db, block.bindingId),
    revision: block.revision,
    blockedAt: block.blockedAt,
    blockedBy: block.blockedBy,
  };
}

function conversationView(db: DatabaseSync, block: ConversationSourceBlock): BotSourceBlockView {
  return {
    blockId: blockId({
      scope: 'conversation',
      bindingId: block.bindingId,
      conversation: block.conversation,
    }),
    scope: 'conversation',
    name: block.name ?? block.conversation.id,
    conversationKind: block.conversation.kind,
    app: appName(db, block.bindingId),
    revision: block.revision,
    blockedAt: block.blockedAt,
    blockedBy: block.blockedBy,
  };
}

function storedView(db: DatabaseSync, botSlug: string, key: BlockKey) {
  const binding = readMessagingIdentity(db, key.bindingId);
  if (binding.botSlug !== botSlug) throw new MessagingError('sender-block-scope');
  if (key.scope === 'sender') {
    const block = readSenderBlock(db, botSlug, binding.fingerprint, key.actorId);
    return block && senderView(db, block);
  }
  const block = readConversationSourceBlock(db, botSlug, binding.fingerprint, key.conversation);
  return block && conversationView(db, block);
}

export function botSourceBlocks(
  db: DatabaseSync,
  botSlug: string,
  input: BotSourceBlockInput,
  source?: {
    fingerprint: string;
    actor: { kind: string; id: string; name?: string | undefined };
    conversation: ConversationRef;
    conversationName?: string;
  },
): BotSourceBlockResult {
  if (input.action === 'list')
    return {
      blocks: [
        ...listSenderBlocks(db, botSlug).map((block) => senderView(db, block)),
        ...listConversationSourceBlocks(db, botSlug).map((block) => conversationView(db, block)),
      ],
    };
  if (input.action === 'unblock') {
    const key = readBlockId(input.blockId);
    const current = storedView(db, botSlug, key);
    if (!current) return { unblocked: false };
    if (current.name !== input.targetName) throw new MessagingError('source-block-mismatch');
    return {
      unblocked:
        key.scope === 'sender'
          ? unblockSender(db, botSlug, { ...key, expectedRevision: input.expectedRevision })
          : unblockConversationSource(db, botSlug, {
              ...key,
              expectedRevision: input.expectedRevision,
            }),
    };
  }
  if (!source) throw new MessagingError('source-unavailable');
  const bindingId = senderBlockBindingIds(db, botSlug, source.fingerprint)[0];
  if (!bindingId) throw new MessagingError('sender-block-scope');
  const binding = usableBinding(db, botSlug, bindingId);
  const owner =
    source.actor.kind === 'user' && ownerActor(db, botSlug, source.fingerprint, source.actor.id);
  if (input.scope === 'sender' && source.actor.kind !== 'user')
    throw new MessagingError('sender-block-scope');
  if (owner && (input.scope === 'sender' || source.conversation.kind === 'dm'))
    throw new MessagingError('sender-block-owner');
  const actorName = source.actor.name?.slice(0, 200);
  const conversationName = source.conversationName?.slice(0, 200);
  const target: BotSourceBlockTarget =
    input.scope === 'sender'
      ? { scope: 'sender', name: actorName || source.actor.id, app: binding.name }
      : {
          scope: 'conversation',
          name: conversationName || source.conversation.id,
          conversationKind: source.conversation.kind,
          app: binding.name,
        };
  if (input.action === 'preview') return { target };
  if (input.targetName !== target.name || input.app !== target.app)
    throw new MessagingError('source-block-mismatch');
  if (input.scope === 'sender')
    return {
      block: senderView(
        db,
        blockSender(
          db,
          botSlug,
          { bindingId: binding.id, actorId: source.actor.id, actorName },
          undefined,
          'bot',
        ),
      ),
    };
  return {
    block: conversationView(
      db,
      blockConversationSource(
        db,
        botSlug,
        { bindingId: binding.id, conversation: source.conversation, name: conversationName },
        'bot',
      ),
    ),
  };
}
