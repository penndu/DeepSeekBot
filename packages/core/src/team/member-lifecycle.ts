import { PrivateAudit } from './audit.js';
import { resetTransferredReviewerOverrides } from '../workspaces/approval-reviewer-settings.js';
import { z } from 'zod';
import type { DatabaseSync } from 'node:sqlite';
import { privateChannelRecipients } from './private-content.js';
import { OperationalDatabaseError, type OperationalDatabaseModulePort } from '../database/owner.js';
import type { HumanContext } from '../humans/context.js';
import { accountSpaceFiles, prepareSpaceTransfer } from '../workspaces/space-lifecycle.js';
import {
  channelHumanRemovedSql,
  channelRoleMembershipEntrySql,
  channelRoleMembershipExitSql,
} from '../team-policy/channel-contract.js';
import { TeamError } from '../team-policy/error.js';
import type { TeamMember, TeamService } from './service.js';

export type MemberLifecycleHost = {
  accessChanged: TeamService['accessChanged'];
  assertRevocationAvailable: TeamService['assertRevocationAvailable'];
  db: TeamService['db'];
  disposePeers: TeamService['disposePeers'];
  invalidate: TeamService['invalidate'];
  isOwner: TeamService['isOwner'];
  log: TeamService['log'];
  manageTarget: TeamService['manageTarget'];
  member: TeamService['member'];
  now: TeamService['now'];
  ownedBots: TeamService['ownedBots'];
  owner: TeamService['owner'];
  pairedIds: TeamService['pairedIds'];
  pairing: TeamService['pairing'];
  privateAccess: TeamService['privateAccess'];
  purge: TeamService['purge'];
  purgeTarget: TeamService['purgeTarget'];
  revokeMember: TeamService['revokeMember'];
  roles: TeamService['roles'];
  settings: TeamService['settings'];
  settleBotPreparations: TeamService['settleBotPreparations'];
  spaceProvider: TeamService['spaceProvider'];
  spaces: TeamService['spaces'];
  stopBots: TeamService['stopBots'];
  transferPreview: TeamService['transferPreview'];
};

export function commitOwnerTransfer(
  database: OperationalDatabaseModulePort,
  from: string,
  to: string,
  at: string,
): boolean {
  return database.transaction(
    (db) => {
      db.prepare('DELETE FROM human_roles WHERE human_id IN (?, ?)').run(from, to);
      db.prepare("INSERT INTO human_roles VALUES (?, 'admin')").run(from);
      db.prepare('UPDATE team_settings SET owner_human_id = ? WHERE singleton = 1').run(to);
      db.prepare('DELETE FROM bot_management_grants').run();
      db.prepare(`
      UPDATE tob_memory_leases SET revoked_at = ?, revoke_reason = 'host-owner-transferred'
      WHERE revoked_at IS NULL
    `).run(at);
      let roleAccessEnded = false;
      for (const id of [from, to]) {
        if (db.prepare(channelRoleMembershipExitSql('human')).run(at, id).changes > 0)
          roleAccessEnded = true;
        db.prepare(channelRoleMembershipEntrySql('human')).run(at, id);
      }
      db.prepare('DELETE FROM tob_identity WHERE human_id IN (?, ?)').run(from, to);
      db.prepare(`
        UPDATE persona_bots SET body = json_remove(body, '$.protection')
        WHERE owner_human_id IN (?, ?) AND json_extract(body, '$.protection.lifetime') = 'owner-tenure'
      `).run(from, to);
      return roleAccessEnded;
    },
    ['team', 'team-owner'],
  );
}

