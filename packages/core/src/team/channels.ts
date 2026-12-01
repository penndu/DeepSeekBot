import type { RoleChannelLink, RoleChannelsView } from '@botharness/host-protocol/team-roles';
import { channelActionRoleIds } from './host-permissions.js';
import {
  CHANNEL_APPROVAL_ACTIONS,
  CHANNEL_ACTIONS,
  channelApprovalPolicy,
} from '@botharness/host-protocol/channel-policy';
import {
  allowsChannelAction,
  allowsGroupAction,
  requireChannelAccess,
  type ChannelAccessFacts,
} from '../team-policy/channel-access.js';
import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import type { OperationalDatabaseModulePort } from '../database/owner.js';
import { humanContext, type HumanContext } from '../humans/context.js';
import { recordAdmission } from '../humans/call-admission.js';
import type { ChannelStore } from '../channels/store.js';
import type { TeamRoles } from './roles.js';
import { TeamError } from '../team-policy/error.js';
import { OperationalDatabaseError } from '../database/owner-errors.js';
import { PrivateAudit } from './audit.js';
import { privateChannelRecipients, type TeamPrivateContent } from './private-content.js';
import {
  channelPolicySchema,
  channelBotDmEligibleSql,
  channelRoleEligibleSql,
  channelRoleMembershipEntrySql,
  channelRoleMembershipExitSql,
  channelVisibilitySchema,
  type ChannelAction,
  type ChannelPolicy,
  type ChannelVisibility,
} from '../team-policy/channel-contract.js';

const settingsSchema = z.object({
  owner: z.string().nullable(),
  visibility: z.string().transform((v) => channelVisibilitySchema.parse(JSON.parse(v))),
  policy: z.string().transform((v) => channelPolicySchema.parse(JSON.parse(v))),
});
const policyRevision = (policy: ChannelPolicy): string =>
  createHash('sha256')
    .update(JSON.stringify(channelPolicySchema.parse(policy)))
    .digest('hex');

function approvalRules(policy: ChannelPolicy): string {
  return JSON.stringify(
    CHANNEL_APPROVAL_ACTIONS.map((key) => [
      policy.everyone[key],
      policy.overrides
        .flatMap(({ roleId, actions }) =>
          actions[key] === 'allow' || actions[key] === 'deny' ? [[roleId, actions[key]]] : [],
        )
        .sort(([left], [right]) => (left ?? '').localeCompare(right ?? '')),
    ]),
  );
}

function keepApprovalRules(proposed: ChannelPolicy, previous: ChannelPolicy): ChannelPolicy {
  const overrides = new Map(proposed.overrides.map(({ roleId, actions }) => [roleId, actions]));
  for (const { roleId, actions } of previous.overrides) {
    const { seeApprovals, decideApprovals } = actions;
    if (seeApprovals === undefined && decideApprovals === undefined) continue;
    overrides.set(roleId, {
      ...overrides.get(roleId),
      ...(seeApprovals === undefined ? {} : { seeApprovals }),
      ...(decideApprovals === undefined ? {} : { decideApprovals }),
    });
  }
  return {
    ...proposed,
    everyone: {
      ...proposed.everyone,
      seeApprovals: previous.everyone.seeApprovals,
      decideApprovals: previous.everyone.decideApprovals,
    },
    overrides: Array.from(overrides, ([roleId, actions]) => ({ roleId, actions })),
  };
}

export class TeamChannels {
  private readonly botsRemoved = new Set<(channelId: string, bots: ReadonlySet<string>) => void>();
  constructor(
    private readonly db: OperationalDatabaseModulePort,
    private readonly channels: ChannelStore,
    private readonly roles: TeamRoles,
    private readonly changed: (revoke?: boolean | ReadonlySet<string>) => void,
    private readonly connectedMembers: () => ReadonlySet<string>,
    private readonly recordPrivateOpen: TeamPrivateContent['recordOpen'],
  ) {}

