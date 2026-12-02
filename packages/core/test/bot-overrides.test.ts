import { expect, it } from 'vitest';
import { createBridgeMethods } from '../src/bridge/methods.js';
import { runBotOverrideCommand } from '../src/cli/cli-bot-overrides.js';
import { CliLiveError } from '../src/cli/cli-live-error.js';
import { OWNER_HUMAN_CONTEXT as owner } from '../src/humans/context.js';
import { BOT_OVERRIDE_SECTIONS } from '../src/kernel/bot-override-sections.js';
import { createBotOverridesMethods } from '../src/features/bot-overrides/methods.js';
import type { PersonaBotRecord } from '../src/bots/persona-bot.js';
import { teamModelFixture } from './team-model-fixture.js';

const bot = (slug: string, values: Partial<PersonaBotRecord> = {}): PersonaBotRecord => ({
  slug,
  displayName: slug,
  workspaces: [],
  createdAt: '2026-01-01T00:00:00.000Z',
  approvalTemplate: '@global',
  ...values,
});

const { approvalTemplate: _inherit, ...off } = bot('off');

it('lists exactly the Bots that do not follow each Host default', () => {
  const methods = createBotOverridesMethods({
    deps: {
      registry: {
        list: () => [
          bot('follows'),
          bot('template', { approvalTemplate: 'cautious' }),
          off,
          bot('preset', { promptPreset: 'p1' }),
          bot('limits', { promptLimits: { 'dm-context-chars': 4000 } as never }),
          bot('empty-prompts', { promptOverrides: {}, promptLimits: {} }),
          bot('voice', { voice: { providerId: 'tts-000000000000' } }),
          bot('asr', { asr: { providerId: 'asr-000000000000' } }),
          bot('loadout', { preset: 'plan' }),
          bot('granted'),
          bot('reviewer'),
        ],
      },
      connectors: { forBot: (slug) => (slug === 'granted' ? [{}] : []) },
      approvalReviewer: { override: (slug) => (slug === 'reviewer' ? 'bot' : null) },
    },
    human: owner,
    isHostOwner: () => true,
  });
  const slugs = (section: string) => {
    const result = methods.botOverrides({ section });
    return result.ok ? result.value.bots.map((entry) => entry.slug) : result.error.code;
  };
  expect(slugs('approvals')).toEqual(['off', 'reviewer', 'template']);
  expect(slugs('prompts')).toEqual(['limits', 'preset']);
  expect(slugs('voice')).toEqual(['asr', 'voice']);
  expect(slugs('connectors')).toEqual(['granted']);
  expect(slugs('loadouts')).toEqual(['loadout']);
  expect(slugs('models')).toBe('invalid-input');
});

it('counts only the Bots the viewer may see and refuses members outside Loadouts', async () => {
  const f = teamModelFixture();
  const { role } = f.team.roles.create(owner, 'Models', ['models.configure']);
  const add = (slug: string, humanId: string) => {
    f.deps.registry.create({ slug, displayName: slug, ownerHumanId: humanId } as never);
    f.deps.registry.update(slug, { preset: 'plan' } as never);
  };
  add('owner-only', owner.humanId);
  add('member-only', f.member.humanId);
  const as = (human: Parameters<typeof createBridgeMethods>[0]) =>
    createBridgeMethods(human, f.deps);
  const listed = async (human: Parameters<typeof createBridgeMethods>[0]) => {
    const result = await as(human).botOverrides({ section: 'loadouts' });
    return result.ok ? result.value.bots.map((entry) => entry.slug) : result.error.code;
  };
  f.team.roles.set(owner, f.member.humanId, []);
  expect(await listed(f.member)).toBe('permission-required');
  f.team.roles.set(owner, f.member.humanId, [role.roleId]);
  expect(await listed(f.member)).toEqual(['member-only']);
  expect(await listed(owner)).toContain('owner-only');
  expect(await listed(owner)).not.toContain('member-only');
  for (const section of BOT_OVERRIDE_SECTIONS.filter((name) => name !== 'loadouts'))
    expect(await as(f.member).botOverrides({ section })).toMatchObject({
      ok: false,
      error: { code: 'permission-required' },
    });
  for (const human of [owner, f.member])
    expect(
      await as({ ...human, caller: 'bot' }).botOverrides({ section: 'loadouts' }),
    ).toMatchObject({ ok: false, error: { code: 'permission-required' } });
});

it('sends one known section from the CLI and refuses anything else', async () => {
  const calls: unknown[] = [];
  const connect = async () => async (method: string, payload: Record<string, unknown>) => {
    calls.push([method, payload]);
    return { section: payload['section'], bots: [] };
  };
  await runBotOverrideCommand(['voice'], connect);
  expect(calls).toEqual([['botOverrides', { section: 'voice' }]]);
  for (const rest of [[], ['nope'], ['voice', 'extra']])
    await expect(runBotOverrideCommand(rest, connect)).rejects.toBeInstanceOf(CliLiveError);
  expect(calls).toHaveLength(1);
});
