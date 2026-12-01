import {
  pairingCapabilities,
  type PairingCapability,
} from '@botharness/host-protocol/external-roles';
import { randomBytes, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import type { OperationalDatabaseModulePort } from '../database/owner.js';
import { OperationalDatabaseError } from '../database/owner.js';
import { reachesOtherApps } from './contact-identity.js';
import { assertMessagingIdentity, readMessagingIdentity } from './identity.js';
import {
  MessagingError,
  type MessagingInboundEvent,
  type MessagingReplyRoute,
} from './provider.js';
import {
  canDelegateExternalRole,
  externalContactRoles,
  readExternalRoleForBot,
  chatSenderIdentity,
  platformPeople,
  effectivePairingPermissions,
  type PermissionChoices,
  type EffectivePermissions,
} from './permissions/index.js';

export {
  pairingCapabilities,
  type PairingCapability,
} from '@botharness/host-protocol/external-roles';
export const pairingReviewInput = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.enum(['approve', 'reapprove']),
      id: z.string().uuid(),
      expectedRevision: z.number().int().positive(),
      capabilities: z.array(z.enum(pairingCapabilities)).min(1).max(5).optional(),
      delegable: z.boolean().optional(),
      roleId: z.string().uuid().optional(),
      expectedRoleRevision: z.number().int().positive().optional(),
    })
    .strict()
    .refine((value) =>
      value.roleId
        ? value.capabilities === undefined &&
          value.delegable === undefined &&
          value.expectedRoleRevision !== undefined
        : value.kind === 'approve' &&
          value.capabilities !== undefined &&
          value.expectedRoleRevision === undefined,
    ),
  z
    .object({
      kind: z.enum(['reject', 'revoke']),
      id: z.string().uuid(),
      expectedRevision: z.number().int().positive(),
    })
    .strict(),
]);
export type PairingReviewInput = z.infer<typeof pairingReviewInput>;
export interface PairingRequest {
  id: string;
  reference: string;
  botSlug: string;
  bindingId: string;
  accountName: string;
  actorId: string;
  actorName?: string;
  conversationId: string;
  conversationKind?: 'dm' | 'group';
  status: 'pending' | 'approved' | 'rejected' | 'revoked' | 'expired' | 'unavailable';
  capabilities: PairingCapability[];
  delegableCapabilities?: PairingCapability[];
  createdAt: string;
  updatedAt?: string;
  expiresAt: string;
  reviewedAt?: string;
  revision: number;
  attempts: number;
  messageIds?: string[];
  origin?: MessagingInboundEvent['reply'];
  reviewedBy?: 'authenticated-web' | 'paired-reviewer';
  reviewerActorId?: string;
  privateReply?: MessagingInboundEvent['reply'];
  purpose?: 'management' | 'conversation';
  roleId?: string;
  roleRevision?: number;
  chatScope?: 'binding' | 'role';
  permissionExceptions?: PermissionChoices;
  effectivePermissions?: EffectivePermissions;
  reply?: MessagingInboundEvent['reply'];
  notifications?: {
    key: string;
    attempts: number;
    outcome: 'started' | 'accepted' | 'unconfirmed';
    receipt?: { messageId: string; conversationId: string };
  }[];
}
export type PendingPairingRequest = Pick<
  PairingRequest,
  | 'id'
  | 'reference'
  | 'botSlug'
  | 'bindingId'
  | 'accountName'
  | 'actorId'
  | 'actorName'
  | 'conversationId'
  | 'conversationKind'
  | 'createdAt'
  | 'expiresAt'
  | 'revision'
