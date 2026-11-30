import fc from 'fast-check';
import { expect, it, vi } from 'vitest';
import { createBridgeMethods } from '../src/bridge/methods.js';
import { runHostPreferenceCommand } from '../src/cli/cli-host-preferences.js';
import { CliLiveError } from '../src/cli/cli-live-error.js';
import { OWNER_HUMAN_CONTEXT as owner } from '../src/humans/context.js';
import { cliEffects } from '../src/kernel/cli-effects.js';
import { ALL_PERMISSIONS } from '../src/team-policy/permissions.js';
import { toolApprovalRequired } from '../src/workspaces/tool-effects.js';
import { teamModelFixture } from './team-model-fixture.js';

const SHARED = { autoAcceptGroupInvites: true, botHopLimit: 128 };
const OWNER_ONLY = {
  assignmentConcurrencyLimit: 8,
  developerMode: false,
  showBotSessions: true,
  showApprovalReviewSessions: false,
};

function fixture(permissions: readonly string[] = []) {
  const base = teamModelFixture();
  let stored: Record<string, unknown> = { sendKey: 'enter', sortModes: { pinned: 'manual' } };
  let revision = 3;
  const update = vi.fn(async (_ns: string, patch: object, expected: number) => {
    if (expected !== revision)
      throw Object.assign(new Error('conflict'), { code: 'SETTINGS_CONFLICT' });
    stored = { ...stored, ...patch };
    revision += 1;
  });
  const deps = {
    ...base.deps,
    hostPreferenceSettings: () => ({
      describe: () => [
        { ns: 'deepseek', value: { apiKey: 'private' }, revision: 1 },
        { ns: 'botharness-client', value: stored, revision },
      ],
      update,
    }),
  };
  const { role } = base.team.roles.create(owner, 'Settings', [...permissions]);
  base.team.roles.set(owner, base.member.humanId, [role.roleId]);
  return {
    ...base,
    role,
    deps,
    update,
    stored: () => stored,
    bump: () => {
      revision += 1;
    },
    revision: () => revision,
    as: (human: Parameters<typeof createBridgeMethods>[0]) => createBridgeMethods(human, deps),
  };
}

it('gives a team.settings member the two collaboration preferences and the Owner all six', async () => {
  const f = fixture(['team.settings']);
  expect(await f.as(f.member).hostPreferences({})).toEqual({
    ok: true,
    value: { revision: 3, values: SHARED },
  });
  expect(await f.as(owner).hostPreferences({})).toEqual({
    ok: true,
    value: { revision: 3, values: { ...SHARED, ...OWNER_ONLY } },
  });
});

it('refuses members without team.settings and every Bot caller', async () => {
  const without = fixture(ALL_PERMISSIONS.filter((permission) => permission !== 'team.settings'));
  const write = { expectedRevision: 3, patch: { botHopLimit: 9 } };
  const all = fixture([...ALL_PERMISSIONS]);
  for (const [f, methods] of [
    [without, without.as(without.member)],
    [all, all.as({ ...all.member, caller: 'bot' })],
    [all, all.as({ ...owner, caller: 'bot' })],
  ] as const) {
    for (const result of [
      await methods.hostPreferences({}),
      await methods.hostPreferencesSet(write),
    ])
      expect(result).toMatchObject({ ok: false, error: { code: 'permission-required' } });
    expect(f.update).not.toHaveBeenCalled();
  }
});

it('writes every field of a patch or none, whoever calls and whatever the patch holds', async () => {
  const f = fixture();
  const known = { ...SHARED, ...OWNER_ONLY };
  const value = fc.oneof(
    fc.boolean(),
    fc.integer({ min: -2, max: 1200 }),
    fc.double(),
    fc.string(),
    fc.constant(null),
  );
  const patch = fc.dictionary(
    fc.oneof(
      fc.constantFrom(...Object.keys(known)),
      fc.constantFrom('sendKey', 'settingsPins', 'nativeSessionAttention', '__proto__', 'x'),
    ),
    value,
    { maxKeys: 4 },
  );
  const valid = (key: string, entry: unknown) => {
    if (key === 'botHopLimit')
      return Number.isInteger(entry) && Number(entry) >= 1 && Number(entry) <= 1000;
    if (key === 'assignmentConcurrencyLimit')
      return Number.isInteger(entry) && Number(entry) >= 1 && Number(entry) <= 32;
    return Object.hasOwn(known, key) && typeof entry === 'boolean';
  };
  await fc.assert(
    fc.asyncProperty(
      fc.boolean(),
      fc.subarray([...ALL_PERMISSIONS]),
      fc.boolean(),
      patch,
      async (asOwner, permissions, stale, changes) => {
        f.team.roles.update(owner, f.role.roleId, { permissions });
        const before = f.stored();
        const result = await f.as(asOwner ? owner : f.member).hostPreferencesSet({
          expectedRevision: f.revision() - (stale ? 1 : 0),
          patch: changes,
        });
        const entries = Object.entries(changes);
        const accepted =
          !stale &&
          entries.length > 0 &&
          entries.every(
            ([key, entry]) =>
              valid(key, entry) &&
              (asOwner || (Object.hasOwn(SHARED, key) && permissions.includes('team.settings'))),
          );
        expect(result.ok).toBe(accepted);
        expect(f.stored()).toEqual(accepted ? { ...before, ...changes } : before);
      },
    ),
  );
});

