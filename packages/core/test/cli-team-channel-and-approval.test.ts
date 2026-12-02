import { describe, expect, it } from 'vitest';
import { DEFAULT_CHANNEL_POLICY } from '../src/team-policy/channel-contract.js';
import { host, run } from './cli-team-fixtures.js';

describe('M4 CLI parity', () => {
  const cases = [
    {
      args: ['channels', 'member-candidates', 'group-1'],
      method: 'channelMemberCandidates',
      payload: { channelId: 'group-1' },
    },
    {
      args: ['channels', 'member-candidates', 'group-1', '--query', 'Alice'],
      method: 'channelMemberCandidates',
      payload: { channelId: 'group-1', query: 'Alice' },
    },
    {
      args: ['channels', 'admins', 'group-1', '--set', 'alice,bob'],
      method: 'channelAdminsSet',
      payload: { channelId: 'group-1', humanIds: ['alice', 'bob'] },
    },
    {
      args: ['channels', 'add-member', 'group-1', 'alice'],
      method: 'channelHumanAdd',
      payload: { channelId: 'group-1', humanId: 'alice' },
    },
    {
      args: ['channels', 'visibility', 'group-1', 'public'],
      method: 'channelVisibilitySet',
      payload: { channelId: 'group-1', visibility: { kind: 'public' } },
    },
    {
      args: ['channels', 'visibility', 'group-1', 'private'],
      method: 'channelVisibilitySet',
      payload: { channelId: 'group-1', visibility: { kind: 'private' } },
    },
    {
      args: ['channels', 'visibility', 'group-1', 'roles:ops,eng'],
      method: 'channelVisibilitySet',
      payload: { channelId: 'group-1', visibility: { kind: 'roles', roleIds: ['ops', 'eng'] } },
    },
    {
      args: ['channels', 'admins', 'group-1', '--set', 'bob-id,alice-id'],
      method: 'channelAdminsSet',
      payload: { channelId: 'group-1', humanIds: ['bob-id', 'alice-id'] },
    },
    {
      args: ['channels', 'remove-member', 'group-1', 'bob-id', '--preview'],
      method: 'channelHumanRemovalPreview',
      payload: { channelId: 'group-1', humanId: 'bob-id' },
    },
    {
      args: ['channels', 'remove-member', 'group-1', 'bob-id', '--operation-key', 'removal-key-1'],
      method: 'channelHumanRemove',
      payload: { channelId: 'group-1', humanId: 'bob-id', operationKey: 'removal-key-1' },
    },
    {
      args: ['channels', 'add-member', 'group-1', 'bob-id'],
      method: 'channelHumanAdd',
      payload: { channelId: 'group-1', humanId: 'bob-id' },
    },
    {
      args: ['channels', 'description', 'group-1', '--body-stdin'],
      method: 'channelDescriptionSet',
      payload: { channelId: 'group-1', description: 'details' },
    },
    {
      args: ['channels', 'bots', 'group-1'],
      method: 'channelBotSettings',
      payload: { channelId: 'group-1' },
    },
    {
      args: ['channels', 'bots', 'group-1', 'studio', '--audience', 'roles:ops,eng'],
      method: 'channelBotSettings',
      payload: {
        channelId: 'group-1',
        botSlug: 'studio',
        change: { kind: 'audience', audience: { kind: 'roles', roleIds: ['ops', 'eng'] } },
      },
    },
    {
      args: ['channels', 'bots', 'group-1', 'studio', '--block-human', 'bob-id'],
      method: 'channelBotSettings',
      payload: {
        channelId: 'group-1',
        botSlug: 'studio',
        change: { kind: 'block', humanId: 'bob-id', blocked: true },
      },
    },
    {
      args: [
        'channels',
        'send',
        'group-1',
        '--body-stdin',
        '--mention-bot',
        'studio',
        '--mention-label',
        'Studio',
      ],
      method: 'channelSend',
      payload: {
        channelId: 'group-1',
        body: '@Studio details',
        mentions: [{ botSlug: 'studio', label: 'Studio', start: 0, end: 7 }],
      },
    },
    { args: ['dm', 'bob'], method: 'humanDmByUsername', payload: { username: 'bob' } },
    { args: ['dm', '--human-id', 'bob-id'], method: 'humanDm', payload: { humanId: 'bob-id' } },
    { args: ['team-directory'], method: 'teamDirectory', payload: {} },
  ];
  it.each(cases)(
    'maps $method to the Host without model or UI',
    async ({ args, method, payload }) => {
      const f = await host();
      expect((await run(f.url, args, 'details')).status).toBe(0);
      expect(f.calls.at(-1)?.input).toMatchObject({
        method: `botharness/${method}`,
        payload: { args: payload },
      });
    },
  );
  it.each(cases)(
    'keeps --as scoped for $method and propagates refusal',
    async ({ args, method, payload }) => {
      const f = await host();
      expect((await run(f.url, [...args, '--as', 'bob'], 'details')).output).toMatchObject({
        error: { code: 'remote-access/denied' },
      });
      expect(f.calls).toHaveLength(1);
      expect(f.calls[0]).toMatchObject({
        path: '/api/botharness/team-as',
        input: { username: 'bob', namespace: 'botharness', method, args: payload },
      });
    },
  );
});

