import { afterEach, expect, it } from 'vitest';
import { join } from 'node:path';
import { createSqliteChannelStore } from '../src/channels/sqlite-store.js';
import { commitOwnerTransfer } from '../src/team/member-lifecycle.js';
import { CHANNEL_APPROVAL_POLICY_MIGRATION } from '../src/database/migrations/channel-approval-policy.js';
import { OWNER_HUMAN_CONTEXT as owner } from '../src/humans/context.js';
import { activityListPushSource } from '../src/push/source.js';
import { DEFAULT_CHANNEL_POLICY } from '../src/team-policy/channel-contract.js';
import { admin, alice, bob, cleanup, fixture, masked, seed } from './team-approvals-fixtures.js';
import { createFakeRosterDomain } from './roster-fixture.js';

afterEach(cleanup);

it('keeps a migrated Channel’s approval behavior and its existing role rules', async () => {
  const f = fixture();
  f.team.channelAccess.addMember(bob, f.group.id, admin.humanId);
  const ordinary = await seed(f, 'tool', 'alice-bot', f.group.id, 'bot_send_message');
  const opaque = await seed(f, 'tool');
  const read = (human: typeof alice) =>
    f.invoke(human, 'channelMessages', { channelId: f.group.id });
  const statuses = () =>
    Promise.all(
      [alice, bob, owner, admin].map(async (human) => {
        const page = JSON.stringify(await read(human));
        return [
          page.includes('bot_send_message'),
          page.includes('"toolName":"bash"'),
          ...[ordinary, opaque].map((message) => {
            try {
              f.team.approvals.requireRequest(human, f.group.id, message.id);
              return true;
            } catch {
              return false;
            }
          }),
        ];
      }),
    );
  const before = await statuses();
  expect(before).toEqual([
    [true, false, true, false],
    [false, false, false, false],
    [true, true, true, true],
    [true, true, true, true],
  ]);
  f.database.transaction((db) => {
    db.prepare(`UPDATE channel_records SET permission_table_json = json_remove(
      json_set(permission_table_json, '$.overrides', json('[{"roleId":"member","actions":{"post":"deny"}}]')),
      '$.approvalMode', '$.everyone.seeApprovals', '$.everyone.decideApprovals') WHERE channel_id = ?`).run(
      f.group.id,
    );
    CHANNEL_APPROVAL_POLICY_MIGRATION.migrate(db);
  });
  expect(await statuses()).toEqual(before);
  expect(f.team.channelAccess.view(alice, f.group.id)).toMatchObject({
    policy: {
      approvalMode: 'legacy',
      everyone: { seeApprovals: 'allow', decideApprovals: 'deny' },
      overrides: [{ roleId: 'member', actions: { post: 'deny' } }],
    },
  });
  const policy = f.team.channelAccess.view(bob, f.group.id).policy;
  await f.invoke(bob, 'channelPolicySet', {
    channelId: f.group.id,
    policy: { ...policy, everyone: { ...policy.everyone, wakeBot: 'deny' } },
  });
  expect(await statuses()).toEqual(before);
});

