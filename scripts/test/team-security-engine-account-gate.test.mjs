import { expect, it } from 'vitest';
import { runEngineAccountGrantGate } from '../team-security-engine-account-gate.mjs';

const refusal = (code) => ({ error: { code } });

function fixture({
  isolation = 'enforced',
  failureCode = 'engine-member-unisolated',
  broken,
} = {}) {
  let allowed = false;
  let granted = '';
  let selected = false;
  const calls = [];
  const s = {
    transcript() {},
    messages: () => [
      { sessionFailure: { code: 'older-failure', requestMessageId: 'older' }, body: 'old' },
      { sessionFailure: { code: failureCode, requestMessageId: 'request' }, body: 'card' },
    ],
    cli(args, { as } = {}) {
      calls.push([as ?? 'owner', ...args]);
      const [command, action] = args;
      const applies = isolation === 'enforced';
      const blocked = applies && !allowed;
      if (command === 'team-mode') return { memberEnginePolicy: { allowed, applies, blocked } };
      if (command === 'member-engine-policy-set') {
        if (as !== undefined) return refusal('remote-access/denied');
        if (broken && action === 'on') throw new Error('synthetic failure');
        allowed = action === 'on';
        return { allowed, applies };
      }
      if (command === 'roles') {
        granted = args.at(-1);
        return {};
      }
      if (command === 'models')
        return { all: true, engineAccounts: granted === '' ? [] : [granted] };
      if (command === 'send')
        return { state: 'failed', receipt: { channelId: 'dm', messageId: 'request' } };
      if (action === 'accounts') return { accounts: granted === '' ? [] : [{ id: granted }] };
      if (action === 'status' || action === 'models') return refusal('model-not-allowed');
      const [, , bot, engine] = args;
      if (engine === 'none') {
        selected = false;
        return {};
      }
      if (bot !== 'bob-bot') return refusal('bot-not-found');
      if (blocked) return refusal('engine-member-unisolated');
      if (engine !== 'codex' || granted !== 'codex-default') return refusal('model-not-allowed');
      selected = true;
      return { accountId: 'codex-default', bot };
    },
  };
  const fx = {
    status: { isolation },
    users: { bob: 'bob' },
    bots: { alice: 'alice-bot', bob: 'bob-bot' },
    roles: { creators: { roleId: 'creators' } },
  };
  return { s, fx, calls, state: () => ({ allowed, granted, selected }) };
}

async function run(options) {
  const f = fixture(options);
  const checks = [];
  let error;
  try {
    await runEngineAccountGrantGate(f.s, f.fx, (name, ok) => checks.push({ name, ok }));
  } catch (caught) {
    error = caught;
  }
  return { ...f, checks, error, failed: checks.filter(({ ok }) => !ok).map(({ name }) => name) };
}

it('checks the default refusal, the Owner switch, the grants and the refusal after off', async () => {
  const result = await run();
  expect(result.error).toBeUndefined();
  expect(result.failed).toEqual([]);
  expect(result.checks).toHaveLength(18);
  expect(result.state()).toEqual({ allowed: false, granted: '', selected: false });
});

it('fails when the refused turn shows another reason', async () => {
  const result = await run({ failureCode: 'engine-failed' });
  expect(result.failed).toEqual(['the next turn is refused with a visible reason']);
});

it('turns the policy off when a check throws', async () => {
  const result = await run({ broken: true });
  expect(result.error?.message).toBe('synthetic failure');
  expect(result.calls.at(-1)).toEqual(['owner', 'member-engine-policy-set', 'off']);
});

it('keeps the grant checks and proves the policy does not apply without enforced isolation', async () => {
  const result = await run({ isolation: 'trial' });
  expect(result.failed).toEqual([]);
  expect(result.checks).toHaveLength(11);
  expect(result.calls).not.toContainEqual(['owner', 'member-engine-policy-set', 'on']);
});