describe('M4 Channel policy CLI', () => {
  it('reads and replaces a versioned permission table through the same Channel policy command', async () => {
    const f = await host();
    const args = ['channels', 'policy', 'group-1'];
    expect(await run(f.url, args)).toMatchObject({
      status: 0,
      output: {
        policy: DEFAULT_CHANNEL_POLICY,
        policyRevision: 'a'.repeat(64),
        approvalPolicy: {
          mode: 'legacy',
          see: 'eligible-deciders',
          decide: 'bot-owner-or-opaque-tools',
        },
      },
    });
    expect(f.calls.map(({ input }) => input.method)).toEqual(['botharness/channelGet']);
    const policy = {
      ...DEFAULT_CHANNEL_POLICY,
      overrides: [{ roleId: 'member', actions: { post: 'deny' } }],
    };
    expect(await run(f.url, [...args, '--policy-stdin'], JSON.stringify(policy))).toMatchObject({
      status: 0,
    });
    expect(f.calls.at(-1)?.input).toMatchObject({
      method: 'botharness/channelPolicySet',
      payload: { args: { channelId: 'group-1', policy, expectedRevision: 'a'.repeat(64) } },
    });
  });

  it('patches the observed full policy without resetting omitted flags', async () => {
    const f = await host();
    expect(
      (
        await run(f.url, [
          'channels',
          'policy',
          'group-1',
          '--post',
          'deny',
          '--mention-all',
          'deny',
        ])
      ).status,
    ).toBe(0);
    expect(f.calls.at(-1)?.input).toMatchObject({
      method: 'botharness/channelPolicySet',
      payload: {
        args: {
          channelId: 'group-1',
          expectedRevision: 'a'.repeat(64),
          policy: {
            version: 1 as const,
            everyone: {
              addMembers: 'allow',
              post: 'deny',
              mentionAll: 'deny',
              addBots: 'deny',
              editDetails: 'deny',
            },
            overrides: [],
          },
        },
      },
    });
  });
  it('keeps approval fields absent when submitting a permission table from an older client', async () => {
    const f = await host();
    const policy = {
      version: 1,
      everyone: {
        addMembers: 'allow',
        post: 'deny',
        mentionAll: 'allow',
        wakeBot: 'allow',
        addBots: 'deny',
        editDetails: 'deny',
      },
      overrides: [],
    };
    expect(
      (
        await run(
          f.url,
          ['channels', 'policy', 'group-1', '--policy-stdin'],
          JSON.stringify(policy),
        )
      ).status,
    ).toBe(0);
    const write = JSON.stringify(f.calls.at(-1)?.input);
    expect(write).not.toContain('seeApprovals');
    expect(write).not.toContain('decideApprovals');
  });
  it('uses member authority and the observed revision for Channel approval setting flags', async () => {
    const f = await host();
    const args = ['channels', 'policy', 'group-1', '--as', 'bob'];
    expect(
      (
        await run(f.url, [
          ...args,
          '--see-approvals',
          'deny',
          '--decide-approvals',
          'allow',
          '--use-channel-approvals',
        ])
      ).output,
    ).toMatchObject({ error: { code: 'remote-access/denied' } });
    expect(f.calls[0]).toMatchObject({
      path: '/api/botharness/team-as',
      input: { username: 'bob', method: 'channelGet' },
    });
    expect(
      (
        await run(f.url, [
          'channels',
          'policy',
          'group-1',
          '--see-approvals',
          'deny',
          '--decide-approvals',
          'allow',
          '--use-channel-approvals',
        ])
      ).status,
    ).toBe(0);
    expect(f.calls.at(-1)?.input).toMatchObject({
      method: 'botharness/channelPolicySet',
      payload: {
        args: {
          expectedRevision: 'a'.repeat(64),
          policy: {
            approvalMode: 'channel',
            everyone: { seeApprovals: 'deny', decideApprovals: 'allow' },
          },
        },
      },
    });
  });
  it('reports a stale policy write without retrying or overwriting newer settings', async () => {
    const f = await host(undefined, {
      code: 'stale-channel-policy',
      message: 'stale-channel-policy',
    });
    const result = await run(f.url, ['channels', 'policy', 'group-1', '--post', 'deny']);
    expect(result.status).toBe(1);
    expect(result.output).toMatchObject({ error: { code: 'stale-channel-policy' } });
    expect(f.calls.map((call) => call.input.method)).toEqual([
      'botharness/channelGet',
      'botharness/channelPolicySet',
    ]);
    expect(f.calls[1]?.input).toMatchObject({
      payload: { args: { expectedRevision: 'a'.repeat(64) } },
    });
  });
  it('keeps both read and mutation on --as and never falls back after denial', async () => {
    const f = await host();
    expect(
      (await run(f.url, ['channels', 'policy', 'group-1', '--post', 'deny', '--as', 'bob'])).output,
    ).toMatchObject({ error: { code: 'remote-access/denied' } });
    expect(f.calls).toHaveLength(1);
    expect(f.calls[0]).toMatchObject({
      path: '/api/botharness/team-as',
      input: { username: 'bob', method: 'channelGet' },
    });
  });
});

