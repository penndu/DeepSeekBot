import { afterEach, describe, expect, it, vi } from 'vitest';
import { bridgeChannel } from '../src/messaging/channel-target.js';
import { PrivateAudit } from '../src/team/audit.js';
import { humanContext, OWNER_HUMAN_CONTEXT as owner } from '../src/humans/context.js';
import { cleanup } from './team-mode-fixtures.js';
import { revocationFixture } from './team-revocation-fixtures.js';

afterEach(cleanup);

async function room() {
  const f = await revocationFixture();
  const third = await f.team.createMember(owner, 'carol', 'Carol');
  const carol = humanContext(third.member.humanId);
  const bob = f.human;
  const alice = f.keeper;
  const channel = f.channels.createGroup(alice, { name: 'Quiet room', members: [] });
  for (const human of [bob, carol])
    f.team.channelAccess.addMember(alice, channel.id, human.humanId);
  const access = f.team.channelAccess;
  const id = channel.id;
  return { ...f, access, id, alice, bob, carol };
}
const code = (run: () => unknown): string | undefined => {
  try {
    run();
    return undefined;
  } catch (error) {
    return error instanceof Error && 'code' in error ? String(error.code) : String(error);
  }
};

describe('removing a Human from a private Channel', { timeout: 60_000 }, () => {
  it('ends access, admin rights and lists at once, with one notice and one audit row', async () => {
    const f = await room();
    f.access.adminsSet(f.alice, f.id, [f.bob.humanId]);
    expect(f.access.removalPreview(f.alice, f.id, f.bob.humanId)).toEqual({
      humanId: f.bob.humanId,
      bots: [],
    });
    f.access.removeMember(f.alice, f.id, 'bob', 'removal-key-1');
    expect(f.access.canRead(f.bob, f.id)).toBe(false);
    expect(f.access.canKnow(f.bob, f.id)).toBe(false);
    expect(f.access.accessRemoved(f.bob, f.id)).toBe(true);
    expect(f.access.visibleIds(f.bob).has(f.id)).toBe(false);
    expect(f.access.view(f.alice, f.id).admins).toEqual([]);
    expect(f.access.canRead(f.carol, f.id, true)).toBe(true);
    const notices = f.channels
      .readMessages(f.id)
      .filter((message) => message.memberDeparture !== undefined);
    expect(notices.map((message) => [message.author.kind, message.memberDeparture])).toEqual([
      [
        'system',
        {
          memberKind: 'human',
          memberId: f.bob.humanId,
          displayName: 'Bob',
          departureType: 'removed',
        },
      ],
    ]);
    expect(JSON.stringify(notices)).not.toContain('Alice');
    const audit = new PrivateAudit(f.database);
    expect(audit.list({}).records.filter(({ action }) => action !== undefined)).toMatchObject([
      {
        viewerHumanId: f.alice.humanId,
        kind: 'channel',
        objectId: f.id,
        action: 'channelHumanRemove',
        reason: JSON.stringify({ humanId: f.bob.humanId, displayName: 'Bob' }),
      },
    ]);
    expect(audit.verify()).toEqual({ ok: true });
  });

  it('allows the Channel owner, admins and a joined Host Owner, and refuses everyone else', async () => {
    const f = await room();
    const manager = f.team.roles.create(owner, 'Manager', ['channels.manageAll']).role;
    const outsider = humanContext((await f.team.createMember(owner, 'dan', 'Dan')).member.humanId);
    f.team.roles.set(owner, outsider.humanId, [manager.roleId, 'member']);
    const remove = (actor: typeof owner, target: string) =>
      code(() => f.access.removeMember(actor, f.id, target));
    expect(remove(f.bob, f.carol.humanId)).toBe('permission-required');
    expect(remove(outsider, f.bob.humanId)).toBe('channel-not-found');
    expect(remove(owner, f.bob.humanId)).toBe('channel-not-found');
    expect(remove({ ...f.alice, caller: 'bot' }, f.bob.humanId)).toBe('permission-required');
    expect(remove(f.alice, f.alice.humanId)).toBe('channel-self-removal');
    expect(remove(f.alice, outsider.humanId)).toBe('member-not-found');
    expect(remove(f.alice, 'nobody')).toBe('member-not-found');
    f.access.adminsSet(f.alice, f.id, [f.bob.humanId, f.carol.humanId]);
    expect(remove(f.bob, f.alice.humanId)).toBe('owner-protected');
    expect(remove(f.bob, f.carol.humanId)).toBe('permission-required');
    f.access.adminsSet(f.alice, f.id, [f.bob.humanId]);
    f.access.addMember(owner, f.id, owner.humanId);
    expect(remove(f.bob, owner.humanId)).toBe('permission-required');
    expect(remove(f.bob, f.carol.humanId)).toBeUndefined();
    expect(remove(owner, f.alice.humanId)).toBe('owner-protected');
    expect(remove(owner, f.bob.humanId)).toBeUndefined();
    expect(remove(f.bob, f.carol.humanId)).toBe('channel-not-found');
    expect(remove(f.alice, owner.humanId)).toBeUndefined();
    expect(f.access.canRead(f.alice, f.id, true)).toBe(true);
  });

  it('refuses public and role Channels', async () => {
    const f = await room();
    for (const visibility of [
      { kind: 'public' as const },
      { kind: 'roles' as const, roleIds: ['member'] },
    ]) {
      f.access.visibilitySet(f.alice, f.id, visibility);
      expect(code(() => f.access.removeMember(f.alice, f.id, f.bob.humanId))).toBe(
        'channel-not-private',
      );
      expect(f.access.canRead(f.bob, f.id, true)).toBe(true);
    }
  });

  it('keeps the person out of every automatic rule until a manager invites them again', async () => {
    const f = await room();
    f.access.removeMember(f.alice, f.id, f.bob.humanId);
    const out = () => {
      expect(f.access.canRead(f.bob, f.id)).toBe(false);
      expect(f.access.canRead(f.bob, f.id, true)).toBe(false);
      expect(f.channels.hasHumanMembership?.(f.bob, f.id)).toBe(false);
    };
    out();
    f.access.visibilitySet(f.alice, f.id, { kind: 'public' });
    out();
    f.access.visibilitySet(f.alice, f.id, { kind: 'roles', roleIds: ['member'] });
    out();
    f.team.roles.set(owner, f.bob.humanId, [f.role.roleId]);
    f.team.roles.set(owner, f.bob.humanId, ['member']);
    out();
    await f.team.deactivate(owner, f.bob.humanId);
    await f.team.reactivate(owner, f.bob.humanId);
    out();
    await f.team.setMode(owner, false);
    await f.team.setMode(owner, true);
    out();
    f.access.visibilitySet(f.alice, f.id, { kind: 'private' });
    f.access.addMember(f.alice, f.id, f.carol.humanId);
    expect(code(() => f.access.addMember(f.carol, f.id, f.bob.humanId))).toBe(
      'channel-member-removed',
    );
    expect(f.access.memberCandidates(f.carol, f.id, 'bob')).toEqual([]);
    expect(f.access.memberCandidates(f.alice, f.id, 'bob')).toMatchObject([
      { humanId: f.bob.humanId },
    ]);
    out();
    f.access.addMember(f.alice, f.id, f.bob.humanId);
    expect(f.access.canRead(f.bob, f.id, true)).toBe(true);
    f.access.visibilitySet(f.alice, f.id, { kind: 'public' });
    expect(f.access.canRead(f.bob, f.id, true)).toBe(true);
  });

  it('replays one removal without ending access granted afterwards', async () => {
    const f = await room();
    const remove = (target = f.bob.humanId) =>
      f.access.removeMember(f.alice, f.id, target, 'removal-key-1');
    expect(remove()).toBeNull();
    expect(remove()).toBeNull();
    f.access.addMember(f.alice, f.id, f.bob.humanId);
    expect(remove()).toBeNull();
    expect(f.access.canRead(f.bob, f.id, true)).toBe(true);
    expect(code(() => remove(f.carol.humanId))).toBe('operation-key-conflict');
    expect(
      f.channels.readMessages(f.id).filter(({ memberDeparture }) => memberDeparture).length,
    ).toBe(1);
  });

  it('does not restore the person through a Bot transfer, and does through a Channel transfer', async () => {
    const f = await room();
    const bots = f.channels.createGroup(f.alice, { name: 'Bot room', members: ['alicebot'] });
    f.access.addMember(f.alice, bots.id, f.bob.humanId);
    f.access.addMember(f.alice, bots.id, f.carol.humanId);
    f.access.removeMember(f.alice, bots.id, f.bob.humanId);
    f.database.transaction((db) =>
      db
        .prepare('UPDATE channel_records SET owner_human_id = ? WHERE channel_id = ?')
        .run(f.carol.humanId, bots.id),
    );
    f.access.removeMember(f.alice, f.id, f.bob.humanId);
    await f.team.transfer(owner, f.alice.humanId, f.bob.humanId);
    expect(f.access.canRead(f.bob, bots.id)).toBe(false);
    expect(f.access.role(f.bob, f.id)).toBe('owner');
    expect(f.access.canRead(f.bob, f.id, true)).toBe(true);
  });

  it('takes the person’s Bots out, closes their requests and mirrors, and keeps other Bots', async () => {
    const f = await room();
    f.team.bots.setVisibility(
      owner,
      'ownerbot',
      { kind: 'public', audience: { kind: 'everyone' } },
      true,
    );
    const group = f.channels.createGroup(f.alice, { name: 'Mixed room', members: ['alicebot'] });
    f.access.addMember(f.alice, group.id, f.bob.humanId);
    const post = (slug: string) =>
      f.channels.appendMessage(owner, group.id, {
        id: `from-${slug}-${Math.random()}`,
        at: '2026-12-02T00:00:00Z',
        author: { kind: 'bot', slug },
        body: 'hello',
      });
    const bots = () => f.channels.get(group.id)?.members;
    f.database.transaction((db) =>
      db
        .prepare(
          "UPDATE channel_records SET record_json = json_insert(record_json, '$.members[#]', 'bobbot') WHERE channel_id = ?",
        )
        .run(group.id),
    );
    await post('bobbot');
    await post('alicebot');
    const request = await f.channels.appendMessage(owner, group.id, {
      id: 'approval',
      at: '2026-12-02T00:00:00Z',
      author: { kind: 'bot', slug: 'bobbot' },
      body: 'Tool approval',
      toolApprovalRequest: {
        sessionId: 's-bob',
        callId: 'call',
        role: 'orchestrator',
        toolName: 'bot_send_message',
        cwd: '/',
        input: 'private input',
      },
    });
    if (!request) throw new Error('missing request');
    const decide = () => f.team.approvals.requireRequest(f.bob, group.id, 'approval');
    expect(code(decide)).toBeUndefined();
    expect(f.team.approvals.ownsRequest(f.bob, group.id, 'approval')).toBe(true);
    const mirror = (slug: string) =>
      code(() => f.database.read((db) => bridgeChannel(owner, db, group.id, slug)));
    expect(mirror('bobbot')).toBeUndefined();
    const removed = vi.fn();
    f.access.onBotsRemoved(removed);
    expect(f.access.removalPreview(f.alice, group.id, f.bob.humanId).bots).toEqual([
      { slug: 'bobbot', displayName: 'Bob Bot' },
    ]);
    f.access.removeMember(f.alice, group.id, f.bob.humanId);
    expect(removed.mock.calls).toEqual([[group.id, new Set(['bobbot'])]]);
    expect(bots()).toEqual(['alicebot']);
    expect(
      f.channels
        .readMessages(group.id)
        .flatMap(({ memberDeparture }) => (memberDeparture ? [memberDeparture.memberId] : []))
        .sort(),
    ).toEqual(['bobbot', f.bob.humanId].sort());
    await expect(post('bobbot')).rejects.toMatchObject({ code: 'bot-channel-access-denied' });
    expect(f.team.bots.canRead('bobbot', f.channels.get(group.id)!)).toBe(false);
    expect(code(decide)).toBe('approval-not-allowed');
    expect(f.team.approvals.ownsRequest(f.bob, group.id, 'approval')).toBe(false);
    expect(mirror('bobbot')).toContain('channel-unavailable');
    expect(mirror('alicebot')).toBeUndefined();
    await post('alicebot');
    f.access.addMember(f.alice, group.id, f.bob.humanId);
    expect(bots()).toEqual(['alicebot']);
  });

  it('rolls everything back when the audit cannot be written', async () => {
    const f = await room();
    f.database.transaction((db) =>
      db.prepare("UPDATE private_audit_head SET seq = seq + 5, hash = 'broken'").run(),
    );
    expect(code(() => f.access.removeMember(f.alice, f.id, f.bob.humanId))).toBe(
      'audit-integrity-failed',
    );
    expect(f.access.canRead(f.bob, f.id, true)).toBe(true);
    expect(f.channels.readMessages(f.id)).toEqual([]);
  });
});