> & { status: 'pending'; platform: string; crossApp: boolean };
export interface PairingRequestsResult {
  requests: PendingPairingRequest[];
  count: number;
}
export interface PairingReviewResult {
  pairing: PairingRequest;
  otherBotSlugs: string[];
}
export interface BotPairing {
  request(
    bindingId: string,
    event: MessagingInboundEvent,
    purpose?: 'management' | 'conversation',
  ): PairingRequest;
  requests(botSlug: string): PendingPairingRequest[];
  reachesOtherApps(bindingId: string): boolean;
  list(botSlug: string): PairingRequest[];
  review(botSlug: string, input: PairingReviewInput, reviewer?: PairingReviewer): PairingRequest;
  observePrivate(bindingId: string, event: MessagingInboundEvent): void;
  notice(
    id: string,
    key: string,
    outcome?: 'accepted' | 'unconfirmed',
    receipt?: { messageId: string; conversationId: string },
  ): boolean;
  assert(
    botSlug: string,
    bindingId: string,
    actorId: string,
    capability: PairingCapability,
    pairingId?: string,
  ): PairingRequest;
}
export interface PairingReviewer {
  bindingId: string;
  actorId: string;
  approvalRoute?: true;
}
const attempted = (key: string) => !key.startsWith('route:') && !key.startsWith('private:');
export const pairingDefaults = Object.freeze({
  expiryMs: 10 * 60 * 1000,
  maxAttempts: 5,
  maxPendingPerBot: 25,
  maxPending: 200,
  maxApprovedPerBot: 100,
});

