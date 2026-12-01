import { SETTINGS_SECTIONS } from '@botharness/host-client/shared/settings-catalog';
import { expect, it } from 'vitest';
import { runSettingsCatalogCommand } from '../src/cli/cli-settings-catalog.js';
import { OWNER_HUMAN_CONTEXT as owner } from '../src/humans/context.js';
import { classifyTobHostCli } from '../src/features/tob/cli-host-commands.js';
import { cliEffects } from '../src/kernel/cli-effects.js';
import { teamModelFixture } from './team-model-fixture.js';

type Answer = {
  viewer: { owner: boolean };
  sections: {
    id: string;
    environment: string;
    clientId?: string;
    canWrite: boolean;
  }[];
};

function host(methods: { teamMode(payload: unknown): unknown }, clients: string[] = []) {
  return async () => ({
    rpc: async (method: string) => {
      expect(method).toBe('teamMode');
      const result = (await methods.teamMode({})) as { ok: true; value: unknown };
      expect(result.ok).toBe(true);
      return result.value;
    },
    http: async () => ({
      bytes: new TextEncoder().encode(
        JSON.stringify({ clients: clients.map((id) => ({ id, platform: 'web' })) }),
      ),
    }),
  });
}

it('lists every section for the Owner and only the permitted ones for a member', async () => {
  const f = teamModelFixture();
  const own = (await runSettingsCatalogCommand([], {}, host(f.ownerMethods))) as Answer;
  expect(own.viewer.owner).toBe(true);
  expect(own.sections.map((section) => section.id)).toEqual(
    SETTINGS_SECTIONS.map((section) => section.id),
  );
  expect(own.sections.every((section) => section.canWrite)).toBe(true);

  const { role } = f.team.roles.create(owner, 'IM', ['im.bind']);
  f.team.roles.set(owner, f.member.humanId, [role.roleId]);
  const member = (await runSettingsCatalogCommand([], { as: 'm' }, host(f.methods))) as Answer;
  const row = (id: string) => member.sections.find((section) => section.id === id);
  expect(member.viewer.owner).toBe(false);
  expect(row('im-apps')).toMatchObject({ canWrite: true });
  expect(row('prompts')).toBeUndefined();
  expect(row('models')).toBeUndefined();
  expect(row('general')).toMatchObject({ canWrite: false });
});

it('lists the approval pages with their reviewer commands for a member with the reviewer grant', async () => {
  const f = teamModelFixture();
  const { role } = f.team.roles.create(owner, 'Reviewers', ['approvals.reviewer']);
  f.team.roles.set(owner, f.member.humanId, [role.roleId]);
  const { sections } = (await runSettingsCatalogCommand(
    [],
    { as: 'm' },
    host(f.methods),
  )) as Answer;
  for (const id of ['auto-approval', 'environment-approvals'])
    expect(sections.find((section) => section.id === id)).toMatchObject({
      readPermission: 'approvals.reviewer',
      writePermission: 'approvals.reviewer',
      canWrite: true,
      readWith: expect.arrayContaining(['approval-reviewer-model']),
      writeWith: expect.arrayContaining(['approval-reviewer-model-set']),
    });
  expect(sections.find((section) => section.id === 'prompts')).toBeUndefined();
});

it('refuses an answer that is not for the named member', async () => {
  const f = teamModelFixture();
  await expect(
    runSettingsCatalogCommand([], { as: 'm' }, host(f.ownerMethods)),
  ).rejects.toMatchObject({ code: 'as-command-unsupported' });
});

it('refuses --as in a Bot Shell', () => {
  expect(() => classifyTobHostCli(['settings-catalog', '--as', 'm'])).toThrow(
    'cli-command-refused',
  );
  expect(classifyTobHostCli(['settings-catalog'])).toMatchObject({ write: false });
});

it('names the selected Client on device sections only and refuses a Client that is not connected', async () => {
  const f = teamModelFixture();
  const answer = (await runSettingsCatalogCommand(
    [],
    { 'client-id': 'one' },
    host(f.ownerMethods, ['one']),
  )) as Answer;
  for (const section of answer.sections)
    expect(section.clientId, section.id).toBe(section.environment === 'device' ? 'one' : undefined);
  await expect(
    runSettingsCatalogCommand([], { 'client-id': 'gone' }, host(f.ownerMethods, ['one'])),
  ).rejects.toMatchObject({ code: 'appearance-client-stale' });
  await expect(
    runSettingsCatalogCommand([], { 'client-id': 'one', as: 'm' }, host(f.methods, ['one'])),
  ).rejects.toMatchObject({ code: 'usage' });
  await expect(runSettingsCatalogCommand(['x'], {}, host(f.methods))).rejects.toMatchObject({
    code: 'usage',
  });
});

it('is a read for Bots', () => {
  expect(cliEffects(['settings-catalog'])).toMatchObject({ changes: 'none' });
});