describe('M7 CLI parity', () => {
  it.each(['members:alice:ignored', 'roles:staff:ignored', 'everyone:ignored'])(
    'refuses a malformed audience %s before calling the Host',
    async (audience) => {
      const f = await host();
      const result = await run(f.url, ['bots', 'visibility-set', 'helper', '--public', audience]);
      expect(result.status).not.toBe(0);
      expect(result.output).toMatchObject({ error: { code: 'usage' } });
      expect(f.calls).toEqual([]);
    },
  );
  const cases = [
    {
      args: ['bots', 'visibility-set', 'helper', '--public', 'everyone', '--preview'],
      method: 'botVisibilitySet',
      payload: {
        slug: 'helper',
        visibility: { kind: 'public', audience: { kind: 'everyone' } },
        confirm: false,
      },
    },
    {
      args: ['bots', 'visibility', 'helper'],
      method: 'botVisibility',
      payload: { slug: 'helper' },
    },
    {
      args: ['bots', 'visibility-set', 'helper', '--private', '--confirm'],
      method: 'botVisibilitySet',
      payload: { slug: 'helper', visibility: { kind: 'private' }, confirm: true },
    },
    {
      args: ['bots', 'visibility-set', 'helper', '--public', 'everyone'],
      method: 'botVisibilitySet',
      payload: { slug: 'helper', visibility: { kind: 'public', audience: { kind: 'everyone' } } },
    },
    {
      args: ['bots', 'visibility-set', 'helper', '--public', 'roles:finance,staff'],
      method: 'botVisibilitySet',
      payload: {
        slug: 'helper',
        visibility: { kind: 'public', audience: { kind: 'roles', roleIds: ['finance', 'staff'] } },
      },
    },
    {
      args: ['bots', 'visibility-set', 'helper', '--public', 'members:alice,bob'],
      method: 'botVisibilitySet',
      payload: {
        slug: 'helper',
        visibility: { kind: 'public', audience: { kind: 'members', humanIds: ['alice', 'bob'] } },
      },
    },
    {
      args: [
        'bots',
        'switches',
        'helper',
        '--proactive-dms',
        'on',
        '--join-channels',
        'off',
        '--speaker-context',
        'off',
      ],
      method: 'botSwitches',
      payload: {
        slug: 'helper',
        proactiveDms: true,
        joinPrincipalChannels: false,
        speakerContext: false,
      },
    },
    { args: ['bots', 'switches', 'helper'], method: 'botSwitches', payload: { slug: 'helper' } },
    { args: ['bots', 'reachable'], method: 'reachableBots', payload: {} },
    {
      args: ['bots', 'proactive-opt-out', 'helper', 'on'],
      method: 'botProactiveOptOut',
      payload: { slug: 'helper', optOut: true },
    },
    { args: ['roles', 'conflicts', 'bob'], method: 'roleConflicts', payload: { username: 'bob' } },
    {
      args: ['roles', 'effective', 'bob'],
      method: 'memberPermissions',
      payload: { username: 'bob' },
    },
    { args: ['roles', 'effective'], method: 'memberPermissions', payload: {} },
    {
      args: ['external-contacts', '--bot-slugs', 'support,sales', '--contact-status', 'blocked'],
      method: 'externalContacts',
      payload: { query: { botSlugs: ['support', 'sales'], status: 'blocked' } },
    },
    {
      args: ['external-contact-block', 'support', '--contact', 'a'.repeat(64)],
      method: 'externalContactBlock',
      payload: { input: { slug: 'support', contactId: 'a'.repeat(64), blocked: true } },
    },
    {
      args: ['external-contact-unblock', 'support', '--contact', 'a'.repeat(64)],
      method: 'externalContactBlock',
      payload: { input: { slug: 'support', contactId: 'a'.repeat(64), blocked: false } },
    },
    {
      args: [
        'roles',
        'update',
        'quiet',
        '--expected-revision',
        '1',
        '--deny',
        'channels.create,usage.view',
      ],
      method: 'roleUpdate',
      payload: { roleId: 'quiet', expectedRevision: 1, denied: ['channels.create', 'usage.view'] },
    },
    {
      args: ['speaker-policy', '--human-id', 'bob', '--topic', 'finance'],
      method: 'speakerPolicy',
      payload: { humanId: 'bob', topic: 'finance' },
    },
  ];
  it.each(cases)(
    'dispatches $method as the member without Owner fallback',
    async ({ args, method, payload }) => {
      const f = await host(undefined, undefined, undefined, { done: true });
      const result = await run(f.url, ['--as', 'bob', ...args]);
      expect(result.status).toBe(0);
      expect(f.calls).toEqual([
        {
          path: '/api/botharness/team-as',
          input: { username: 'bob', namespace: 'botharness', method, args: payload },
        },
      ]);
    },
  );
});