export function createBotPairing(
  database: OperationalDatabaseModulePort,
  isBotActive: (slug: string) => boolean,
  now = () => new Date(),
  onAuthorizationChanged?: (botSlug: string) => void,
): BotPairing {
  const transaction = <T>(
    operation: Parameters<OperationalDatabaseModulePort['transaction']>[0],
  ): T => {
    try {
      return database.transaction(operation, ['pairing']) as T;
    } catch (error) {
      if (error instanceof OperationalDatabaseError && error.cause instanceof MessagingError)
        throw error.cause;
      throw error;
    }
  };
  const read = (row: { body: string }): PairingRequest => JSON.parse(row.body) as PairingRequest;
  const current = (value: PairingRequest): PairingRequest => {
    if (value.status !== 'pending' && value.status !== 'approved') return value;
    if (value.status === 'pending' && Date.parse(value.expiresAt) <= now().getTime())
      return { ...value, status: 'expired' };
    try {
      const binding = database.read((db) => readMessagingIdentity(db, value.bindingId));
      if (binding.revokedAt || binding.botSlug !== value.botSlug)
        return { ...value, status: 'revoked' };
      if (!binding.enabled || !isBotActive(value.botSlug))
        return { ...value, status: 'unavailable' };
    } catch (error) {
      if (!(error instanceof MessagingError)) throw error;
      if (value.status === 'pending' || value.status === 'approved')
        return { ...value, status: 'revoked' };
    }
    if (value.status === 'approved' && value.purpose === 'conversation') {
      const role = database.read((db) => readExternalRoleForBot(db, value.botSlug, value.roleId));
      if (!role) return { ...value, status: 'unavailable', capabilities: [] };
      const effectivePermissions = database.read((db) =>
        effectivePairingPermissions(db, value.botSlug, value.bindingId, value.actorId),
      );
      return {
        ...value,
        capabilities: effectivePermissions.capabilities,
        effectivePermissions,
        roleRevision: role.revision,
      };
    }
    if (value.status === 'approved') {
      const effectivePermissions = database.read((db) =>
        effectivePairingPermissions(db, value.botSlug, value.bindingId, value.actorId),
      );
      return { ...value, capabilities: effectivePermissions.capabilities, effectivePermissions };
    }
    return value;
  };
  return {
    request(bindingId, event, purpose = 'management') {
      return transaction<PairingRequest>((db) => {
        const binding = assertMessagingIdentity(db, bindingId);
        if (
          !isBotActive(binding.botSlug) ||
          binding.platform !== event.channel ||
          binding.providerId !== `dsh-im/${event.channel}` ||
          !chatSenderIdentity(event) ||
          (purpose === 'management' && !platformPeople(event.channel)?.management) ||
          event.botId !== binding.accountRef ||
          event.fingerprint !== binding.fingerprint ||
          (purpose === 'management' && event.conversation.kind !== 'dm') ||
          (purpose === 'conversation' &&
            event.conversation.kind === 'group' &&
            !event.mentionedAccount) ||
          event.reply.actorId !== event.actor.id ||
          event.reply.conversationId !== event.conversation.id ||
          event.reply.messageId !== event.messageId ||
          event.actor.kind !== 'user' ||
          (event.channel === 'feishu' && !/^oc_[A-Za-z0-9]+$/.test(event.conversation.id)) ||
          (purpose === 'management' && (event.text.trim() !== '/pair' || event.attachments?.length))
        )
          throw new MessagingError('untrusted-pairing');
        const at = now().toISOString();
        const existing = db
          .prepare(
            "SELECT body FROM messaging_pairings WHERE binding_id = ? AND actor_id = ? AND purpose = ? AND status IN ('pending', 'approved')",
          )
          .get(bindingId, event.actor.id, purpose) as { body: string } | undefined;
        if (existing) {
          const value = read(existing);
          if (purpose === 'management' && value.conversationId !== event.conversation.id)
            throw new MessagingError('pairing-conversation-changed');
          if (value.status === 'approved' || value.messageIds?.includes(event.messageId))
            return current(value);
          if (Date.parse(value.expiresAt) > now().getTime()) {
            if (purpose === 'management' && value.conversationId !== event.conversation.id)
              throw new MessagingError('pairing-conversation-changed');
            if (value.attempts >= pairingDefaults.maxAttempts)
              throw new MessagingError('pairing-rate-limited');
            const next = {
              ...value,
              attempts: value.attempts + 1,
              updatedAt: at,
              messageIds: [...(value.messageIds ?? []), event.messageId],
            };
            db.prepare('UPDATE messaging_pairings SET body = ? WHERE id = ?').run(
              JSON.stringify(next),
              value.id,
            );
            return next;
          }
          db.prepare(
            "UPDATE messaging_pairings SET status = 'expired', body = json_set(body, '$.status', 'expired', '$.updatedAt', ?) WHERE id = ?",
          ).run(at, value.id);
        }
        db.prepare(
          "UPDATE messaging_pairings SET status = 'expired', body = json_set(body, '$.status', 'expired', '$.updatedAt', ?) WHERE status = 'pending' AND json_extract(body, '$.expiresAt') <= ?",
        ).run(at, at);
        const total = db
          .prepare("SELECT count(*) AS n FROM messaging_pairings WHERE status = 'pending'")
          .get() as { n: number };
        const local = db
          .prepare(
            "SELECT count(*) AS n FROM messaging_pairings WHERE status = 'pending' AND bot_slug = ?",
          )
          .get(binding.botSlug) as { n: number };
        if (total.n >= pairingDefaults.maxPending || local.n >= pairingDefaults.maxPendingPerBot)
          throw new MessagingError('pairing-capacity');
        const value: PairingRequest = {
          id: randomUUID(),
          reference: randomBytes(5).toString('hex').toUpperCase(),
          botSlug: binding.botSlug,
          bindingId,
          accountName: binding.name,
          actorId: event.actor.id,
          ...(event.actor.name ? { actorName: event.actor.name } : {}),
          conversationId: event.conversation.id,
          status: 'pending',
          capabilities: [],
          createdAt: at,
          updatedAt: at,
          expiresAt: new Date(now().getTime() + pairingDefaults.expiryMs).toISOString(),
          revision: 1,
          attempts: 1,
          messageIds: [event.messageId],
          origin: event.reply,
          ...(purpose === 'conversation'
            ? { purpose, reply: event.reply, conversationKind: event.conversation.kind }
            : {}),
        };
        db.prepare(
          'INSERT INTO messaging_pairings (id, bot_slug, binding_id, actor_id, status, body, purpose) VALUES (?, ?, ?, ?, ?, ?, ?)',
        ).run(
          value.id,
          value.botSlug,
          bindingId,
          value.actorId,
          value.status,
          JSON.stringify(value),
          purpose,
        );
        return value;
      });
    },
    requests(botSlug) {
      return database.read((db) =>
        db
          .prepare(`SELECT body FROM messaging_pairings
          WHERE bot_slug = ? AND purpose = 'conversation' AND status = 'pending'
          ORDER BY rowid DESC`)
          .all(botSlug)
          .map((row) => current(read({ body: String(row.body) })))
          .flatMap((request): PendingPairingRequest[] => {
            if (request.status !== 'pending') return [];
            const binding = readMessagingIdentity(db, request.bindingId);
            const {
              id,
              reference,
              botSlug,
              bindingId,
              accountName,
              actorId,
              actorName,
              conversationId,
              conversationKind,
              createdAt,
              expiresAt,
              revision,
              status,
            } = request;
            return [
              {
                id,
                reference,
                botSlug,
                bindingId,
                accountName,
                actorId,
                ...(actorName === undefined ? {} : { actorName }),
                conversationId,
                ...(conversationKind === undefined ? {} : { conversationKind }),
                createdAt,
                expiresAt,
                revision,
                status,
                platform: binding.platform,
                crossApp: reachesOtherApps(binding),
              },
            ];
          }),
      );
    },
    reachesOtherApps(bindingId) {
      return database.read((db) => reachesOtherApps(readMessagingIdentity(db, bindingId)));
    },
    list(botSlug) {
      return database
        .read((db) =>
          (
            db
              .prepare(
                "SELECT body FROM messaging_pairings WHERE bot_slug = ? AND status IN ('pending', 'approved') UNION ALL SELECT body FROM (SELECT body FROM messaging_pairings WHERE bot_slug = ? AND status NOT IN ('pending', 'approved') ORDER BY rowid DESC LIMIT 20)",
              )
              .all(botSlug, botSlug) as { body: string }[]
          ).map(read),
        )
        .map(current);
    },
    observePrivate(bindingId, event) {
      if (
        event.conversation.kind !== 'dm' ||
        event.channel !== 'feishu' ||
        !/^ou_[A-Za-z0-9]+$/.test(event.actor.id) ||
        event.reply.actorId !== event.actor.id ||
        event.reply.conversationId !== event.conversation.id ||
        event.reply.messageId !== event.messageId
      )
        return;
      transaction<void>((db) => {
        const binding = assertMessagingIdentity(db, bindingId);
        if (
          !isBotActive(binding.botSlug) ||
          binding.platform !== event.channel ||
          binding.accountRef !== event.botId ||
          binding.fingerprint !== event.fingerprint
        )
          return;
        const rows = db
          .prepare(
            "SELECT body FROM messaging_pairings WHERE binding_id = ? AND actor_id = ? AND status = 'approved'",
          )
          .all(bindingId, event.actor.id) as { body: string }[];
        for (const row of rows) {
          const value = read(row);
          db.prepare('UPDATE messaging_pairings SET body = ? WHERE id = ?').run(
            JSON.stringify({ ...value, privateReply: event.reply }),
            value.id,
          );
        }
      });
    },
    review(botSlug, raw, reviewer) {
      const input = pairingReviewInput.parse(raw);
      const approving = input.kind === 'approve' || input.kind === 'reapprove';
      const reviewed = transaction<PairingRequest>((db) => {
        const row = db
          .prepare('SELECT body FROM messaging_pairings WHERE id = ? AND bot_slug = ?')
          .get(input.id, botSlug) as { body: string } | undefined;
        if (!row) throw new MessagingError('pairing-unavailable');
        const stored = read(row);
        const value = current(stored);
        if (
          value.revision !== input.expectedRevision ||
          (input.kind === 'revoke'
            ? stored.status !== 'approved'
            : input.kind === 'reapprove'
              ? value.status !== 'approved' || value.purpose !== 'conversation'
              : value.status !== 'pending')
        )
          throw new MessagingError('pairing-stale');
        if (reviewer) {
          const permissions = effectivePairingPermissions(
            db,
            botSlug,
            reviewer.bindingId,
            reviewer.actorId,
          );
          if (
            value.purpose !== 'conversation' ||
            value.bindingId !== reviewer.bindingId ||
            (reviewer.approvalRoute && !approvalRouteHolder(db, botSlug, reviewer)) ||
            input.kind === 'revoke' ||
            input.kind === 'reapprove' ||
            !permissions.capabilities.includes('review-pairing')
          )
            throw new MessagingError('pairing-unauthorized');
          if (input.kind === 'approve') {
            const role = readExternalRoleForBot(db, botSlug, input.roleId);
            if (
              !role ||
              !canDelegateExternalRole(role, botSlug, permissions.delegableCapabilities ?? [])
            )
              throw new MessagingError('pairing-delegation-denied');
          }
        }
        if (approving) {
          if (value.purpose === 'conversation') {
            const role = readExternalRoleForBot(db, botSlug, input.roleId);
            if (
              !role ||
              role.revision !== input.expectedRoleRevision ||
              input.capabilities !== undefined
            )
              throw new MessagingError('role-stale');
          } else if (!input.capabilities || input.roleId) throw new MessagingError('pairing-stale');
          const approved = db
            .prepare(
              "SELECT count(*) AS n FROM messaging_pairings AS p JOIN messaging_bindings AS b ON b.id = p.binding_id WHERE p.bot_slug = ? AND p.status = 'approved' AND b.revoked_at IS NULL",
            )
            .get(botSlug) as { n: number };
          if (input.kind === 'approve' && approved.n >= pairingDefaults.maxApprovedPerBot)
            throw new MessagingError('pairing-capacity');
        }
        const reviewedAt = now().toISOString();
        const next: PairingRequest = {
          ...stored,
          status: approving ? 'approved' : input.kind === 'revoke' ? 'revoked' : 'rejected',
          capabilities: approving && input.capabilities ? [...new Set(input.capabilities)] : [],
          ...(approving && input.roleId
            ? { roleId: input.roleId, roleRevision: input.expectedRoleRevision! }
            : {}),
          revision: value.revision + 1,
          reviewedAt,
          updatedAt: reviewedAt,
          reviewedBy: reviewer ? 'paired-reviewer' : 'authenticated-web',
          ...(reviewer ? { reviewerActorId: reviewer.actorId } : {}),
        };
        if (!reviewer) delete next.reviewerActorId;
        if (approving && value.purpose === 'conversation')
          next.chatScope = reviewer ? 'binding' : 'role';
        if (approving && input.delegable && input.capabilities)
          next.delegableCapabilities = next.capabilities;
        else delete next.delegableCapabilities;
        db.prepare('UPDATE messaging_pairings SET status = ?, body = ? WHERE id = ?').run(
          next.status,
          JSON.stringify(next),
          next.id,
        );
        if (input.kind === 'revoke' && value.purpose === 'conversation') {
          const binding = readMessagingIdentity(db, value.bindingId);
          db.prepare(`UPDATE inbox_admissions SET attempt_state = 'handled', ignored_at = ?, handled_at = ?, wake_count = NULL, wake_interval_ms = NULL
            WHERE bot_slug = ? AND attempt_state IN ('pending', 'retryable') AND source_event_id IN
            (SELECT source_event_id FROM source_events WHERE source_kind = 'bridge-message'
              AND json_extract(payload_json, '$.external.event.botId') = ?
              AND json_extract(payload_json, '$.external.event.fingerprint') = ?
              AND json_extract(payload_json, '$.external.event.actor.id') = ?)`).run(
            reviewedAt,
            reviewedAt,
            botSlug,
            binding.accountRef,
            binding.fingerprint,
            value.actorId,
          );
        }
        return next;
      });
      onAuthorizationChanged?.(botSlug);
      return reviewed;
    },
    notice(id, key, outcome, receipt) {
      return transaction<boolean>((db) => {
        const row = db.prepare('SELECT body FROM messaging_pairings WHERE id = ?').get(id) as
          | { body: string }
          | undefined;
        if (!row) return false;
        const value = read(row);
        const notifications = value.notifications ?? [];
        const previous = notifications.find((item) => item.key === key);
        if (!outcome && previous) return false;
        if (
          !previous &&
          attempted(key) &&
          notifications.filter((item) => attempted(item.key)).length >=
            pairingDefaults.maxAttempts + 1
        )
          return false;
        if (outcome && !previous) return false;
        const next = {
          ...value,
          notifications: previous
            ? notifications.map((item) =>
                item.key === key
                  ? { ...item, outcome: outcome!, ...(receipt ? { receipt } : {}) }
                  : item,
              )
            : [...notifications, { key, attempts: 1, outcome: 'started' as const }],
        };
        db.prepare('UPDATE messaging_pairings SET body = ? WHERE id = ?').run(
          JSON.stringify(next),
          id,
        );
        return true;
      });
    },
    assert(botSlug, bindingId, actorId, capability, pairingId) {
      if (pairingId === undefined) {
        const shared = database.read((db) => {
          const rows = (
            db
              .prepare(
                "SELECT body FROM messaging_pairings WHERE bot_slug = ? AND binding_id = ? AND actor_id = ? AND status = 'approved'",
              )
              .all(botSlug, bindingId, actorId) as { body: string }[]
          )
            .map((item) => current(read(item)))
            .filter((item) => item.status === 'approved')
            .sort(
              (a, b) => Number(a.purpose === 'conversation') - Number(b.purpose === 'conversation'),
            );
          const permissions = effectivePairingPermissions(db, botSlug, bindingId, actorId);
          if (!permissions.capabilities.includes(capability)) return undefined;
          if (rows[0]) return rows[0];
          const binding = readMessagingIdentity(db, bindingId);
          const grant = externalContactRoles(db, binding, actorId, undefined).find(({ role }) =>
            role.capabilities.includes(capability),
          );
          return (
            grant && {
              ...grant.pairing,
              capabilities: permissions.capabilities,
              effectivePermissions: permissions,
              roleRevision: grant.role.revision,
            }
          );
        });
        if (!shared) throw new MessagingError('pairing-unauthorized');
        return shared;
      }
      const row = database.read((db) =>
        db
          .prepare(
            "SELECT body FROM messaging_pairings WHERE bot_slug = ? AND binding_id = ? AND actor_id = ? AND status = 'approved' AND ((? IS NULL AND purpose = 'management') OR id = ?)",
          )
          .get(botSlug, bindingId, actorId, pairingId ?? null, pairingId ?? null),
      ) as { body: string } | undefined;
      if (!row) throw new MessagingError('pairing-unauthorized');
      const value = current(read(row));
      if (value.status !== 'approved' || !value.capabilities.includes(capability))
        throw new MessagingError('pairing-unauthorized');
      return value;
    },
  };
}

function approvalRouteHolder(db: DatabaseSync, botSlug: string, reviewer: PairingReviewer) {
  const route = db
    .prepare('SELECT body FROM messaging_approval_routes WHERE bot_slug = ?')
    .get(botSlug) as { body: string | null } | undefined;
  const pairingId = route?.body
    ? (JSON.parse(route.body) as { pairingId?: string }).pairingId
    : undefined;
  if (!pairingId) return false;
  const row = db
    .prepare(
      "SELECT body FROM messaging_pairings WHERE id = ? AND bot_slug = ? AND status = 'approved'",
    )
    .get(pairingId, botSlug) as { body: string } | undefined;
  if (!row) return false;
  const paired = JSON.parse(row.body) as PairingRequest;
  return paired.bindingId === reviewer.bindingId && paired.actorId === reviewer.actorId;
}

export function pairedRoute(
  pairing: Pick<PairingRequest, 'origin' | 'messageIds' | 'conversationId' | 'actorId'>,
): MessagingReplyRoute | undefined {
  if (pairing.origin) return pairing.origin;
  const messageId = pairing.messageIds?.[0];
  return messageId
    ? { messageId, conversationId: pairing.conversationId, actorId: pairing.actorId }
    : undefined;
}