it('keeps new Channel approvals masked until a manager changes an approval rule', async () => {
  const f = fixture();
  await f.roster.attach(createFakeRosterDomain().facility);
  const group = f.channels.createGroup(owner, {
    name: 'Approvals',
    members: ['alice-bot', 'owner-bot'],
  });
  for (const human of [alice, bob]) f.team.channelAccess.addMember(owner, group.id, human.humanId);
  const request = await seed(f, 'tool', 'alice-bot', group.id, 'bot_send_message');
  const policy = (seeApprovals: 'allow' | 'deny', decideApprovals: 'allow' | 'deny') =>
    f.invoke(owner, 'channelPolicySet', {
      channelId: group.id,
      policy: {
        ...DEFAULT_CHANNEL_POLICY,
        overrides: [{ roleId: 'member', actions: { seeApprovals, decideApprovals } }],
      },
    });
  const card = () =>
    f.invoke(bob, 'toolApprovalStatus', { channelId: group.id, messageId: request.id });
  const attempt = () =>
    f.invoke(bob, 'toolApprovalDecide', {
      channelId: group.id,
      messageId: request.id,
      outcome: 'allowed-once',
    });
  const push = () =>
    activityListPushSource(
      f.attention,
      () => undefined,
      () => ({
        toolName: 'bot_send_message',
        input: 'CONFIDENTIAL_INPUT',
        allowAlways: true,
      }),
    )
      .pending(bob)
      .items.find((item) => item.messageId === request.id);
  const readRules = () => f.invoke(bob, 'channelGet', { channelId: group.id });
  const legacy = {
    mode: 'legacy',
    see: 'eligible-deciders',
    decide: 'bot-owner-or-opaque-tools',
  };
  const snapshot = f.team.channelAccess.view(owner, group.id);
  expect(await readRules()).toMatchObject({
    policy: { ...DEFAULT_CHANNEL_POLICY, approvalMode: 'legacy' },
    approvalPolicy: legacy,
  });
  masked(await card());
  await expect(attempt()).rejects.toMatchObject({ code: 'approval-not-allowed' });
  expect(await f.invoke(bob, 'messageSearch', { text: 'CONFIDENTIAL' })).toMatchObject({
    hits: [],
  });
  expect(f.attention.list(bob, { category: 'action', search: 'CONFIDENTIAL' }).items).toEqual([]);
  masked(push(), request.id);
  expect(push()).not.toHaveProperty('preview');

  await f.invoke(owner, 'channelPolicySet', {
    channelId: group.id,
    policy: { ...snapshot.policy, everyone: { ...snapshot.policy.everyone, post: 'deny' } },
    expectedRevision: snapshot.policyRevision,
  });
  expect(await readRules()).toMatchObject({
    policy: { approvalMode: 'legacy', everyone: { post: 'deny' } },
    approvalPolicy: legacy,
  });
  masked(await card());
  await expect(attempt()).rejects.toMatchObject({ code: 'approval-not-allowed' });

  await policy('allow', 'deny');
  expect(await readRules()).toMatchObject({ approvalPolicy: { mode: 'channel' } });
  expect(await card()).toMatchObject({ approval: { masked: false, canDecide: false } });
  expect(await f.invoke(bob, 'messageSearch', { text: 'CONFIDENTIAL' })).toMatchObject({
    hits: [{ message: { id: request.id } }],
  });
  expect(push()).toMatchObject({ preview: expect.stringContaining('CONFIDENTIAL_INPUT') });
  expect(push()).not.toHaveProperty('categoryId');
  await expect(attempt()).rejects.toMatchObject({ code: 'approval-not-allowed' });
  await policy('deny', 'deny');
  const legacyWrite = {
    version: 1,
    everyone: {
      addMembers: 'allow',
      post: 'deny',
      mentionAll: 'allow',
      addBots: 'deny',
      editDetails: 'deny',
      wakeBot: 'allow',
    },
    overrides: [],
  };
  await f.invoke(owner, 'channelPolicySet', { channelId: group.id, policy: legacyWrite });
  masked(await f.invoke(bob, 'channelMessages', { channelId: group.id }), request.id);
  expect(await f.invoke(bob, 'messageSearch', { text: 'CONFIDENTIAL' })).toMatchObject({
    hits: [],
  });
  expect(f.attention.list(bob, { category: 'action', search: 'CONFIDENTIAL' }).items).toEqual([]);
  masked(push(), request.id);
  expect(push()).not.toHaveProperty('preview');
  await policy('deny', 'allow');
  expect(await card()).toMatchObject({ approval: { masked: false } });
  expect(() => f.team.approvals.requireRequest(bob, group.id, request.id)).not.toThrow();
  expect(() => f.team.approvals.requireRequest(admin, group.id, request.id)).toThrow();
  const connector = await seed(f, 'tool', 'owner-bot', group.id, 'connector_request');
  expect(() => f.team.approvals.requireRequest(bob, group.id, connector.id)).toThrow(
    'approval-not-allowed',
  );
  expect(() => f.team.approvals.requireRequest(owner, group.id, connector.id)).not.toThrow();
  const shell = await seed(f, 'tool', 'alice-bot', group.id);
  f.database.transaction((db) =>
    db
      .prepare(
        `UPDATE host_roles SET permissions_json = json_insert(permissions_json, '$[#]', 'bots.manageGrants') WHERE role_id = 'member'`,
      )
      .run(),
  );
  await expect(
    f.invoke(alice, 'toolApprovalDecide', {
      channelId: group.id,
      messageId: shell.id,
      outcome: 'allowed-once',
    }),
  ).rejects.toMatchObject({
    code: 'permission-required',
    details: { permission: 'approvals.opaqueTools' },
  });
});

