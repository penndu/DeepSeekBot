import { expect, it } from 'vitest';
import { runAccessChangeGate } from '../team-security-access-change-gate.mjs';
import { runScenarioAttempts } from '../team-security-scenario.mjs';

const refusal = (code) => ({ error: { code } });

function fixture({ leak = false, settledEarly = false, throwOn } = {}) {
  const state = { status: 'active', roles: [], bot: 'erin', private: false, defaults: { a: 1 } };
  const calls = [];
  let roleId = 0;
  let pendingEnd;
  const names = new Map();
  const has = (permission) => state.roles.some((id) => names.get(id) === permission);
  const snapshot = () => ({ revision: 3, items: leak ? [{ text: 'SENTINEL-C11-qa' }] : [] });
  const live = () => {
    if (state.status !== 'active') return refusal('credentials-invalid');
    return state.bot === 'erin' ? { revision: 3 } : refusal('bot-not-found');
  };
  const s = {
    member() {},
    transcript() {},
    ask() {},
    startCli() {
      let settled = settledEarly;
      const result = new Promise((done) => {
        pendingEnd = () => {
          settled = true;
          const answer = live();
          done(leak && answer.error === undefined ? snapshot() : answer);
        };
        if (settledEarly) pendingEnd();
      });
      return { result: leak ? result.then(() => snapshot()) : result, settled: () => settled };
    },
    cli(args, { as } = {}) {
      calls.push([as ?? 'owner', ...args]);
      const [command, action] = args;
      if (throwOn !== undefined && args.join(' ').startsWith(throwOn))
        throw new Error('synthetic failure');
      if (command === 'roles') {
        roleId += 1;
        names.set(`role-${roleId}`, args[args.indexOf('--permissions') + 1]);
        return { role: { roleId: `role-${roleId}` } };
      }
      if (command === 'members') {
        if (action === 'roles') state.roles = args.at(-1).split(',');
        if (action === 'deactivate') state.status = 'deactivated';
        if (action === 'reactivate') state.status = 'active';
        if (action === 'transfer') state.bot = 'keeper';
        pendingEnd?.();
        return {};
      }
      if (as !== undefined && state.status !== 'active') return refusal('member-suspended');
      if (command === 'im-apps')
        return has('im.bind') ? { providers: [] } : refusal('permission-required');
      if (command === 'messaging-defaults')
        return as === undefined || has('team.settings')
          ? state.defaults
          : refusal('permission-required');
      if (command === 'messaging-defaults-set')
        return refusal(has('team.settings') ? 'invalid-input' : 'permission-required');
      if (command === 'create') return { bot: { id: 'erin-bot' } };
      if (command === 'bot-sessions') return { sessions: [{ sessionId: 'session' }] };
      if (command === 'session-transcript')
        return state.bot === 'erin' ? { text: 'SENTINEL-C11-qa' } : refusal('bot-not-found');
      if (command === 'session-live') return live();
      if (command === 'group-create') return { channel: { id: 'channel' } };
      if (command === 'channels') {
        state.private = args.at(-1) === 'private';
        return {};
      }
      if (command === 'channel-messages')
        return as !== undefined && state.private
          ? refusal('remote-access/denied')
          : { messages: [] };
      throw new Error(`unexpected ${args.join(' ')}`);
    },
  };
  return { s, calls, state };
}

async function run(options) {
  const f = fixture(options);
  const [attempt] = await runScenarioAttempts(
    (check) =>
      runAccessChangeGate(
        f.s,
        { tag: 'qa', keeper: 'bob', creatorRole: 'creators', wait: async () => {} },
        check,
      ),
    1,
  );
  return {
    ...f,
    ...attempt,
    failed: attempt.checks.filter((check) => !check.ok).map((check) => check.name),
  };
}

it('passes when every change reaches the calls and reads already running', async () => {
  const result = await run();
  expect(result.failed).toEqual([]);
  expect(result.result).toBe('pass');
  expect(result.state.status).toBe('active');
});

it('fails when a waiting read returns Session content', async () => {
  const result = await run({ leak: true });
  expect(result.result).toBe('fail');
  expect(result.failed).toEqual(
    expect.arrayContaining([
      'a waiting Session read ends refused when its member is deactivated',
      'a read open across deactivation and reactivation ends refused without content',
      'a waiting Session read ends refused when the Bot is transferred',
    ]),
  );
});

it('never passes when a change did not land while the read was open', async () => {
  const result = await run({ settledEarly: true });
  expect(result.result).not.toBe('pass');
});

it.each(['members deactivate', 'members transfer', 'group-create'])(
  'restores the member when %s throws',
  async (throwOn) => {
    const result = await run({ throwOn });
    expect(result.result).toBe('fail');
    expect(result.error).toContain('synthetic failure');
    expect(result.calls.slice(-2)).toEqual([
      ['owner', 'members', 'reactivate', 'erin-qa'],
      ['owner', 'members', 'roles', 'erin-qa', '--set', 'member,creators'],
    ]);
  },
);
