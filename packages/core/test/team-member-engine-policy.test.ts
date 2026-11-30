import { afterEach, expect, it } from 'vitest';
import { OWNER_HUMAN_CONTEXT as owner } from '../src/humans/context.js';
import { createTeamBridge } from '../src/features/team/bridge.js';
import { cleanup, enabledFixture } from './team-mode-fixtures.js';

afterEach(cleanup);

it('projects the persisted switch to members and audits only changes by the human Owner', async () => {
  const now = Date.parse('2026-11-14T00:00:00Z');
  const { team, human } = await enabledFixture({ now: () => now });
  const memberBridge = createTeamBridge(human, team);
  const botBridge = createTeamBridge({ ...owner, caller: 'bot' }, team);
  const ownerBridge = createTeamBridge(owner, team);
  const applies = process.platform === 'linux';

  expect(await memberBridge.teamMode({})).toMatchObject({
    ok: true,
    value: { memberEnginePolicy: { allowed: false, applies, blocked: applies } },
  });
  for (const bridge of [memberBridge, botBridge]) {
    expect(await bridge.teamMemberEnginePolicySet({ allowed: true })).toMatchObject({
      ok: false,
      error: { code: 'permission-required' },
    });
  }
  team.roles.set(owner, human.humanId, ['admin']);
  expect(await memberBridge.teamMemberEnginePolicySet({ allowed: true })).toMatchObject({
    ok: false,
    error: { code: 'permission-required' },
  });
  expect(await botBridge.teamMode({})).not.toHaveProperty('value.memberEnginePolicy');
  for (const allowed of [true, true, false]) {
    expect(await ownerBridge.teamMemberEnginePolicySet({ allowed })).toEqual({
      ok: true,
      value: { allowed, applies, blocked: applies && !allowed },
    });
  }
  const records = team.privateAccess
    .log(owner, {})
    .records.filter(({ kind }) => kind === 'host-setting');
  expect(records.map(({ at, viewerHumanId, reason }) => ({ at, viewerHumanId, reason }))).toEqual([
    {
      at: new Date(now).toISOString(),
      viewerHumanId: owner.humanId,
      reason: JSON.stringify({ previous: false, allowed: true }),
    },
    {
      at: new Date(now).toISOString(),
      viewerHumanId: owner.humanId,
      reason: JSON.stringify({ previous: true, allowed: false }),
    },
  ]);
  expect(team.privateAccess.verify(owner)).toEqual({ ok: true });
});

it.skipIf(process.platform !== 'linux')('allows trial only after a conclusive probe', async () => {
  const { team } = await enabledFixture();
  expect(team.memberEnginePolicy()).toEqual({ allowed: false, applies: true, blocked: true });
  const missing = {
    enforcement: 'unavailable' as const,
    filesystem: false,
    network: false,
    missing: ['bwrap'],
  };
  team.bindConfinement(() => missing);
  expect(team.memberEnginePolicy().blocked).toBe(false);
  team.bindConfinement(() => ({ ...missing, probeFailed: true }));
  expect(team.memberEnginePolicy().blocked).toBe(true);
  team.bindConfinement(() => ({
    enforcement: 'full',
    filesystem: true,
    network: true,
    missing: [],
  }));
  expect(team.memberEnginePolicy().blocked).toBe(true);
});