it('enables Channel approval policy without changing any rules when explicitly requested', async () => {
  const f = fixture();
  const group = f.channels.createGroup(owner, { name: 'Opt in', members: [] });
  f.team.channelAccess.addMember(owner, group.id, bob.humanId);
  const { policy, policyRevision } = f.team.channelAccess.view(owner, group.id);
  await f.invoke(owner, 'channelPolicySet', {
    channelId: group.id,
    policy: { ...policy, approvalMode: 'channel' },
    expectedRevision: policyRevision,
  });
  expect(await f.invoke(bob, 'channelGet', { channelId: group.id })).toMatchObject({
    policy: { ...DEFAULT_CHANNEL_POLICY, approvalMode: 'channel' },
    approvalPolicy: {
      mode: 'channel',
      see: 'channel-policy-or-eligible-deciders',
      decide: 'channel-policy-or-bot-owner-or-opaque-tools',
    },
  });
});

it('shows an unattended tool request in the Bot owner’s Activity with masked details', async () => {
  const f = fixture();
  f.team.bots.setVisibility(owner, 'alice-bot', {
    kind: 'public',
    audience: { kind: 'everyone' },
  });
  const { role } = f.team.roles.create(owner, 'Request audience', []);
  f.team.roles.set(owner, alice.humanId, ['member', role.roleId]);
  const group = f.channels.createGroup(bob, {
    name: 'Unattended requests',
    members: ['alice-bot'],
  });
  await f.invoke(bob, 'channelPolicySet', {
    channelId: group.id,
    policy: { ...DEFAULT_CHANNEL_POLICY, approvalMode: 'channel' },
  });
  f.team.channelAccess.visibilitySet(bob, group.id, { kind: 'roles', roleIds: [role.roleId] });
  const request = await seed(f, 'tool', 'alice-bot', group.id);
  f.team.roles.set(owner, alice.humanId, ['member']);
  const attention = () => f.attention.list(alice, { category: 'action' }).items;
  masked(attention(), request.id);
  expect(() => f.team.approvals.requireRequest(alice, group.id, request.id)).toThrow(
    'approval-not-allowed',
  );
  f.team.channelAccess.addMember(bob, group.id, admin.humanId);
  expect(attention()).not.toContainEqual(expect.objectContaining({ messageId: request.id }));
  await f.channels.appendMessage(admin, group.id, {
    id: request.id + '-decision',
    at: new Date().toISOString(),
    author: { kind: 'human', humanId: admin.humanId, displayName: 'Admin' },
    body: 'Rejected',
    replyTo: request.id,
    toolApprovalDecision: {
      requestMessageId: request.id,
      outcome: 'rejected',
      decidedBy: { humanId: admin.humanId },
    },
  });
  expect(f.channels.toolApprovalHistory?.('alice-bot', { limit: 10 })).toHaveLength(1);
  expect(await f.invoke(alice, 'toolApprovalHistory', { slug: 'alice-bot' })).toEqual({
    entries: [],
  });
});

