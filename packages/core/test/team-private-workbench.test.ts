import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { OWNER_HUMAN_CONTEXT as owner, type HumanContext } from '../src/humans/context.js';
import { alice, bob, carol, cliHost, fixture, openedSchema } from './team-private-audit-fixture.js';

describe('Team workbench private content', () => {
  it('omits foreign private content from member RPC and CLI workbench reads', async () => {
    const f = await fixture();
    const run = await cliHost(f);
    for (const [method, command, target] of [
      ['botAccessDirectory', ['bots', 'access-directory'], f.targets[0]],
      ['channelWorkbenchDirectory', ['channels', 'workbench'], f.targets[1]],
    ] as const) {
      if (!target) throw new Error('missing-target');
      const list = await f.team.asMember('bob', (peer) => f.invoke(method, {}, peer));
      expect(JSON.stringify(list)).not.toContain(target.objectId);
      const listed = await run(['--as', 'bob', ...command]);
      expect(listed.status).toBe(0);
      expect(JSON.stringify(listed.output)).not.toContain(target.objectId);
      await expect(
        f.team.asMember('bob', (peer) => f.invoke('privateContentOpen', target, peer)),
      ).rejects.toMatchObject({ code: 'permission-required' });
      const opened = await run(['--as', 'bob', 'private', 'open', target.kind, target.objectId]);
      expect(opened.status).not.toBe(0);
      expect(opened.output).toMatchObject({ error: { code: 'permission-required' } });
    }
    expect(f.log().records).toHaveLength(0);
  });

  it('audits an Owner self-add once and allows ordinary opens after joining', async () => {
    const f = await fixture();
    const channelId = f.targets[1]?.objectId ?? '';
    const input = { channelId, humanId: owner.humanId };
    await f.invoke('channelHumanAdd', input);
    expect(f.log().records).toMatchObject([
      { kind: 'channel', objectId: channelId, viewerHumanId: owner.humanId },
    ]);
    const notice = f.core.channels.list().find((item) => item.humanParticipants?.length === 1);
    if (!notice) throw new Error('missing-notice-dm');
    await f.invoke('channelHumanAdd', input);
    expect(await f.invoke('channelMessages', { channelId })).toHaveProperty('messages');
    expect(f.log().records).toHaveLength(1);
    expect(
      await f.team.asMember('alice', (peer) =>
        f.invoke('channelMessages', { channelId: notice.id }, peer),
      ),
    ).toMatchObject({
      messages: [
        { privateAccessNotice: true, body: expect.stringContaining('opened your channel') },
      ],
    });
  });

  it.each([
    'channelVisibilitySet',
    'channelPublicSet',
    'channelPolicySet',
    'channelRoleDirectory',
    'channelMemberCandidates',
    'channelGroupMemberPicker',
    'channelHumanAdd',
    'channelAdminsSet',
    'channelBotSettings',
    'channelGroupMemberRemove',
  ] as const)('refuses %s before the Host Owner joins a private Channel', async (method) => {
    const f = await fixture();
    expect(f.core.registry.create({ slug: 'owner-bot', displayName: 'Owner Bot' }).ok).toBe(true);
    const channel = f.core.channels.createGroup(alice, {
      name: 'Member management',
      members: ['owner-bot'],
    });
    const channelId = channel.id;
    const { policy } = f.team.channelAccess.view(alice, channelId);
    const inputs = {
      channelVisibilitySet: { channelId, visibility: { kind: 'roles', roleIds: ['member'] } },
      channelPublicSet: { channelId, public: true },
      channelPolicySet: { channelId, policy },
      channelRoleDirectory: { channelId },
      channelMemberCandidates: { channelId },
      channelGroupMemberPicker: { channelId },
      channelHumanAdd: { channelId, humanId: bob.humanId },
      channelAdminsSet: { channelId, humanIds: [] },
      channelBotSettings: {
        channelId,
        botSlug: 'alice-bot',
        change: { kind: 'audience', audience: { kind: 'everyone' } },
      },
      channelGroupMemberRemove: { channelId, botSlug: 'owner-bot' },
    };
    if (method === 'channelPublicSet') {
      expect(await f.methods(owner).channelPublicSet(inputs[method])).toMatchObject({
        ok: false,
        error: { code: 'channel-not-found' },
      });
    } else {
      await expect(f.invoke(method, inputs[method])).rejects.toMatchObject({
        code: expect.stringMatching(
          /^(channel-not-found|permission-required|channel-access-denied)$/,
        ),
      });
    }
    expect(f.team.channelAccess.view(alice, channelId).visibility).toEqual({ kind: 'private' });
    expect(f.team.channelAccess.canRead(owner, channelId)).toBe(false);
    expect(f.team.channelAccess.canRead(bob, channelId)).toBe(false);
    expect(f.core.channels.get(channelId)?.members).toEqual(['owner-bot']);
    expect(f.log().records).toHaveLength(0);
  });

  it('permits changing visibility after the audited self-join', async () => {
    const f = await fixture();
    const channelId = f.targets[1]?.objectId ?? '';
    await f.invoke('channelHumanAdd', { channelId, humanId: owner.humanId });
    await f.invoke('channelVisibilitySet', { channelId, visibility: { kind: 'public' } });
    expect(f.team.channelAccess.view(owner, channelId).visibility).toEqual({ kind: 'public' });
    expect(f.log().records).toHaveLength(1);
  });

  it.each([false, true])(
    'audits private Channel access granted by transfer (owner left: %s)',
    async (ownerLeft) => {
      const f = await fixture();
      const owned = f.targets[1]?.objectId ?? '';
      const shared = f.core.channels.createGroup(bob, {
        name: 'Group with a transferred Bot',
        members: ['alice-bot'],
      }).id;
      const recipient = ownerLeft ? carol : bob;
      if (ownerLeft) {
        f.team.channelAccess.addMember(bob, shared, carol.humanId);
        f.db.transaction((db) =>
          db
            .prepare(
              'UPDATE channel_human_members SET left_at = joined_at WHERE channel_id = ? AND human_id = ?',
            )
            .run(shared, bob.humanId),
        );
      }
      await f.invoke('memberTransfer', { humanId: alice.humanId, toHumanId: owner.humanId });
      expect(f.team.channelAccess.canRead(owner, owned)).toBe(true);
      expect(f.team.channelAccess.canRead(owner, shared)).toBe(true);
      expect(f.log().records.filter(({ kind }) => kind === 'channel')).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ objectId: owned, ownerHumanIds: [alice.humanId] }),
          expect.objectContaining({ objectId: shared, ownerHumanIds: [recipient.humanId] }),
        ]),
      );
      expect(f.log().records.filter(({ kind }) => kind === 'channel')).toHaveLength(2);
      const notices = f.core.channels.list().filter((item) => item.humanParticipants?.length === 1);
      expect(
        notices
          .map((notice) => notice.humanParticipants)
          .flat()
          .sort(),
      ).toEqual([alice.humanId, recipient.humanId]);
      for (const notice of notices) expect(f.core.channels.readMessages(notice.id)).toHaveLength(1);
    },
  );

  it('rolls back resource transfer, memberships and all audits when the second notice fails', async () => {
    const f = await fixture();
    const owned = f.targets[1]?.objectId ?? '';
    const shared = f.core.channels.createGroup(bob, {
      name: 'Group with a transferred Bot',
      members: ['alice-bot'],
    }).id;
    f.db.transaction((db) =>
      db.exec(`
      CREATE TEMP TRIGGER fail_transfer_notice BEFORE INSERT ON source_events
      WHEN NEW.source_kind = 'system-message'
        AND EXISTS (SELECT 1 FROM source_events WHERE source_kind = 'system-message')
      BEGIN SELECT RAISE(ABORT, 'notice unavailable'); END
    `),
    );
    await expect(
      f.invoke('memberTransfer', { humanId: alice.humanId, toHumanId: owner.humanId }),
    ).rejects.toMatchObject({ code: 'member-transfer-failed' });
    expect(f.team.channelAccess.canRead(owner, owned)).toBe(false);
    expect(f.team.channelAccess.canRead(owner, shared)).toBe(false);
    expect(f.core.channels.get(owned)?.ownerHumanId).toBe(alice.humanId);
    expect(f.core.registry.get('alice-bot')?.ownerHumanId).toBe(alice.humanId);
    expect(f.log().records).toHaveLength(0);
    expect(f.core.channels.list().some((item) => item.humanParticipants?.length === 1)).toBe(false);
  });

  it.each([false, true])(
    'uses batch-start permissions for an Owner self-join (self first: %s)',
    async (selfFirst) => {
      const f = await fixture();
      const channelId = f.targets[1]?.objectId ?? '';
      const self = { kind: 'human', id: owner.humanId, operationKey: 'batch-owner-self' };
      const other = { kind: 'human', id: bob.humanId, operationKey: 'batch-owner-other' };
      expect(
        await f.invoke('channelGroupMembersAdd', {
          channelId,
          targets: selfFirst ? [self, other] : [other, self],
        }),
      ).toMatchObject({
        results: expect.arrayContaining([
          expect.objectContaining({ id: owner.humanId, status: 'joined' }),
          expect.objectContaining({ id: bob.humanId, status: 'failed', code: 'channel-not-found' }),
        ]),
      });
      expect(f.team.channelAccess.canRead(bob, channelId)).toBe(false);
      expect(f.log().records).toHaveLength(1);
    },
  );

  it('audits self-add through the Group member command and its retry only once', async () => {
    const f = await fixture();
    const channelId = f.targets[1]?.objectId ?? '';
    const input = {
      channelId,
      targets: [{ kind: 'human', id: owner.humanId, operationKey: 'owner-self-add' }],
    };
    for (let retry = 0; retry < 2; retry++)
      expect(await f.invoke('channelGroupMembersAdd', input)).toMatchObject({
        results: [{ id: owner.humanId, status: 'joined' }],
      });
    expect(f.log().records).toMatchObject([{ objectId: channelId, viewerHumanId: owner.humanId }]);
    const notice = f.core.channels.list().find((item) => item.humanParticipants?.length === 1);
    if (!notice) throw new Error('missing-notice-dm');
    expect(f.core.channels.readMessages(notice.id)).toHaveLength(1);
  });

  it.each([null, alice.humanId])(
    'audits a private self-join after the Channel owner leaves (owner: %s)',
    async (ownerId) => {
      const f = await fixture();
      const channelId = f.targets[1]?.objectId ?? '';
      for (const member of [bob, carol])
        await f.team.asMember('alice', (peer) =>
          f.invoke('channelHumanAdd', { channelId, humanId: member.humanId }, peer),
        );
      f.db.transaction((db) => {
        db.prepare('UPDATE channel_records SET owner_human_id = ? WHERE channel_id = ?').run(
          ownerId,
          channelId,
        );
        db.prepare(
          'UPDATE channel_human_members SET left_at = joined_at WHERE channel_id = ? AND human_id = ?',
        ).run(channelId, alice.humanId);
      });
      await f.invoke('channelHumanAdd', { channelId, humanId: owner.humanId });
      expect(f.log().records).toMatchObject([
        { objectId: channelId, ownerHumanIds: [bob.humanId, carol.humanId] },
      ]);
      const notices = f.core.channels.list().filter((item) => item.humanParticipants?.length === 1);
      expect(
        notices
          .map((notice) => notice.humanParticipants)
          .flat()
          .sort(),
      ).toEqual([bob.humanId, carol.humanId]);
      for (const notice of notices) expect(f.core.channels.readMessages(notice.id)).toHaveLength(1);
    },
  );

  it('rolls back the self-add and audit when the notice cannot be stored', async () => {
    const f = await fixture();
    const channelId = f.targets[1]?.objectId ?? '';
    f.db.transaction((db) =>
      db.exec(`
      CREATE TEMP TRIGGER fail_notice BEFORE INSERT ON source_events
      WHEN NEW.source_kind = 'system-message'
      BEGIN SELECT RAISE(ABORT, 'notice unavailable'); END
    `),
    );
    await expect(
      f.invoke('channelHumanAdd', { channelId, humanId: owner.humanId }),
    ).rejects.toThrow();
    expect(f.team.channelAccess.canRead(owner, channelId)).toBe(false);
    expect(f.log().records).toHaveLength(0);
    expect(f.core.channels.list().some((item) => item.humanParticipants?.length === 1)).toBe(false);
  });

  it('hides root and nested internal memory paths from the CLI audited open', async () => {
    const f = await fixture();
    const root = f.core.registry.memoryDirFor('alice-bot');
    if (root === undefined) throw new Error('missing-memory-directory');
    mkdirSync(join(root, 'notes', '.internal'), { recursive: true });
    for (const path of ['.hidden', 'notes/.hidden', 'notes/.internal/note.md', 'notes/visible.md'])
      writeFileSync(join(root, path), path);
    expect(f.core.memory.snapshot('alice-bot').files).toContain('notes/.hidden');
    const run = await cliHost(f);
    const opened = await run(['private', 'open', 'bot', 'alice-bot']);
    expect(opened.status).toBe(0);
    expect(opened.output).toHaveProperty(
      'memoryFiles',
      expect.arrayContaining([expect.objectContaining({ path: 'notes/visible.md' })]),
    );
    expect(JSON.stringify(opened.output)).not.toMatch(/\.hidden|\.internal/);
  });

  it('refuses a non-Owner self-add without auditing or notifying', async () => {
    const f = await fixture();
    const channelId = f.targets[1]?.objectId ?? '';
    await expect(
      f.team.asMember('bob', (peer) =>
        f.invoke('channelHumanAdd', { channelId, humanId: bob.humanId }, peer),
      ),
    ).rejects.toMatchObject({ code: 'permission-required' });
    expect(f.log().records).toHaveLength(0);
    expect(f.core.channels.list().some((item) => item.humanParticipants?.length === 1)).toBe(false);
  });

  it.each([owner.humanId, 'carol'])(
    'flags private workbench rows and notifies the owner once per audited open by %s',
    async (viewer) => {
      const f = await fixture();
      const invoke = (method: string, args = {}) =>
        viewer === owner.humanId
          ? f.invoke(method, args)
          : f.team.asMember(viewer, (peer) => f.invoke(method, args, peer));
      const [bot, channel] = f.targets;
      if (!bot || !channel) throw new Error('missing-target');
      expect(await invoke('botAccessDirectory')).toContainEqual({
        slug: bot.objectId,
        displayName: 'Alice Bot',
        requiresAudit: true,
      });
      expect(await invoke('channelWorkbenchDirectory')).toContainEqual({
        id: channel.objectId,
        name: 'Private group',
        visibility: 'private',
        requiresAudit: true,
      });
      expect(f.log().records).toHaveLength(0);
      for (const target of [bot, channel]) {
        const opened = openedSchema.parse(await invoke('privateContentOpen', target));
        await invoke('privateContentPage', { viewId: opened.viewId, before: 'message-2' });
      }
      expect(f.log().records).toMatchObject([
        { ...bot, viewerHumanId: viewer },
        { ...channel, viewerHumanId: viewer },
      ]);
      const noticeDm = f.core.channels
        .list()
        .find(
          (item) =>
            item.humanParticipants?.length === 1 && item.humanParticipants.includes(alice.humanId),
        );
      if (!noticeDm) throw new Error('missing-notice-dm');
      const response = await f.team.asMember('alice', (peer) =>
        f.invoke('channelMessages', { channelId: noticeDm.id }, peer),
      );
      expect(response).toMatchObject({
        messages: expect.arrayContaining([
          expect.objectContaining({
            author: { kind: 'system' },
            privateAccessNotice: true,
            body: expect.stringContaining('opened your bot “Alice Bot”'),
          }),
          expect.objectContaining({
            author: { kind: 'system' },
            privateAccessNotice: true,
            body: expect.stringContaining('opened your channel “Private group”'),
          }),
        ]),
      });
      expect(f.core.channels.readMessages(noticeDm.id)).toHaveLength(2);
      await expect(
        f.team.asMember('alice', (peer) =>
          f.invoke('channelSend', { channelId: noticeDm.id, body: 'reply' }, peer),
        ),
      ).rejects.toMatchObject({ code: 'channel-post-restricted' });
      expect(f.core.channels.readMessages(noticeDm.id)).toHaveLength(2);
    },
  );

  it.each([
    'channelHumanAdd',
    'channelGroupMembersAdd',
    'channelPolicySet',
    'channelRoleDirectory',
    'channelMemberCandidates',
  ] as const)(
    'denies %s outside a private Channel with only channels.manageAll',
    async (method) => {
      const f = await fixture();
      const manager = f.team.roles.create(owner, 'Manager', ['channels.manageAll']).role;
      f.team.roles.set(owner, bob.humanId, [manager.roleId]);
      const channelId = f.targets[1]?.objectId ?? '';
      const policy = f.team.channelAccess.view(alice, channelId).policy;
      const inputs = {
        channelHumanAdd: { channelId, humanId: carol.humanId },
        channelGroupMembersAdd: {
          channelId,
          targets: [{ kind: 'human', id: carol.humanId, operationKey: 'private-channel-invite' }],
        },
        channelPolicySet: { channelId, policy },
        channelRoleDirectory: { channelId },
        channelMemberCandidates: { channelId, query: 'carol' },
      };
      if (method === 'channelRoleDirectory') {
        expect(() => f.team.channelAccess.roleDirectory(bob, channelId)).toThrow(
          'channel-not-found',
        );
      } else {
        await expect(
          f.team.asMember('bob', (peer) => f.invoke(method, inputs[method], peer)),
        ).rejects.toMatchObject({ code: 'channel-not-found' });
      }
      expect(f.team.channelAccess.canRead(carol, channelId)).toBe(false);
    },
  );

  it('does not create a viewer conversation when private viewing is the only grant', async () => {
    const f = await fixture();
    const reviewer = f.team.roles.create(owner, 'Read only', ['privateContent.view']).role;
    const recipient = f.team.roles.create(owner, 'Recipient', []).role;
    f.team.roles.set(owner, alice.humanId, [recipient.roleId]);
    f.team.roles.set(owner, carol.humanId, [reviewer.roleId]);
    const before = f.team.channelAccess.visibleIds(carol);
    await f.team.asMember('carol', (peer) => f.invoke('privateContentOpen', f.targets[0], peer));
    expect(f.team.channelAccess.visibleIds(carol)).toEqual(before);
  });

  it('keeps the Channel roster unchanged when the audit append fails', async () => {
    const f = await fixture();
    const before = f.core.channels.list().map(({ id }) => id);
    f.db.transaction((db) => db.prepare('UPDATE private_audit_head SET seq = 1').run());
    await expect(f.invoke('privateContentOpen', f.targets[1])).rejects.toMatchObject({
      code: 'audit-integrity-failed',
    });
    expect(f.core.channels.list().map(({ id }) => id)).toEqual(before);
  });

  it('notifies every content owner for each audited object kind', async () => {
    const f = await fixture();
    const targets = [...f.targets, { kind: 'bot', objectId: 'bob-bot' }];
    for (const target of targets) await f.invoke('privateContentOpen', target);
    const records = f.log().records;
    expect(records).toHaveLength(targets.length);
    const notices = (human: HumanContext) =>
      f.core.channels
        .list()
        .filter((channel) => f.team.channelAccess.canRead(human, channel.id))
        .flatMap(({ id }) => f.core.channels.readMessages(id))
        .filter((message) => message.privateAccessNotice);
    for (const human of [alice, bob]) {
      const expected = records
        .filter((row) => row.ownerHumanIds.includes(human.humanId))
        .map((row) => expect.stringContaining(`opened your ${row.kind} “${row.objectName}”`));
      const received = notices(human).map(({ body }) => body);
      expect(received).toHaveLength(expected.length);
      expect(received).toEqual(expect.arrayContaining(expected));
    }
  });

  it('keeps private Channel content outside the channels.manageAll grant', async () => {
    const f = await fixture();
    const role = f.team.roles.create(owner, 'Channel manager', ['channels.manageAll']).role;
    f.team.roles.set(owner, bob.humanId, [role.roleId]);
    const target = f.targets[1];
    if (!target) throw new Error('missing-target');
    const args = { channelId: target.objectId };
    const invoke = (method: string, payload = {}) =>
      f.team.asMember('bob', (peer) => f.invoke(method, payload, peer));
    expect(await invoke('channelWorkbenchDirectory')).toEqual([]);
    await expect(invoke('channelMessages', args)).rejects.toBeDefined();
    await expect(invoke('privateContentOpen', target)).rejects.toMatchObject({
      code: 'permission-required',
    });
    await expect(
      invoke('channelHumanAdd', { ...args, humanId: bob.humanId }),
    ).rejects.toMatchObject({ code: 'channel-not-found' });
    await expect(
      invoke('channelVisibilitySet', { ...args, visibility: { kind: 'public' } }),
    ).rejects.toMatchObject({ code: 'channel-not-found' });
    expect(f.log().records).toHaveLength(0);
    f.team.channelAccess.addMember(alice, target.objectId, bob.humanId);
    expect(await invoke('channelWorkbenchDirectory')).toEqual([
      { id: target.objectId, name: 'Private group', visibility: 'private' },
    ]);
    await expect(invoke('channelMessages', args)).resolves.toBeDefined();
  });
});