export async function suspend(
  this: MemberLifecycleHost,
  human: HumanContext,
  humanId: string,
): Promise<void> {
  this.owner(human);
  if (humanId === human.humanId) throw new TeamError('forbidden');
  this.db.transaction(
    (db) => {
      db.prepare(`UPDATE humans SET status = 'suspended' WHERE human_id = ?`).run(humanId);
      db.prepare(
        'UPDATE member_grants SET revoked_at = ? WHERE human_id = ? AND revoked_at IS NULL',
      ).run(new Date(this.now()).toISOString(), humanId);
    },
    ['team'],
  );
  this.invalidate();
  await this.disposePeers(humanId);
}
export function pairedIds(
  this: MemberLifecycleHost,
  humanId: string,
  keepGrant?: string,
): string[] {
  return this.db
    .read((db) =>
      db
        .prepare(`SELECT device_id FROM paired_devices
      WHERE human_id = ? AND revoked_at IS NULL AND device_id <> ?`)
        .all(humanId, keepGrant ?? ''),
    )
    .map((row) => String(row.device_id));
}
export function assertRevocationAvailable(
  this: MemberLifecycleHost,
  members: readonly TeamMember[],
  keepGrant?: string,
): void {
  if (!this.pairing && members.some((member) => this.pairedIds(member.humanId, keepGrant).length))
    throw new TeamError('unavailable');
}
export async function revokeMember(
  this: MemberLifecycleHost,
  humanId: string,
  keepGrant?: string,
): Promise<void> {
  const ids = this.pairedIds(humanId, keepGrant);
  if (ids.length && !this.pairing) throw new TeamError('unavailable');
  this.db.transaction(
    (db) =>
      db
        .prepare(`UPDATE member_grants SET revoked_at = ?
      WHERE human_id = ? AND revoked_at IS NULL AND grant_id <> ?`)
        .run(new Date(this.now()).toISOString(), humanId, keepGrant ?? ''),
    ['team'],
  );
  for (const id of ids) this.pairing?.revoke(id);
  this.invalidate();
  await this.disposePeers(humanId, keepGrant);
}
export async function deactivate(
  this: MemberLifecycleHost,
  human: HumanContext,
  humanId: string,
): Promise<null> {
  const member = this.manageTarget(human, humanId);
  this.assertRevocationAvailable([member]);
  this.db.transaction(
    (db) => {
      db.prepare("UPDATE humans SET status = 'deactivated' WHERE human_id = ?").run(humanId);
      db.prepare('DELETE FROM team_mode_suspensions WHERE human_id = ?').run(humanId);
    },
    ['team'],
  );
  await this.revokeMember(humanId);
  await this.settleBotPreparations?.(humanId);
  await this.stopBots?.(this.ownedBots(humanId).map((bot) => bot.slug));
  this.log('member-deactivated', { initiator: human.humanId, humanId });
  return null;
}
export async function reactivate(
  this: MemberLifecycleHost,
  human: HumanContext,
  humanId: string,
): Promise<null> {
  const member = this.manageTarget(human, humanId);
  if (!this.settings().enabled) throw new TeamError('team-mode-off');
  this.assertRevocationAvailable([member]);
  await this.revokeMember(humanId);
  this.manageTarget(human, humanId);
  if (!this.settings().enabled) throw new TeamError('team-mode-off');
  this.db.transaction(
    (db) => {
      db.prepare("UPDATE humans SET status = 'active' WHERE human_id = ?").run(humanId);
      db.prepare('DELETE FROM team_mode_suspensions WHERE human_id = ?').run(humanId);
      db.prepare(channelRoleMembershipEntrySql('human')).run(
        new Date(this.now()).toISOString(),
        humanId,
      );
    },
    ['team'],
  );
  this.invalidate();
  return null;
}
export function ownedBots(this: MemberLifecycleHost, humanId: string, transferable = false) {
  return z.array(z.object({ slug: z.string(), displayName: z.string() })).parse(
    this.db.read((db) =>
      db
        .prepare(`SELECT b.slug, json_extract(b.body, '$.displayName') AS displayName FROM persona_bots b
        WHERE b.owner_human_id = ?
        ${transferable ? 'AND NOT EXISTS (SELECT 1 FROM persona_bot_deletions d WHERE d.slug = b.slug)' : ''}
        ORDER BY b.slug`)
        .all(humanId),
    ),
  );
}
export function transferPreview(this: MemberLifecycleHost, human: HumanContext, humanId: string) {
  this.manageTarget(human, humanId);
  const channels = z.array(z.object({ channelId: z.string(), name: z.string() })).parse(
    this.db.read((db) =>
      db
        .prepare(`SELECT channel_id AS channelId,
        json_extract(record_json, '$.name') AS name FROM channel_records
        WHERE json_extract(record_json, '$.type') = 'group'
        AND owner_human_id = ?
        ORDER BY channel_id`)
        .all(humanId),
    ),
  );
  const bots = this.ownedBots(humanId, true);
  return {
    channels,
    bots,
    ...(this.spaceProvider
      ? {
          space: {
            spaceId: 'spaces/' + humanId,
            files: accountSpaceFiles(this.spaces.home, humanId),
            memories: bots.map((bot) => ({ slug: bot.slug })),
          },
        }
      : {}),
  };
}
export async function transfer(
  this: MemberLifecycleHost,
  human: HumanContext,
  humanId: string,
  toHumanId: string,
): Promise<null> {
  if (human.caller === 'bot')
    throw new TeamError('permission-required', undefined, { permission: 'members.manage' });
  this.manageTarget(human, humanId);
  const target = this.member(toHumanId);
  if (!target) throw new TeamError('member-not-found');
  if (target.humanId === humanId || (!target.owner && target.status !== 'active'))
    throw new TeamError('transfer-target-invalid');
  this.manageTarget(human, humanId);
  if (!this.isOwner(human)) this.roles.requireManagementTarget(human, toHumanId);
  const currentTarget = this.member(toHumanId);
  if (!currentTarget || (!currentTarget.owner && currentTarget.status !== 'active'))
    throw new TeamError('transfer-target-invalid');
  const preview = this.transferPreview(human, humanId);
  const transferred = JSON.stringify(preview.channels.map((channel) => channel.channelId));
  const transferredBots = JSON.stringify(preview.bots.map((bot) => bot.slug));
  const membershipTargets = `channel_id IN (SELECT value FROM json_each(?))
    OR (json_extract(record_json, '$.type') = 'group' AND EXISTS
      (SELECT 1 FROM json_each(record_json, '$.members') m
        WHERE m.value IN (SELECT value FROM json_each(?))))`;
  const transfersToOwner = toHumanId === human.humanId && this.isOwner(human);
  const privateChannelsGainingOwner = (db: DatabaseSync) =>
    z
      .array(z.object({ id: z.string(), name: z.string(), owner: z.string().nullable() }))
      .parse(
        db
          .prepare(`SELECT c.channel_id AS id, json_extract(c.record_json, '$.name') AS name,
        c.owner_human_id AS owner FROM channel_records c
        WHERE (${membershipTargets})
          AND json_extract(c.visibility_json, '$.kind') = 'private'
          AND json_extract(c.record_json, '$.deletedAt') IS NULL
          AND NOT EXISTS (
            SELECT 1 FROM channel_human_members m
            WHERE m.channel_id = c.channel_id AND m.human_id = ? AND m.left_at IS NULL
          ) AND (c.channel_id IN (SELECT value FROM json_each(?))
            OR NOT ${channelHumanRemovedSql('c', '?')})
          ORDER BY c.channel_id`)
          .all(transferred, transferredBots, toHumanId, transferred, toHumanId),
      )
      .map(({ id, name, owner }) => ({
        kind: 'channel' as const,
        objectId: id,
        name,
        ownerHumanIds: privateChannelRecipients(db, id, owner),
      }));
  if (this.spaceProvider) {
    this.spaces.privateFolders?.assertWorkspace(this.spaces.path('spaces/' + humanId), human);
    this.spaces.privateFolders?.assertWorkspace(this.spaces.path('spaces/' + toHumanId), human);
    this.spaces.ensureAccount(humanId);
    this.spaces.ensureAccount(toHumanId);
  }
  const spaceTransfer = this.spaceProvider
    ? prepareSpaceTransfer(
        this.db,
        this.spaces.home,
        humanId,
        toHumanId,
        preview.bots.map((bot) => bot.slug),
      )
    : undefined;
  const apply = (db: DatabaseSync) => {
    for (const bot of preview.bots)
      this.privateAccess.recordBotAction(human, { ...bot, ownerHumanId: humanId }, 'transfer', db);
    spaceTransfer?.commit(db);
    db.prepare(`UPDATE channel_records SET record_json = json_set(record_json, '$.dmHumanId', ?)
          WHERE json_extract(record_json, '$.type') = 'dm'
            AND json_extract(record_json, '$.dmHumanId') IS NULL
            AND json_extract(record_json, '$.botSlug') IN (
              SELECT slug FROM persona_bots WHERE owner_human_id = ?
                AND slug IN (SELECT value FROM json_each(?)))`).run(
      humanId,
      humanId,
      transferredBots,
    );
    resetTransferredReviewerOverrides(
      db,
      new PrivateAudit(this.db),
      transferredBots,
      human.humanId,
      this.now(),
    );
    db.prepare(`UPDATE persona_bots SET owner_human_id = ?, body = json_set(body, '$.ownerHumanId', ?)
          WHERE slug IN (SELECT value FROM json_each(?)) AND owner_human_id = ?`).run(
      toHumanId,
      toHumanId,
      transferredBots,
      humanId,
    );
    db.prepare(`UPDATE channel_records SET owner_human_id = ?, record_json = json_set(record_json, '$.ownerHumanId', ?)
        WHERE json_extract(record_json, '$.type') = 'group'
        AND owner_human_id = ?`).run(toHumanId, toHumanId, humanId);
    db.prepare(`INSERT INTO channel_human_members(channel_id, human_id, display_name, visible_from_revision, joined_at)
        SELECT channel_id, ?, ?, 1, ? FROM channel_records
        WHERE (${membershipTargets}) AND (channel_id IN (SELECT value FROM json_each(?))
          OR NOT ${channelHumanRemovedSql('channel_records', '?')})
        ON CONFLICT(channel_id, human_id) DO UPDATE SET left_at = NULL, removed_at = NULL, membership_basis = 'invited'`).run(
      toHumanId,
      target.displayName,
      new Date(this.now()).toISOString(),
      transferred,
      transferredBots,
      transferred,
      toHumanId,
    );
  };
  const topics = [
    'team',
    'channel',
    'bot-registry',
    'bot-ownership',
    'workspace-spaces',
    'workspace-grants',
    'private-audit',
  ];
  try {
    if (transfersToOwner) {
      this.privateAccess.recordOpens(
        human,
        (db) => {
          const opens = privateChannelsGainingOwner(db);
          apply(db);
          return opens;
        },
        { topics },
      );
    } else {
      this.db.transaction(apply, topics);
    }
  } catch (error) {
    if (error instanceof OperationalDatabaseError && error.code === 'post-commit-interrupted') {
      await Promise.allSettled([
        Promise.resolve().then(() => this.pairing?.closeStreams?.()),
        this.disposePeers(),
        Promise.resolve().then(() => this.stopBots?.(preview.bots.map((bot) => bot.slug))),
      ]);
    } else {
      spaceTransfer?.rollback();
      if (error instanceof OperationalDatabaseError && error.cause instanceof TeamError)
        throw error.cause;
      if (error instanceof OperationalDatabaseError) throw new TeamError('member-transfer-failed');
    }
    throw error;
  }
  try {
    this.accessChanged(true);
    await this.stopBots?.(preview.bots.map((bot) => bot.slug));
  } catch (error) {
    try {
      spaceTransfer?.finish();
    } catch {}
    throw error;
  }
  spaceTransfer?.finish();
  return null;
}
export function purgeTarget(
  this: MemberLifecycleHost,
  human: HumanContext,
  humanId: string,
): TeamMember {
  const member = this.manageTarget(human, humanId);
  if (member.status !== 'deactivated') throw new TeamError('member-active');
  const owned = this.transferPreview(human, humanId);
  if (owned.channels.length) throw new TeamError('transfer-required');
  if (!this.purge) throw new TeamError('unavailable');
  return member;
}
export function purgePreview(this: MemberLifecycleHost, human: HumanContext, humanId: string) {
  this.purgeTarget(human, humanId);
  return this.purge!.memberPreview(human, humanId);
}
export async function purgeConfirm(
  this: MemberLifecycleHost,
  human: HumanContext,
  humanId: string,
  token: string,
  username: string,
): Promise<null> {
  if (human.caller === 'bot')
    throw new TeamError('permission-required', undefined, { permission: 'members.manage' });
  const checkTarget = () => {
    this.roles.requireManagementTarget(human, humanId);
    if (
      !this.member(humanId) &&
      this.db.read((db) =>
        db.prepare('SELECT 1 FROM deleted_humans WHERE human_id = ?').get(humanId),
      )
    )
      throw new TeamError('purge-token-invalid');
    const member = this.purgeTarget(human, humanId);
    if (username !== member.username) throw new TeamError('purge-token-invalid');
  };
  checkTarget();
  for (const bot of this.ownedBots(humanId))
    this.privateAccess.recordBotAction(
      human,
      { ...bot, ownerHumanId: humanId },
      'memberPurgeConfirm',
    );
  await this.settleBotPreparations?.(humanId);
  checkTarget();
  this.purge!.memberConfirm(human, humanId, token);
  await this.purge!.memberSettled(humanId);
  this.invalidate();
  this.log('member-purged', { initiator: human.humanId, humanId });
  return null;
}
