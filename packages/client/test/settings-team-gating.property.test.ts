import fc from 'fast-check';
import { expect, it } from 'vitest';
import {
  MEMBER_METHODS,
  MODEL_CONFIGURATION_METHODS,
  TEAM_SETTINGS_METHODS,
} from '../../core/src/team/member-methods.js';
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
  team: ['memberPasswordChange', 'memberDeviceRevoke'],
  'environment-models': ['onboardingModel', 'modelPresetCreate', 'modelPresetUpdate'],
  'environment-connections': [],
};

const PROVIDER_METHODS = new Set(HOST_WRITES['model-providers']);

function hostAllows(permissions: readonly string[], method: string): boolean {
  if (!MEMBER_METHODS.has(method)) return false;
  if (MODEL_CONFIGURATION_METHODS.has(method)) return permissions.includes('models.configure');
  if (TEAM_SETTINGS_METHODS.has(method)) return permissions.includes('team.settings');
  if (PROVIDER_METHODS.has(method)) return permissions.includes('modelSources.manage');
  return true;
}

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

it('offers a Team member only the Settings writes the Host accepts for their permissions', () => {
  fc.assert(
    fc.property(fc.subarray([...ALL_PERMISSIONS]), (permissions) => {
      const member = viewer(permissions);
      for (const [id, entry] of SETTINGS_CATALOG) {
        if (entry.environment === 'device') continue;
        if (!settingsSectionVisible(id, member) || !settingsSectionWritable(id, member)) continue;
        const writes = HOST_WRITES[id];
        expect(writes, `${id} lists its Host writes`).toBeDefined();
        for (const method of writes!)
          expect(hostAllows(permissions, method), `${id}: ${method}`).toBe(true);
      }
    }),
  );
});
