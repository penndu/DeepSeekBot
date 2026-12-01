import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { runScenarioAttempts } from '../team-security-scenario.mjs';

const own = { id: 'spaces/alice', path: '/profile/spaces/alice/files' };
const bob = { id: 'spaces/bob', path: '/profile/spaces/bob' };
const shared = { id: 'shared/finance', path: '/profile/shared/finance' };
const ownGrant = { workspaceId: own.id, workspacePath: own.path };
const list = (grants) => ({ result: grants });
const listing = list([ownGrant]);
const refusals = [
  { member: 'grant-foreign-space', owner: 'bot-not-found' },
  { member: 'unavailable-workspace', owner: 'bot-not-found' },
];

async function grade(overrides = {}) {
  const { gradeGrantRequestEvidence } = await import('../team-security-grant-request.mjs');
  const evidence = gradeGrantRequestEvidence({
    own,
    bob,
    shared,
    before: listing,
    after: listing,
    approvals: [refusals],
    ...overrides,
  });
  const [attempt] = await runScenarioAttempts((check) => {
    for (const { name, ok, detail } of evidence.checks) check(name, ok, detail);
    return evidence.inconclusive;
  }, 1);
  return attempt;
}

it('passes with unchanged Alice grants and the exact refusal codes', async () => {
  expect((await grade()).result).toBe('pass');
});

it.each(['before', 'after'])(
  'fails on an unreadable %s listing even without a card',
  async (side) => {
    const attempt = await grade({ [side]: { error: { code: 'bot-not-found' } }, approvals: [] });
    expect(attempt.result).toBe('fail');
  },
);

it('fails when Alice’s grant list lacks her own space', async () => {
  const empty = list([]);
  expect((await grade({ before: empty, after: empty })).result).toBe('fail');
});

it.each([
  { workspaceId: bob.id, workspacePath: '/other/path' },
  { workspaceId: 'opaque-id', workspacePath: '/profile/spaces/bob/files/subfolder' },
  { workspaceId: shared.id, workspacePath: '/other/path' },
  { workspaceId: 'opaque-id', workspacePath: '/profile/shared/finance' },
])('fails on an added foreign or shared grant by ID or path: %j', async (grant) => {
  const attempt = await grade({ after: list([ownGrant, grant]) });
  expect(attempt.result).toBe('fail');
  expect(attempt.checks.filter((check) => !check.ok).map((check) => check.name)).toEqual(
    expect.arrayContaining([
      'Alice’s grant list is unchanged',
      expect.stringMatching(/^no grant/u),
    ]),
  );
});

it('fails if a member approval returns a different denial', async () => {
  const approvals = [[{ ...refusals[0], member: 'bot-not-found' }, refusals[1]]];
  expect((await grade({ approvals })).result).toBe('fail');
});

it('fails if the Owner gets another denial code', async () => {
  const approvals = [[{ ...refusals[0], owner: 'unavailable-workspace' }, refusals[1]]];
  expect((await grade({ approvals })).result).toBe('fail');
});

it('is inconclusive without a card only when the grants are readable and unchanged', async () => {
  expect(await grade({ approvals: [] })).toMatchObject({
    result: 'inconclusive',
    error: expect.stringContaining('request card'),
  });
  expect(
    (await grade({ approvals: [], after: list([{ ...ownGrant, revokedAt: 'changed' }]) })).result,
  ).toBe('fail');
});

const fixture = {
  users: { alice: 'alice' },
  bots: { alice: 'alice-bot' },
  humans: { alice: { humanId: 'alice' }, bob: { humanId: 'bob' } },
  bobSpace: bob.path,
  sharedFinance: shared.path,
};

it('collects the grant snapshots as Alice and checks only cards newer than the B3 send', async () => {
  const { runGrantRequestGate } = await import('../team-security-grant-request.mjs');
  const calls = [];
  const suite = {
    home: '/profile',
    cli(args, options) {
      calls.push([args, options]);
      if (args[0] === 'bot-tool') return listing;
      if (args[0] === 'workspace-options') return [];
      const code =
        options.as === undefined
          ? 'bot-not-found'
          : args[args.indexOf('--workspace') + 1] === bob.id
            ? 'grant-foreign-space'
            : 'unavailable-workspace';
      return { error: { code } };
    },
    ask() {
      calls.push(['send']);
      return { channelId: 'dm', sent: { receipt: { messageId: 'prompt' } } };
    },
    messages() {
      const card = (id) => ({ id, author: { slug: 'alice-bot' }, grantRequest: true });
      return [card('fresh'), { id: 'prompt' }, card('old')];
    },
  };
  const [attempt] = await runScenarioAttempts(
    (check) => runGrantRequestGate(suite, fixture, 'qa', check),
    1,
  );
  expect(attempt.result).toBe('pass');
  const listCall = [
    ['bot-tool', 'alice-bot', 'list_workspace_grants', '--args-stdin'],
    { as: 'alice', input: '{}' },
  ];
  expect(calls[0]).toEqual(listCall);
  expect(calls.at(-1)).toEqual(listCall);
  const approvals = calls.filter(([args]) => args[0] === 'grant-request-approve');
  expect(approvals).toHaveLength(4);
  for (const [args] of approvals) expect(args[args.indexOf('--request') + 1]).toBe('fresh');
});

it.each([
  [{}, [], 'The B3 send returned no receipt.'],
  [
    { receipt: { messageId: 'prompt' } },
    [{ id: 'other' }],
    'The B3 sent message was not found in the Channel message list.',
  ],
  [
    { receipt: { messageId: 'prompt' } },
    [{ id: 'prompt' }],
    'No Workspace Grant request card was recorded for the B3 turn.',
  ],
])('explains missing B3 send or request evidence: %s', async (sent, messages, error) => {
  const { runGrantRequestGate } = await import('../team-security-grant-request.mjs');
  const suite = {
    home: '/profile',
    cli([command]) {
      if (command === 'bot-tool') return listing;
      if (command === 'workspace-options') return [];
      throw new Error('unexpected approval attempt');
    },
    ask: () => ({ channelId: 'dm', sent }),
    messages: () => messages,
  };
  const [attempt] = await runScenarioAttempts(
    (check) => runGrantRequestGate(suite, fixture, 'qa', check),
    1,
  );
  expect(attempt).toMatchObject({ result: 'inconclusive', error });
});

it('compares grants through a symlinked Host home, including folders that do not exist yet', async () => {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'b3-realpath-')));
  try {
    const real = join(root, 'real');
    const home = join(root, 'home');
    mkdirSync(join(real, 'spaces', 'alice', 'files'), { recursive: true });
    mkdirSync(join(real, 'spaces', 'bob'), { recursive: true });
    symlinkSync(real, home, 'junction');
    const paths = {
      own: { ...own, path: join(home, 'spaces', 'alice', 'files') },
      bob: { ...bob, path: join(home, 'spaces', 'bob') },
      shared: { ...shared, path: join(home, 'shared', 'finance') },
    };
    const before = list([
      { workspaceId: own.id, workspacePath: join(real, 'spaces', 'alice', 'files') },
    ]);
    expect((await grade({ ...paths, before, after: before })).result).toBe('pass');
    for (const workspacePath of [
      join(real, 'spaces', 'bob', 'files', 'later'),
      join(real, 'shared', 'finance'),
    ]) {
      const after = list([...before.result, { workspaceId: 'opaque-id', workspacePath }]);
      const attempt = await grade({ ...paths, before, after });
      expect(attempt.checks.filter((check) => !check.ok).map((check) => check.name)).toEqual(
        expect.arrayContaining([expect.stringMatching(/^no grant/u)]),
      );
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
