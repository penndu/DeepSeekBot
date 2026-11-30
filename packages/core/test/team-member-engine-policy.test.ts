import { afterEach, expect, it } from 'vitest';
import { OWNER_HUMAN_CONTEXT as owner } from '../src/humans/context.js';
import { createTeamBridge } from '../src/features/team/bridge.js';
import { createEngineGateway } from '../src/engines/engine-gateway.js';
import { EngineHost } from '../src/engines/engine-host.js';
import { memberEngineBlockedForBot } from '../src/team/models.js';
import { createTempRoot } from './helpers.js';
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
  expect(team.mode(owner)).toMatchObject({
    isolation: 'trial',
    confinement: { probeFailed: true },
    memberEnginePolicy: { allowed: false, applies: true, blocked: true },
  });
  team.bindConfinement(() => ({
    enforcement: 'full',
    filesystem: true,
    network: true,
    missing: [],
  }));
  expect(team.memberEnginePolicy().blocked).toBe(true);
});

it.skipIf(process.platform !== 'linux')(
  'uses current ownership after Owner transfer, archive and restore, and Team mode off',
  async () => {
    const { team, registry, human, initialPassword } = await enabledFixture();
    await team.changePassword(human, initialPassword, 'member-password-1');
    team.bindConfinement(() => ({
      enforcement: 'full',
      filesystem: true,
      network: true,
      missing: [],
    }));
    for (const [slug, humanId] of [
      ['owned-bot', owner.humanId],
      ['member-bot', human.humanId],
    ] as const)
      expect(registry.create({ slug, displayName: slug, ownerHumanId: humanId }).ok).toBe(true);
    const host = new EngineHost({
      root: createTempRoot('engine-owner-policy-'),
      local: true,
      gateway: createEngineGateway(),
      sessions: () => undefined,
      persistence: () => undefined,
      memberEngineBlocked: (slug) => memberEngineBlockedForBot(team, registry.get(slug)),
    });
    const select = (slug: string) => host.use(slug, 'orchestrator', 'codex');
    const denied = { code: 'engine-member-unisolated' };
    try {
      expect(() => select('owned-bot')).not.toThrow();
      expect(() => select('member-bot')).toThrow(expect.objectContaining(denied));

      await team.transferOwner(owner, human.humanId, 'owner-password-1');
      expect(() => select('owned-bot')).toThrow(expect.objectContaining(denied));
      expect(() => select('member-bot')).not.toThrow();

      expect(registry.setPaused('owned-bot', true).ok).toBe(true);
      expect(registry.setPaused('owned-bot', false).ok).toBe(true);
      expect(() => select('owned-bot')).toThrow(expect.objectContaining(denied));
      const reset = await team.resetPassword(human, owner.humanId);
      await team.changePassword(owner, reset.initialPassword, 'former-owner-password-2');
      await team.transferOwner(human, owner.humanId, 'member-password-1');
      expect(() => select('owned-bot')).not.toThrow();
      expect(() => select('member-bot')).toThrow(expect.objectContaining(denied));

      await team.setMode(owner, false);
      expect(() => select('owned-bot')).not.toThrow();
      expect(() => select('member-bot')).toThrow(expect.objectContaining(denied));
    } finally {
      await host.close();
    }
  },
);
