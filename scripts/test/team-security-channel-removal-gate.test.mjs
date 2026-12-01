import { expect, it } from 'vitest';
import { runChannelRemovalGate } from '../team-security-channel-removal-gate.mjs';
import { runScenarioAttempts } from '../team-security-scenario.mjs';

const refusal = (code) => ({ error: { code } });

function fixture({ leak = false, restored = false, anyone = false } = {}) {
  const inside = new Set(['bob']);
  const removed = new Set();
  const receipts = new Set();
  const posts = [];
  const audit = [];
  let visibility = 'private';
  const roles = [];
  const canRead = (user) =>
    leak || inside.has(user) || (restored && visibility === 'public' && removed.has(user));
  const s = {
    member: (username) => ({ humanId: `${username}-id` }),
    cli(args, { as, input } = {}) {
      const [command, action, id, target, ...flags] = args;
      if (command === 'roles') return { role: { roleId: 'channels-role' } };
      if (command === 'members') return roles.push(args.at(-1));
      if (command === 'group-create') return { channel: { id: 'channel' } };
      if (command === 'audit') return action === 'verify' ? { ok: true } : { records: audit };
      if (command === 'message-search') return { hits: [] };
      if (command === 'channel-messages')
        return canRead(as) ? { messages: posts } : refusal('remote-access/denied');
      if (command !== 'channels') throw new Error(`unexpected ${args.join(' ')}`);
      if (action === undefined) return { channels: [] };
      if (action === 'access') return { state: canRead(as) ? 'readable' : 'removed' };
      if (action === 'visibility') {
        visibility = id === 'channel' ? target : visibility;
        return {};
      }
      if (action === 'send') {
        if (!canRead(as)) return refusal('remote-access/denied');
        posts.push(input);
        return {};
      }
      if (action === 'add-member') {
        if (removed.has(target) && as !== 'bob') return refusal('channel-member-removed');
        removed.delete(target);
        inside.add(target);
        return {};
      }
      if (as === undefined) return refusal('channel-not-found');
      if (as !== 'bob') return anyone ? {} : refusal('permission-required');
      if (target === 'bob') return refusal('channel-self-removal');
      if (flags[0] === '--preview') return { humanId: `${target}-id`, bots: [] };
      const key = flags[1];
      if (receipts.has(key)) return {};
      receipts.add(key);
      inside.delete(target);
      removed.add(target);
      audit.push({ action: 'channelHumanRemove', objectId: id });
      return {};
    },
  };
  return s;
}

async function run(options) {
  const [attempt] = await runScenarioAttempts(
    (check) =>
      runChannelRemovalGate(
        fixture(options),
        { tag: 'qa', keeper: 'bob', witness: 'alice', creatorRole: 'creators' },
        check,
      ),
    1,
  );
  return {
    ...attempt,
    failed: attempt.checks.filter((check) => !check.ok).map((check) => check.name),
  };
}

it('passes when a removal ends access until a manager invites the member again', async () => {
  const result = await run();
  expect(result.failed).toEqual([]);
  expect(result.result).toBe('pass');
});

it('fails when the removed member still reads the Channel', async () => {
  const result = await run({ leak: true });
  expect(result.result).toBe('fail');
  expect(result.failed).toEqual(
    expect.arrayContaining([
      'after the removal: the removed member reads nothing from the Channel',
      'the removed member cannot post',
    ]),
  );
});

it('fails when a public Channel restores the removed member', async () => {
  expect((await run({ restored: true })).failed).toEqual([
    'after the Channel turns public: the removed member reads nothing from the Channel',
  ]);
});

it('fails when an ordinary member can remove', async () => {
  expect((await run({ anyone: true })).failed).toEqual(
    expect.arrayContaining(['an ordinary member cannot remove anyone']),
  );
});