  private active(human: HumanContext): boolean {
    return !!this.db.read((db) =>
      db
        .prepare("SELECT 1 FROM humans WHERE human_id = ? AND status = 'active'")
        .get(human.humanId),
    );
  }
  private settings(channelId: string) {
    const row = this.db.read((db) =>
      db
        .prepare(
          `SELECT owner_human_id AS owner, visibility_json AS visibility, permission_table_json AS policy FROM channel_records WHERE channel_id = ? AND json_extract(record_json, '$.type') = 'group' AND json_extract(record_json, '$.deletedAt') IS NULL`,
        )
        .get(channelId),
    );
    if (!row) throw new TeamError('channel-not-found');
    return settingsSchema.parse(row);
  }
  private joined(human: HumanContext, channelId: string): boolean {
    return !!this.db.read((db) =>
      db
        .prepare(
          'SELECT 1 FROM channel_human_members WHERE channel_id = ? AND human_id = ? AND left_at IS NULL',
        )
        .get(channelId, human.humanId),
    );
  }
  private audience(joinedOnly: boolean, includeDeleted = false): string {
    return `h.status = 'active' ${includeDeleted ? '' : "AND json_extract(c.record_json, '$.deletedAt') IS NULL"} AND (
      (json_extract(c.record_json, '$.type') = 'dm' AND (
        (json_extract(c.record_json, '$.humanParticipants') IS NOT NULL AND EXISTS(SELECT 1 FROM json_each(c.record_json, '$.humanParticipants') p WHERE p.value = h.human_id))
        OR (json_extract(c.record_json, '$.humanParticipants') IS NULL AND ${channelBotDmEligibleSql('c', 'h.human_id')})))
      OR (json_extract(c.record_json, '$.type') = 'group'
        AND (m.human_id IS NOT NULL ${joinedOnly ? '' : "OR json_extract(c.visibility_json, '$.kind') IN ('public','roles')"})
        AND ${channelRoleEligibleSql('c', 'h.human_id')}))`;
  }
  private accessQuery(joinedOnly: boolean, includeDeleted = false): string {
    return `SELECT c.channel_id FROM channel_records c CROSS JOIN team_settings s JOIN humans h ON h.human_id = ?
      LEFT JOIN channel_human_members m ON m.channel_id = c.channel_id AND m.human_id = h.human_id AND m.left_at IS NULL
      WHERE ${this.audience(joinedOnly, includeDeleted)}`;
  }
  visibleIds(human: HumanContext, joinedOnly = true): Set<string> {
    return new Set(
      z
        .array(z.object({ channel_id: z.string() }))
        .parse(this.db.read((db) => db.prepare(this.accessQuery(joinedOnly)).all(human.humanId)))
        .map((row) => row.channel_id),
    );
  }
  roleChannels(human: HumanContext, roleId: string): RoleChannelsView {
    this.roles.botScopeTarget(human, roleId);
    const rows = this.db.read((db) =>
      z
        .array(
          z.object({
            channelId: z.string(),
            name: z.string(),
            autoJoin: z.coerce.boolean(),
            override: z.coerce.boolean(),
          }),
        )
        .parse(
          db
            .prepare(`
        SELECT c.channel_id AS channelId, json_extract(c.record_json, '$.name') AS name,
          (json_extract(c.visibility_json, '$.kind') = 'public' OR (
            json_extract(c.visibility_json, '$.kind') = 'roles' AND EXISTS (
              SELECT 1 FROM json_each(c.visibility_json, '$.roleIds') WHERE value = ?
            )
          )) AS autoJoin,
          EXISTS (
            SELECT 1 FROM json_each(c.permission_table_json, '$.overrides')
            WHERE json_extract(value, '$.roleId') = ?
          ) AS override
        FROM channel_records c
        WHERE c.channel_id IN (${this.accessQuery(false)})
          AND json_extract(c.record_json, '$.type') = 'group'
        ORDER BY c.channel_id
      `)
            .all(roleId, roleId, human.humanId),
        ),
    );
    const link = ({ channelId, name }: (typeof rows)[number]): RoleChannelLink => ({
      channelId,
      name,
      tab: 'permissions',
    });
    return {
      roleId,
      autoJoin: rows.filter((row) => row.autoJoin).map(link),
      overrides: rows.filter((row) => row.override).map(link),
      privateChannelsRequireInvitation: true,
    };
  }