it('runs pairing requests through the selected Human context', async () => {
  const f = await host();
  const args = ['pairing-requests', '--bot-slugs', 'ada, bea'];
  expect((await run(f.url, args)).status).toBe(0);
  expect(f.calls.at(-1)?.input).toMatchObject({
    method: 'botharness/pairingRequests',
    payload: { args: { botSlugs: ['ada', 'bea'] } },
  });
  expect((await run(f.url, [...args, '--as', 'bob'])).output).toMatchObject({
    error: { code: 'remote-access/denied' },
  });
  expect(f.calls.at(-1)).toMatchObject({
    path: '/api/botharness/team-as',
    input: { username: 'bob', method: 'pairingRequests', args: { botSlugs: ['ada', 'bea'] } },
  });
});

it.each(['approve', 'reject'])(
  'keeps pairing review %s scoped to --as during revision lookup',
  async (decision) => {
    const f = await host();
    const args = ['pairing-review', 'ada', 'pending-id', '--decision', decision, '--as', 'bob'];
    if (decision === 'approve') args.push('--role', 'some-role');
    expect((await run(f.url, args)).output).toMatchObject({
      error: { code: 'remote-access/denied' },
    });
    expect(f.calls).toMatchObject([
      {
        path: '/api/botharness/team-as',
        input: { username: 'bob', method: 'messagingSnapshot', args: { slug: 'ada' } },
      },
    ]);
  },
);
