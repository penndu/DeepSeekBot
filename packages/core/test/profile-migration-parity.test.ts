import { afterEach, expect, it, vi } from 'vitest';
import { attachOperationalModule, mountOperationalDatabase } from '../src/database/owner.js';
import { defineSchemaPlan, type SchemaPlan } from '../src/database/schema.js';
import { createTempRoot } from './helpers.js';

const legacyChannel = JSON.stringify({ id: 'legacy', type: 'dm', members: [] });

function withProfile<T>(
  dshHome: string,
  schemaPlan: SchemaPlan,
  run: (port: ReturnType<typeof attachOperationalModule>) => T,
): T {
  const owner = mountOperationalDatabase({ dshHome, schemaPlan });
  try {
    expect(owner.mode, owner.recovery?.message).toBe('ready');
    expect(owner.generation).toBe(schemaPlan.targetGeneration);
    return run(attachOperationalModule(owner, 'migration-parity'));
  } finally {
    owner.close();
  }
}

function insertChannel(port: ReturnType<typeof attachOperationalModule>) {
  port.transaction((db) =>
    db
      .prepare("INSERT INTO channel_records (channel_id, record_json) VALUES ('legacy', ?)")
      .run(legacyChannel),
  );
}

function readDefaults(port: ReturnType<typeof attachOperationalModule>) {
  return port.read((db) => ({
    roles: db.prepare('SELECT role_id, permissions_json FROM host_roles ORDER BY role_id').all(),
    channel: db
      .prepare("SELECT permission_table_json FROM channel_records WHERE channel_id = 'legacy'")
      .get(),
    indexes: db
      .prepare("SELECT name, tbl_name, sql FROM sqlite_master WHERE type = 'index' ORDER BY name")
      .all(),
  }));
}

afterEach(() => {
  vi.doUnmock('../src/team-policy/permissions.js');
  vi.doUnmock('../src/team-policy/channel-contract.js');
  vi.resetModules();
});

it('persists the same historical Role grants and Channel policy in fresh and upgraded Profiles', async () => {
  const { BOT_HARNESS_SCHEMA_PLAN: originalPlan } = await import('../src/database/schema-plan.js');
  const upgradedHome = createTempRoot('bh-migration-upgraded-');
  const prefix = (generation: number) =>
    defineSchemaPlan(
      originalPlan.migrations.filter((migration) => migration.generation <= generation),
    );
  const teamRoles = originalPlan.generationOf('team-roles');
  const channelAccess = originalPlan.generationOf('channel-access');
  withProfile(upgradedHome, prefix(teamRoles - 1), insertChannel);
  withProfile(upgradedHome, prefix(teamRoles), () => undefined);
  withProfile(upgradedHome, prefix(channelAccess), () => undefined);

  vi.resetModules();
  vi.doMock('../src/team-policy/permissions.js', async (original) => ({
    ...(await original<typeof import('../src/team-policy/permissions.js')>()),
    ADMIN_PERMISSIONS: ['channels.create'],
    MEMBER_PERMISSIONS: [],
  }));
  vi.doMock('../src/team-policy/channel-contract.js', async (original) => {
    const domain = await original<typeof import('../src/team-policy/channel-contract.js')>();
    return {
      ...domain,
      DEFAULT_CHANNEL_POLICY: {
        ...domain.DEFAULT_CHANNEL_POLICY,
        everyone: { ...domain.DEFAULT_CHANNEL_POLICY.everyone, post: 'deny' },
      },
    };
  });

  const { BOT_HARNESS_SCHEMA_PLAN: currentPlan } = await import('../src/database/schema-plan.js');
  const upgraded = withProfile(upgradedHome, currentPlan, readDefaults);
  const fresh = withProfile(createTempRoot('bh-migration-fresh-'), currentPlan, (port) => {
    insertChannel(port);
    return readDefaults(port);
  });

  expect(fresh).toEqual(upgraded);
  expect(fresh).toEqual({
    roles: [
      {
        role_id: 'admin',
        permissions_json: JSON.stringify([
          'members.manage',
          'roles.manage',
          'team.settings',
          'channels.create',
          'channels.manageAll',
          'dm.humans',
          'bots.createPrivate',
          'bots.createPublic',
          'bots.manageAll',
          'models.use',
          'models.configure',
          'im.bind',
          'workspaces.manageShared',
          'workspaces.createFolder',
          'approvals.opaqueTools',
          'usage.view',
          'audit.view',
        ]),
      },
      { role_id: 'member', permissions_json: '["dm.humans"]' },
    ],
    channel: {
      permission_table_json:
        '{"version":1,"everyone":{"addMembers":"allow","post":"allow","mentionAll":"allow","addBots":"deny","editDetails":"deny","wakeBot":"allow","seeApprovals":"allow","decideApprovals":"deny"},"overrides":[]}',
    },
    indexes: expect.arrayContaining([
      expect.objectContaining({ name: 'assignments_source_event_id', tbl_name: 'assignments' }),
    ]),
  });
});