  canKnow(human: HumanContext, channelId: string): boolean {
    return !!this.db.read((db) =>
      db
        .prepare(`${this.accessQuery(true, true)} AND c.channel_id = ?`)
        .get(human.humanId, channelId),
    );
  }
  canRead(human: HumanContext, channelId: string, joinedOnly = false): boolean {
    return !!this.db.read((db) =>
      db
        .prepare(`${this.accessQuery(joinedOnly)} AND c.channel_id = ?`)
        .get(human.humanId, channelId),
    );
  }
  accessRemoved(human: HumanContext, channelId: string): boolean {
    if (this.canRead(human, channelId)) return false;
    return !!this.db.read((db) =>
      db
        .prepare(
          `SELECT 1 FROM channel_records c JOIN channel_human_members m ON m.channel_id = c.channel_id
            WHERE c.channel_id = ? AND m.human_id = ? AND m.left_at IS NOT NULL
              AND json_extract(c.record_json, '$.type') = 'group'
              AND json_extract(c.record_json, '$.deletedAt') IS NULL`,
        )
        .get(channelId, human.humanId),
    );
  }
  role(human: HumanContext, channelId: string): 'owner' | 'admin' | 'member' {
    return this.roleForOwner(human, channelId, this.settings(channelId).owner);
  }
  private roleForOwner(human: HumanContext, channelId: string, owner: string | null) {
    if (owner === human.humanId) return 'owner';
    return this.db.read((db) =>
      db
        .prepare('SELECT 1 FROM channel_admins WHERE channel_id = ? AND human_id = ?')
        .get(channelId, human.humanId),
    )
      ? 'admin'
      : 'member';
  }
  requireManage(human: HumanContext, channelId: string): void {
    requireChannelAccess('manage', this.accessFacts(human, channelId));
    recordAdmission(human, `channel:manage:${channelId}`, () =>
      this.requireManage(human, channelId),
    );
  }
  canManageBotSettings(human: HumanContext, channelId: string): boolean {
    if (!this.active(human)) return false;
    const { owner, visibility } = this.settings(channelId);
    return (
      (visibility.kind !== 'private' &&
        this.roles.permissions(human).includes('channels.manageAll')) ||
      (this.canRead(human, channelId, true) &&
        this.roleForOwner(human, channelId, owner) !== 'member')
    );
  }
  requirePolicy(human: HumanContext, channelId: string, key: ChannelAction): void {
    requireChannelAccess(key, this.accessFacts(human, channelId));
    recordAdmission(human, `channel:${key}:${channelId}`, () =>
      this.requirePolicy(human, channelId, key),
    );
  }
  allowsAction(human: HumanContext, channelId: string, key: ChannelAction): boolean {
    return allowsChannelAction(key, this.accessFacts(human, channelId));
  }
  usesChannelApprovalPolicy(channelId: string): boolean {
    return channelApprovalPolicy(this.settings(channelId).policy.approvalMode).mode === 'channel';
  }
  private accessFacts(human: HumanContext, channelId: string): ChannelAccessFacts {
    return {
      active: () => this.active(human),
      joined: () => this.canRead(human, channelId, true),
      group: () => this.channels.get(channelId)?.type === 'group',
      settings: () => this.settings(channelId),
      role: (owner) => this.roleForOwner(human, channelId, owner),
      managesAll: () => this.roles.permissions(human).includes('channels.manageAll'),
      hostOwner: () => this.roles.isOwner(human),
      roleIds: () => channelActionRoleIds(this.db, human.humanId),
    };
  }
  memberCandidates(human: HumanContext, channelId: string, query: string) {
    this.requirePolicy(human, channelId, 'addMembers');
    const found = this.searchMemberCandidates(channelId, null, query);
    const candidates =
      found.some(({ removed }) => removed) && !this.canManage(human, channelId)
        ? this.searchMemberCandidates(channelId, null, query, false)
        : found;
    return candidates.map(({ removed: _removed, ...candidate }) => candidate);
  }
  createMemberCandidates(human: HumanContext, query: string) {
    this.roles.require(human, 'channels.create');
    return this.searchMemberCandidates(null, human.humanId, query).map(
      ({ removed: _removed, ...candidate }) => candidate,
    );
  }
  private searchMemberCandidates(
    channelId: string | null,
    excludeHumanId: string | null,
    query: string,
    withRemoved = true,
  ) {
    return z
      .array(
        z.object({
          humanId: z.string(),
          displayName: z.string(),
          username: z.string().nullable(),
          removed: z.number().transform(Boolean),
        }),
      )
      .parse(
        this.db.read((db) =>
          db
            .prepare(`SELECT h.human_id AS humanId, h.display_name AS displayName, c.username,
          EXISTS (SELECT 1 FROM channel_human_members r WHERE r.channel_id = ? AND r.human_id = h.human_id
            AND r.removed_at IS NOT NULL) AS removed
        FROM humans h LEFT JOIN member_credentials c ON c.human_id = h.human_id
        WHERE h.status = 'active' AND h.human_id IS NOT ?
          AND NOT EXISTS (SELECT 1 FROM channel_human_members m WHERE m.channel_id = ? AND m.human_id = h.human_id
            AND (m.left_at IS NULL OR (m.removed_at IS NOT NULL AND ? = 0)))
          AND (instr(lower(h.display_name), lower(?)) > 0 OR instr(lower(COALESCE(c.username, '')), lower(?)) > 0)
        ORDER BY h.display_name, h.human_id LIMIT 100`)
            .all(channelId, excludeHumanId, channelId, Number(withRemoved), query, query),
        ),
      );
  }
  view(human: HumanContext, channelId: string) {
    if (!this.canRead(human, channelId)) throw new TeamError('channel-not-found');
    const settings = this.settings(channelId);
    const admins = z
      .array(z.object({ humanId: z.string(), displayName: z.string() }))
      .parse(
        this.db.read((db) =>
          db
            .prepare(
              `SELECT h.human_id AS humanId, h.display_name AS displayName FROM channel_admins a JOIN humans h USING(human_id) WHERE a.channel_id = ? ORDER BY h.human_id`,
            )
            .all(channelId),
        ),
      );
    const access = this.accessFacts(human, channelId);
    const approvalPolicy = channelApprovalPolicy(settings.policy.approvalMode);
    return {
      role: this.roleForOwner(human, channelId, settings.owner),
      policy: { ...settings.policy, approvalMode: approvalPolicy.mode },
      approvalPolicy,
      canPost: allowsGroupAction('post', access, settings),
      canEditDetails: allowsGroupAction('editDetails', access, settings),
      canManageApprovals: this.canManageBotSettings(human, channelId),
      policyRevision: policyRevision(settings.policy),
      visibility: settings.visibility,
      admins,
    };
  }
  visibilitySet(human: HumanContext, channelId: string, visibility: ChannelVisibility): null {
    this.requireManage(human, channelId);
    if (visibility.kind === 'roles')
      for (const roleId of visibility.roleIds) {
        if (
          !this.db.read((db) =>
            db.prepare('SELECT 1 FROM host_roles WHERE role_id = ?').get(roleId),
          )
        )
          throw new TeamError('role-not-found');
      }
    if (JSON.stringify(this.settings(channelId).visibility) === JSON.stringify(visibility))
      return null;
    this.db.transaction(
      (db) => {
        db.prepare(
          'UPDATE channel_records SET visibility_json = ?, public = ? WHERE channel_id = ?',
        ).run(JSON.stringify(visibility), Number(visibility.kind === 'public'), channelId);
        const at = new Date().toISOString();
        db.prepare(channelRoleMembershipExitSql('channel')).run(at, channelId);
        db.prepare(channelRoleMembershipEntrySql('channel')).run(at, channelId);
      },
      ['channels', 'team'],
    );
    this.changed(visibility.kind !== 'public');
    if (visibility.kind === 'public') this.channels.publishRecordChanged?.();
    return null;
  }
  private memberId(reference: string): string {
    const row = this.db.read((db) =>
      db
        .prepare(`SELECT human_id FROM (
      SELECT human_id, 0 AS priority FROM humans WHERE human_id = ?
      UNION ALL SELECT human_id, 1 AS priority FROM member_credentials WHERE username = ?
      ) ORDER BY priority LIMIT 1`)
        .get(reference, reference.toLowerCase()),
    );
    if (!row) throw new TeamError('member-not-found');
    return z.object({ human_id: z.string() }).parse(row).human_id;
  }
  adminsSet(human: HumanContext, channelId: string, references: string[]): null {
    this.settings(channelId);
    if (!this.canRead(human, channelId, true)) throw new TeamError('channel-not-found');
    if (!this.active(human) || this.role(human, channelId) !== 'owner')
      throw new TeamError('permission-required', undefined, { permission: 'owner' });
    const humanIds = references.map((reference) => this.memberId(reference));
    const ceiling = new Set(this.roles.permissions(human));
    const previous = z
      .array(z.object({ human_id: z.string() }))
      .parse(
        this.db.read((db) =>
          db.prepare('SELECT human_id FROM channel_admins WHERE channel_id = ?').all(channelId),
        ),
      );
    for (const id of humanIds) {
      if (!this.active(humanContext(id)) || !this.joined(humanContext(id), channelId))
        throw new TeamError('member-not-found');
    }
    for (const id of new Set([...humanIds, ...previous.map((row) => row.human_id)])) {
      if (
        !this.roles.isOwner(human) &&
        (this.roles.isOwner(humanContext(id)) ||
          this.roles.permissions(humanContext(id)).some((permission) => !ceiling.has(permission)))
      )
        throw new TeamError('permission-required');
    }
    this.db.transaction(
      (db) => {
        db.prepare('DELETE FROM channel_admins WHERE channel_id = ?').run(channelId);
        for (const id of new Set(humanIds))
          if (id !== human.humanId)
            db.prepare('INSERT INTO channel_admins VALUES (?, ?)').run(channelId, id);
      },
      ['channels', 'team'],
    );
    this.changed(true);
    return null;
  }
  policySet(
    human: HumanContext,
    channelId: string,
    proposed: ChannelPolicy,
    expectedRevision?: string,
    hasApprovalRules = true,
  ): null {
    this.requireManage(human, channelId);
    const outcome = this.db.transaction(
      (db) => {
        const settings = this.settings(channelId);
        const previous = settings.policy;
        if (expectedRevision !== undefined && expectedRevision !== policyRevision(previous))
          return 'stale';
        const policy = hasApprovalRules ? proposed : keepApprovalRules(proposed, previous);
        if (!channelPolicySchema.safeParse(policy).success) return 'invalid';
        const rulesChanged = approvalRules(previous) !== approvalRules(policy);
        const mode = channelApprovalPolicy(previous.approvalMode).mode;
        const enabled = mode === 'legacy' && policy.approvalMode === 'channel';
        if ((rulesChanged || enabled) && !this.canManageBotSettings(human, channelId))
          return 'denied';
        const approvalMode = rulesChanged || enabled ? 'channel' : previous.approvalMode;
        const next = { ...settings, policy: { ...policy, approvalMode } };
        const gatesToolHistory = mode === 'legacy' && approvalMode === 'channel';
        const affected = new Set<string>();
        for (const id of this.connectedMembers()) {
          if (id === human.humanId) continue;
          const member = humanContext(id);
          if (!this.canRead(member, channelId, true)) continue;
          const access = this.accessFacts(member, channelId);
          if (
            CHANNEL_ACTIONS.some(
              (action) =>
                !allowsGroupAction(action, access, next, true) &&
                (allowsGroupAction(action, access, settings, true) ||
                  (action === 'seeApprovals' && gatesToolHistory)),
            )
          )
            affected.add(id);
        }
        db.prepare('UPDATE channel_records SET permission_table_json = ? WHERE channel_id = ?').run(
          JSON.stringify(next.policy),
          channelId,
        );
        return affected;
      },
      ['channels', 'team'],
    );
    if (outcome === 'stale') throw new TeamError('stale-channel-policy');
    if (outcome === 'denied') throw new TeamError('permission-required');
    if (outcome === 'invalid') throw new TeamError('invalid-input');
    this.changed(outcome);
    return null;
  }
  canAuditSelfJoin(human: HumanContext, channelId: string): boolean {
    return (
      human.caller !== 'bot' &&
      this.roles.isOwner(human) &&
      this.active(human) &&
      this.settings(channelId).visibility.kind === 'private' &&
      !this.joined(human, channelId)
    );
  }