it('names the refusal and never overwrites a newer value', async () => {
  const f = fixture(['team.settings']);
  const methods = f.as(f.member);
  expect(
    await methods.hostPreferencesSet({
      expectedRevision: 3,
      patch: { botHopLimit: 9, developerMode: true },
    }),
  ).toMatchObject({
    ok: false,
    error: { code: 'permission-required', details: { permission: 'owner' } },
  });
  for (const payload of [
    { expectedRevision: 3, patch: {} },
    { expectedRevision: 3, patch: { sendKey: 'enter' } },
    { expectedRevision: 3, patch: { botHopLimit: 0 } },
    { expectedRevision: 3, patch: { botHopLimit: 9 }, ns: 'deepseek' },
    { patch: { botHopLimit: 9 } },
  ])
    expect(await methods.hostPreferencesSet(payload)).toMatchObject({
      ok: false,
      error: { code: 'invalid-input' },
    });
  f.update.mockImplementationOnce(async () => {
    f.bump();
    throw Object.assign(new Error('conflict'), { code: 'SETTINGS_CONFLICT' });
  });
  for (const expectedRevision of [3, 3])
    expect(
      await methods.hostPreferencesSet({ expectedRevision, patch: { botHopLimit: 9 } }),
    ).toMatchObject({ ok: false, error: { code: 'stale-revision' } });
  f.update.mockRejectedValueOnce(new Error('/private/path'));
  const failed = await methods.hostPreferencesSet({
    expectedRevision: 4,
    patch: { botHopLimit: 9 },
  });
  expect(failed).toMatchObject({ ok: false, error: { code: 'settings-write-failed' } });
  expect(JSON.stringify(failed)).not.toContain('private');
  expect(
    await methods.hostPreferencesSet({ expectedRevision: 4, patch: { botHopLimit: 9 } }),
  ).toEqual({
    ok: true,
    value: { revision: 5, values: { autoAcceptGroupInvites: true, botHopLimit: 9 } },
  });
});

it('reports unavailable settings instead of defaults', async () => {
  const methods = createBridgeMethods(owner, teamModelFixture().deps);
  expect(await methods.hostPreferences({})).toMatchObject({
    ok: false,
    error: { code: 'settings-unavailable' },
  });
});

it('runs the same pair from the CLI', async () => {
  const calls: unknown[] = [];
  const connect = async () => async (method: string, payload: object) => {
    calls.push([method, payload]);
    return { revision: 7, values: {} };
  };
  await runHostPreferenceCommand('host-preferences', [], {}, connect);
  await runHostPreferenceCommand(
    'host-preferences-set',
    [],
    { 'auto-accept-invites': 'off', 'bot-hop-limit': '12', 'expected-revision': '3' },
    connect,
  );
  await runHostPreferenceCommand(
    'host-preferences-set',
    [],
    {
      'assignment-limit': '4',
      'developer-mode': 'on',
      'show-bot-sessions': 'off',
      'show-review-sessions': 'on',
    },
    connect,
  );
  expect(calls).toEqual([
    ['hostPreferences', {}],
    [
      'hostPreferencesSet',
      {
        input: { expectedRevision: 3, patch: { autoAcceptGroupInvites: false, botHopLimit: 12 } },
      },
    ],
    ['hostPreferences', {}],
    [
      'hostPreferencesSet',
      {
        input: {
          expectedRevision: 7,
          patch: {
            assignmentConcurrencyLimit: 4,
            developerMode: true,
            showBotSessions: false,
            showApprovalReviewSessions: true,
          },
        },
      },
    ],
  ]);
  const before = calls.length;
  for (const [command, rest, values] of [
    ['host-preferences', ['x'], {}],
    ['host-preferences', [], { 'bot-hop-limit': '2' }],
    ['host-preferences-set', [], {}],
    ['host-preferences-set', [], { 'auto-accept-invites': 'yes' }],
    ['host-preferences-set', [], { 'bot-hop-limit': '1.5' }],
    ['host-preferences-set', [], { 'bot-hop-limit': '2', 'expected-revision': 'new' }],
  ] as const)
    await expect(
      runHostPreferenceCommand(command, [...rest], values, connect),
    ).rejects.toBeInstanceOf(CliLiveError);
  expect(calls).toHaveLength(before);
});

it('asks the Human for session visibility and developer mode, like other management calls', () => {
  const effects = (...flags: string[]) => cliEffects(['host-preferences-set', ...flags]);
  for (const flags of [
    ['--auto-accept-invites', 'on'],
    ['--bot-hop-limit', '4'],
    ['--assignment-limit', '4'],
  ])
    expect(effects(...flags)).toMatchObject({ changes: 'reversible' });
  expect(effects('--auto-accept-invites', 'on', '--bot-hop-limit', '4')?.authority).toBeUndefined();
  for (const flag of ['--developer-mode', '--show-bot-sessions', '--show-review-sessions'])
    for (const argv of [[flag, 'on'], [`${flag}=on`], ['--bot-hop-limit', '4', flag, 'off']])
      expect(effects(...argv)?.authority, argv.join(' ')).toBe('management');
  const asks = (command: string, ...flags: string[]) =>
    toolApprovalRequired(
      `deepseekbot ${command}`,
      { command, patch: { argv: [command, ...flags] } },
      false,
    );
  expect(asks('host-preferences-set', '--bot-hop-limit', '4')).toBe(false);
  expect(asks('host-preferences-set', '--bot-hop-limit', '4', '--developer-mode', 'on')).toBe(true);
});
