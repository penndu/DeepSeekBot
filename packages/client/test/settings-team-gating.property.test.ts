import fc from 'fast-check';
import { expect, it } from 'vitest';
import { OWNER_HUMAN_CONTEXT as owner } from '../../core/src/humans/context.js';
import { teamModelFixture } from '../../core/test/team-model-fixture.js';
import { runSettingsCatalogCommand } from '../../core/src/cli/cli-settings-catalog.js';
import { ALL_PERMISSIONS } from '../../core/src/team-policy/permissions.js';
import {
  SETTINGS_CATALOG,
  settingsSectionVisible,
  settingsSectionWritable,
} from '../src/client/settings-catalog.js';

const HOST_WRITES: Readonly<Record<string, readonly string[]>> = {
  account: ['humanNameSet', 'humanAvatarSet'],
  general: ['settings/update'],
  models: [
    'botModeDefaultSet',
    'botModeTemplateSave',
    'botModeTemplateDelete',
    'idleCompactionSet',
    'compactionThresholdSet',
  ],
  'model-presets': [
    'modelPresetCreate',
    'modelPresetUpdate',
    'modelPresetDelete',
    'modelPresetSubSet',
    'modelGroupCreate',
    'modelGroupUpdate',
    'modelGroupDelete',
  ],
  'model-providers': ['modelProviderAdd', 'modelProviderEdit', 'modelProviderRemove'],
  'im-apps': ['messagingApps', 'messagingIdentity'],
  'im-defaults': ['messagingDefaultsSet'],
  team: ['memberPasswordChange', 'memberDeviceRevoke'],
  'auto-approval': ['approvalReviewerModelSet'],
  'environment-approvals': ['approvalReviewerModelSet'],
  'environment-models': [
    'modelPresetCreate',
    'modelPresetUpdate',
    'modelPresetDelete',
    'modelGroupCreate',
    'modelGroupUpdate',
    'modelGroupDelete',
  ],
  'environment-model-providers': ['modelProviderRemove', 'engineAccounts'],
  'environment-bot-run': ['botModeDefaultSet', 'idleCompactionSet', 'compactionThresholdSet'],
  'environment-im-apps': ['messagingApps', 'messagingIdentity'],
  'environment-im-defaults': ['messagingDefaultsSet'],
  'environment-team': ['teamMode'],
  'environment-account': ['humanNameSet', 'humanAvatarSet'],
  'environment-connections': [],
};

function viewer(permissions: readonly string[]) {
  return {
    member: true,
    team: {
      humanId: 'member',
      kind: 'member' as const,
      displayName: 'Member',
      mustChangePassword: false,
      owner: false,
      permissions,
      roleIds: [],
    },
  };
}

it('offers a Team member only the Settings writes the Host accepts for their permissions', async () => {
  const { team, member: human, methods } = teamModelFixture();
  const { role } = team.roles.create(owner, 'Settings property', []);
  team.roles.set(owner, human.humanId, [role.roleId]);
  await fc.assert(
    fc.asyncProperty(fc.subarray([...ALL_PERMISSIONS]), async (permissions) => {
      team.roles.update(owner, role.roleId, { permissions });
      const member = viewer(permissions);
      for (const [id, entry] of SETTINGS_CATALOG) {
        if (entry.environment === 'device') continue;
        if (!settingsSectionVisible(id, member) || !settingsSectionWritable(id, member)) continue;
        const writes = HOST_WRITES[id];
        expect(writes, `${id} lists its Host writes`).toBeDefined();
        for (const method of writes ?? []) {
          const operation: unknown = Reflect.get(methods, method);
          if (typeof operation !== 'function')
            throw new Error(`${id}: no member bridge method ${method}`);
          const result: unknown = await Reflect.apply(operation, methods, [
            method === 'onboardingModel' ? { globalDefault: true } : {},
          ]);
          expect(result, `${id}: ${method}`).toHaveProperty('ok');
          expect(result, `${id}: ${method}`).not.toMatchObject({
            ok: false,
            error: { code: 'permission-required' },
          });
        }
      }
    }),
  );
});

it('lists in settings-catalog exactly the sections the UI shows and lets that member change', async () => {
  const { team, member: human, methods } = teamModelFixture();
  const { role } = team.roles.create(owner, 'Settings catalog', []);
  team.roles.set(owner, human.humanId, [role.roleId]);
  const connect = async () => ({
    rpc: async () => {
      const result = await methods.teamMode({});
      if (!result.ok) throw new Error(result.error.code);
      return result.value;
    },
    http: async () => {
      throw new Error('no Client');
    },
  });
  await fc.assert(
    fc.asyncProperty(fc.subarray([...ALL_PERMISSIONS]), async (permissions) => {
      team.roles.update(owner, role.roleId, { permissions });
      const shown = viewer(permissions);
      const listed = (await runSettingsCatalogCommand([], { as: 'member' }, connect)) as {
        sections: { id: string; canWrite: boolean }[];
      };
      expect(listed.sections.map(({ id, canWrite }) => ({ id, canWrite }))).toEqual(
        [...SETTINGS_CATALOG.keys()]
          .filter((id) => settingsSectionVisible(id, shown))
          .map((id) => ({ id, canWrite: settingsSectionWritable(id, shown) })),
      );
    }),
  );
});