  addMember(
    human: HumanContext,
    channelId: string,
    reference: string | { humanId: string; operationKey?: string },
  ): null {
    const auditSelfJoin = this.canAuditSelfJoin(human, channelId);
    if (!auditSelfJoin) this.requirePolicy(human, channelId, 'addMembers');
    const humanId = typeof reference === 'string' ? this.memberId(reference) : reference.humanId;
    if (auditSelfJoin && humanId !== human.humanId) throw new TeamError('channel-not-found');
    const operationKey = typeof reference === 'string' ? undefined : reference.operationKey;
    this.requireActiveMember(humanId);
    const join = (db: DatabaseSync): 'applied' | 'joined' | 'ended' | 'key-conflict' => {
      let alreadyJoined = false;
      if (operationKey !== undefined) {
        const previous = db
          .prepare(
            'SELECT channel_id, target_human_id FROM channel_human_add_receipts WHERE actor_human_id = ? AND operation_key = ?',
          )
          .get(human.humanId, operationKey);
        alreadyJoined =
          db
            .prepare(
              'SELECT 1 FROM channel_human_members WHERE channel_id = ? AND human_id = ? AND left_at IS NULL',
            )
            .get(channelId, humanId) !== undefined;
        if (previous) {
          if (previous.channel_id !== channelId || previous.target_human_id !== humanId)
            return 'key-conflict';
          return alreadyJoined ? 'joined' : 'ended';
        }
      }
      if (!alreadyJoined) {
        if (!auditSelfJoin && this.removed(db, channelId, humanId))
          this.requireManage(human, channelId);
        this.writeMember(db, channelId, humanId, new Date().toISOString());
      }
      if (operationKey !== undefined)
        db.prepare(
          'INSERT INTO channel_human_add_receipts (actor_human_id, operation_key, channel_id, target_human_id) VALUES (?, ?, ?, ?)',
        ).run(human.humanId, operationKey, channelId, humanId);
      return alreadyJoined ? 'joined' : 'applied';
    };
    let outcome: ReturnType<typeof join> | undefined;
    if (auditSelfJoin) {
      const channel = this.channels.get(channelId);
      if (!channel) throw new TeamError('channel-not-found');
      this.recordPrivateOpen(
        human,
        {
          kind: 'channel',
          objectId: channelId,
          name: channel.name,
          ownerHumanIds: this.db.read((db) =>
            privateChannelRecipients(db, channelId, this.settings(channelId).owner),
          ),
        },
        undefined,
        (db) => {
          outcome = join(db);
          return outcome === 'applied';
        },
      );
    } else {
      try {
        outcome = this.db.transaction(join, ['channels', 'team']);
      } catch (error) {
        if (error instanceof OperationalDatabaseError && error.cause instanceof TeamError)
          throw this.removedRefusal(error.cause);
        throw error;
      }
    }
    if (outcome === 'key-conflict') throw new TeamError('operation-key-conflict');
    if (outcome === 'ended') throw new TeamError('channel-membership-ended');
    if (outcome === 'applied') this.changed();
    return null;
  }
  addInitialMembers(
    db: DatabaseSync,
    human: HumanContext,
    channelId: string,
    humanIds: readonly string[],
    joinedAt: string,
  ): (() => void) | undefined {
    this.roles.require(human, 'channels.create');
    this.requirePolicy(human, channelId, 'addMembers');
    for (const humanId of humanIds) {
      this.requireActiveMember(humanId);
      this.writeMember(db, channelId, humanId, joinedAt);
    }
    return humanIds.some((humanId) => humanId !== human.humanId) ? () => this.changed() : undefined;
  }
  private requireActiveMember(humanId: string): void {
    if (!this.active(humanContext(humanId))) throw new TeamError('member-not-found');
  }
  private writeMember(
    db: DatabaseSync,
    channelId: string,
    humanId: string,
    joinedAt: string,
  ): void {
    db.prepare(
      `INSERT INTO channel_human_members(channel_id,human_id,display_name,visible_from_revision,joined_at) SELECT ?,human_id,display_name,1,? FROM humans WHERE human_id = ? ON CONFLICT(channel_id,human_id) DO UPDATE SET left_at = NULL, removed_at = NULL, membership_basis = 'invited'`,
    ).run(channelId, joinedAt, humanId);
  }
  onBotsRemoved(listener: (channelId: string, bots: ReadonlySet<string>) => void): () => void {
    this.botsRemoved.add(listener);
    return () => {
      this.botsRemoved.delete(listener);
    };
  }
  private canManage(human: HumanContext, channelId: string): boolean {
    try {
      this.requireManage(human, channelId);
      return true;
    } catch (error) {
      if (error instanceof TeamError) return false;
      throw error;
    }
  }
  private removed(db: DatabaseSync, channelId: string, humanId: string): boolean {
    return (
      db
        .prepare(
          'SELECT 1 FROM channel_human_members WHERE channel_id = ? AND human_id = ? AND removed_at IS NOT NULL',
        )
        .get(channelId, humanId) !== undefined
    );
  }
  private removedRefusal(error: TeamError): TeamError {
    return error.code === 'permission-required' && error.details === undefined
      ? new TeamError('channel-member-removed')
      : error;
  }
  private requireRemovable(human: HumanContext, channelId: string, humanId: string): void {
    this.requireManage(human, channelId);
    const { owner, visibility } = this.settings(channelId);
    if (visibility.kind !== 'private') throw new TeamError('channel-not-private');
    if (humanId === human.humanId) throw new TeamError('channel-self-removal');
    const target = humanContext(humanId);
    if (humanId === owner) throw new TeamError('owner-protected');
    if (!this.joined(target, channelId)) throw new TeamError('member-not-found');
    if (
      owner !== human.humanId &&
      !this.roles.isOwner(human) &&
      (this.role(target, channelId) !== 'member' || this.roles.isOwner(target))
    )
      throw new TeamError('permission-required', undefined, { permission: 'owner' });
  }
  removalPreview(human: HumanContext, channelId: string, reference: string) {
    const humanId = this.memberId(reference);
    this.requireRemovable(human, channelId, humanId);
    return { humanId, bots: this.db.read((db) => this.memberBots(db, channelId, humanId)) };
  }
  private memberBots(db: DatabaseSync, channelId: string, humanId: string) {
    return z.array(z.object({ slug: z.string(), displayName: z.string() })).parse(
      db
        .prepare(`SELECT b.slug, json_extract(b.body, '$.displayName') AS displayName
            FROM channel_records c, json_each(c.record_json, '$.members') m
            JOIN persona_bots b ON b.slug = m.value
            WHERE c.channel_id = ? AND b.owner_human_id = ? ORDER BY b.slug`)
        .all(channelId, humanId),
    );
  }
  removeMember(
    human: HumanContext,
    channelId: string,
    reference: string,
    operationKey?: string,
  ): null {
    if (human.caller === 'bot') throw new TeamError('permission-required');
    const { removeGroupHumanIn } = this.channels;
    if (!removeGroupHumanIn) throw new TeamError('unavailable');
    const humanId = this.memberId(reference);
    const remove = (db: DatabaseSync) => {
      const previous =
        operationKey === undefined
          ? undefined
          : db
              .prepare(
                'SELECT channel_id, target_human_id FROM team_channel_removal_receipts WHERE actor_human_id = ? AND operation_key = ?',
              )
              .get(human.humanId, operationKey);
      if (previous) {
        this.requireManage(human, channelId);
        if (previous['channel_id'] !== channelId || previous['target_human_id'] !== humanId)
          throw new TeamError('operation-key-conflict');
        return undefined;
      }
      this.requireRemovable(human, channelId, humanId);
      const channel = this.channels.get(channelId);
      const member = this.channels
        .listHumanMembers(human, channelId)
        .find((entry) => entry.humanId === humanId);
      if (!channel || !member) throw new TeamError('channel-not-found');
      const at = new Date().toISOString();
      const recipients = privateChannelRecipients(db, channelId, this.settings(channelId).owner);
      const bots = this.memberBots(db, channelId, humanId).map(({ slug }) => slug);
      const publish = bots.map(
        (slug) => this.channels.removeGroupMemberIn(db, channelId, slug).publish,
      );
      db.prepare(
        'UPDATE channel_human_members SET left_at = ?, removed_at = ? WHERE channel_id = ? AND human_id = ?',
      ).run(at, at, channelId, humanId);
      db.prepare('DELETE FROM channel_admins WHERE channel_id = ? AND human_id = ?').run(
        channelId,
        humanId,
      );
      publish.push(removeGroupHumanIn(db, channelId, member));
      new PrivateAudit(this.db).recordRemoval(db, human.humanId, {
        channelId,
        channelName: channel.name,
        ownerHumanIds: recipients,
        target: { humanId, displayName: member.displayName },
      });
      if (operationKey !== undefined)
        db.prepare(
          'INSERT INTO team_channel_removal_receipts (actor_human_id, operation_key, channel_id, target_human_id) VALUES (?, ?, ?, ?)',
        ).run(human.humanId, operationKey, channelId, humanId);
      return { bots: new Set(bots), publish };
    };
    let outcome: ReturnType<typeof remove>;
    try {
      outcome = this.db.transaction(remove, [
        'channels',
        'team',
        'channel',
        'bot-inbox',
        'private-audit',
      ]);
    } catch (error) {
      if (error instanceof OperationalDatabaseError && error.cause instanceof TeamError)
        throw error.cause;
      throw error;
    }
    if (!outcome) return null;
    try {
      for (const publish of outcome.publish) publish();
      if (outcome.bots.size > 0)
        for (const listener of this.botsRemoved) listener(channelId, outcome.bots);
    } finally {
      this.changed(new Set([humanId]));
    }
    return null;
  }
  descriptionSet(human: HumanContext, channelId: string, description: string): null {
    this.requirePolicy(human, channelId, 'editDetails');
    this.db.transaction(
      (db) =>
        db
          .prepare(
            "UPDATE channel_records SET record_json = json_set(record_json, '$.description', ?) WHERE channel_id = ?",
          )
          .run(description, channelId),
      ['channels', 'team'],
    );
    this.changed();
    return null;
  }
  roleDirectory(human: HumanContext, channelId: string) {
    this.requireManage(human, channelId);
    return z
      .array(z.object({ roleId: z.string(), name: z.string() }))
      .parse(
        this.db.read((db) =>
          db.prepare('SELECT role_id AS roleId, name FROM host_roles ORDER BY role_id').all(),
        ),
      );
  }
  directory(human: HumanContext) {
    this.roles.require(human, 'dm.humans');
    return z
      .array(z.object({ humanId: z.string(), displayName: z.string() }))
      .parse(
        this.db.read((db) =>
          db
            .prepare(
              "SELECT human_id AS humanId, display_name AS displayName FROM humans WHERE status = 'active' AND human_id <> ? ORDER BY human_id",
            )
            .all(human.humanId),
        ),
      );
  }
  dm(human: HumanContext, humanId: string) {
    this.roles.require(human, 'dm.humans');
    if (!this.active(human) || human.humanId === humanId || !this.active(humanContext(humanId)))
      throw new TeamError('member-not-found');
    if (!this.channels.getOrCreateHumanDm) throw new TeamError('unavailable');
    const participants = [human.humanId, humanId].sort();
    const id = `dm-humans-${createHash('sha256').update(JSON.stringify(participants)).digest('hex').slice(0, 32)}`;
    const target = z
      .object({ displayName: z.string() })
      .parse(
        this.db.read((db) =>
          db
            .prepare('SELECT display_name AS displayName FROM humans WHERE human_id = ?')
            .get(humanId),
        ),
      );
    return {
      channel: {
        ...this.channels.getOrCreateHumanDm(human, id, participants),
        name: target.displayName,
      },
    };
  }
}