it('lets only the Host Owner see and decide a member Bot’s connector request in the Owner DM', async () => {
  const f = fixture();
  const dm = f.channels.getOrCreateDm(owner, 'alice-bot', 'Alice Bot')!;
  await expect(
    f.channels.appendMessage(owner, dm.id, {
      id: 'ordinary-message',
      author: { kind: 'bot', slug: 'alice-bot' },
      at: new Date().toISOString(),
      body: 'Ordinary bot message',
    }),
  ).rejects.toThrow('bot-channel-access-denied');
  const request = await seed(f, 'tool', 'alice-bot', dm.id, 'connector_request');
  const activity = (human: typeof owner) =>
    f.attention.list(human, { category: 'action' }).items.map((item) => item.messageId);
  const push = (human: typeof owner) =>
    activityListPushSource(f.attention, () => undefined)
      .pending(human)
      .items.map((item) => item.messageId);
  expect(activity(owner)).toContain(request.id);
  expect(push(owner)).toContain(request.id);
  expect(JSON.stringify(await f.invoke(owner, 'channelMessages', { channelId: dm.id }))).toContain(
    '"toolName":"connector_request"',
  );
  expect(f.team.approvals.card(owner, dm.id, request)).toMatchObject({ masked: false });
  expect(() => f.team.approvals.requireRequest(owner, dm.id, request.id)).not.toThrow();
  for (const member of [alice, bob, admin]) {
    expect(activity(member)).not.toContain(request.id);
    expect(push(member)).not.toContain(request.id);
    expect(f.team.approvals.card(member, dm.id, request)).toMatchObject({ masked: true });
    expect(() => f.team.approvals.requireRequest(member, dm.id, request.id)).toThrow(
      'approval-not-allowed',
    );
  }
  const memberDm = f.channels.getOrCreateDm(bob, 'alice-bot', 'Alice Bot')!;
  expect(f.team.approvals.isHostOwnerRequestDm(memberDm, request)).toBe(false);
  const toolApprovalRequest = request.toolApprovalRequest;
  if (!toolApprovalRequest) throw new Error('Missing fixture request');
  expect(f.team.approvals.isHostOwnerRequestDm(dm, request)).toBe(true);
  expect(
    f.team.approvals.isHostOwnerRequestDm(dm, {
      ...request,
      author: { kind: 'bot', slug: 'owner-bot' },
    }),
  ).toBe(false);
  expect(
    f.team.approvals.isHostOwnerRequestDm(dm, {
      ...request,
      toolApprovalRequest: { ...toolApprovalRequest, toolName: 'im_connect' },
    }),
  ).toBe(false);
  const historical = createSqliteChannelStore({
    database: f.database,
    rootDir: join(f.root, 'channels'),
  });
  await historical.appendMessage(owner, dm.id, {
    ...request,
    id: 'ordinary-cross-owner-approval',
    toolApprovalRequest: { ...toolApprovalRequest, toolName: 'bash' },
  });
  await historical.appendMessage(owner, dm.id, {
    ...request,
    id: 'im-connect',
    toolApprovalRequest: { ...toolApprovalRequest, toolName: 'im_connect' },
  });
  expect(() => f.team.approvals.requireRequest(owner, dm.id, 'im-connect')).toThrow(
    'approval-not-allowed',
  );
  f.active.push('ordinary-cross-owner-approval');
  expect(activity(owner)).not.toContain('ordinary-cross-owner-approval');
  expect(push(owner)).not.toContain('ordinary-cross-owner-approval');
  f.database.transaction((db) =>
    db.prepare("UPDATE humans SET status = 'suspended' WHERE human_id = ?").run(alice.humanId),
  );
  await expect(
    f.channels.appendMessage(owner, dm.id, { ...request, id: 'inactive-bot-request' }),
  ).rejects.toThrow('bot-principal-inactive');
  commitOwnerTransfer(f.database, owner.humanId, bob.humanId, new Date().toISOString());
  expect(activity(owner)).not.toContain(request.id);
  expect(push(owner)).not.toContain(request.id);
});
