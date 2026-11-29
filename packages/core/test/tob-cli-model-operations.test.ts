import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPersonaBotRegistry } from '../src/features/personabots/registry-creation.js';
import { mountOperationalDatabase, type OperationalDatabaseOwner } from '../src/database/owner.js';
import { BOT_HARNESS_SCHEMA_PLAN } from '../src/database/schema-plan.js';
import { createModelPresetStore } from '../src/models/presets.js';
import { createRoutingGroupStore } from '../src/models/routing-groups.js';
import {
  createTobModelOperations,
  type TobNativeSettings,
} from '../src/features/tob/cli-model-operations.js';
import { TobError } from '../src/tob/service.js';
import { createTempRoot } from './helpers.js';

const owners: OperationalDatabaseOwner[] = [];
afterEach(() => {
  for (const owner of owners.splice(0)) owner.close();
});
const route = { provider: 'official', model: 'fast' };
const alternate = { provider: 'official', model: 'large', reasoningEffort: 'high' };
function fixture() {
  const root = createTempRoot('tob-cli-model-');
  const database = mountOperationalDatabase({ dshHome: root, schemaPlan: BOT_HARNESS_SCHEMA_PLAN });
  owners.push(database);
  const registry = createPersonaBotRegistry({ rootDir: root, database });
  registry.create({ slug: 'one', displayName: 'One' });
  registry.create({ slug: 'two', displayName: 'Two' });
  const presets = createModelPresetStore({ rootDir: root, database });
  const pinned = presets.migrateDefault({ main: route }).preset;
  const rows = [
    {
      ns: 'botharness-client',
      revision: 0,
      value: {
        assignmentConcurrencyLimit: 8,
        developerMode: false,
        showBotSessions: true,
        showApprovalReviewSessions: false,
        privateField: 'never-return',
      } as Record<string, unknown>,
    },
    { ns: 'agent-default-model', revision: 0, value: { ...route } as Record<string, unknown> },
  ];
  const persist = (ns: string, patch: object, expected: number, replace: boolean) => {
    const current = rows.find((row) => row.ns === ns)!;
    if (current.revision !== expected)
      throw Object.assign(new Error('changed'), { code: 'SETTINGS_CONFLICT' });
    current.value = replace ? { ...patch } : { ...current.value, ...patch };
    current.revision++;
  };
  const native: TobNativeSettings = {
    describe: () => structuredClone(rows),
    update: vi.fn(async (ns, patch, expected) => persist(ns, patch, expected, false)),
    replace: vi.fn(async (ns, patch, expected) => persist(ns, patch, expected, true)),
  };
  const catalog = { list: vi.fn(async () => []), validate: vi.fn(async (_route: unknown) => {}) };
  const runtimeChanged = vi.fn();
  const routingGroups = createRoutingGroupStore({ database });
  const prepare = createTobModelOperations({
    registry,
    presets,
    catalog,
    settings: () => native,
    runtimeChanged,
  });
  const run = async (command: string, args: object = {}, guard = () => {}) =>
    (await prepare(command, args))!.run(guard);
  return {
    registry,
    presets,
    pinned,
    rows,
    native,
    catalog,
    prepare,
    run,
    runtimeChanged,
    routingGroups,
  };
}
const fullPlan = {
  orchestrator: alternate,
  assignmentDefault: route,
  assignmentModels: [{ ...route, allowedEfforts: [''], defaultEffort: '' }],
};

describe('Tob scoped model and runtime operations', () => {
  it('discovers only supported live settings and bounded Bot identity', async () => {
    const f = fixture();
    expect(await f.run('list')).toEqual({
      bots: [
        { slug: 'one', displayName: 'One' },
        { slug: 'two', displayName: 'Two' },
      ],
    });
    expect(JSON.stringify(await f.run('settings'))).not.toContain('privateField');
    expect(await f.run('model-catalog')).toEqual({
      models: [],
      default: route,
      defaultRevision: 1,
    });
    expect(await f.prepare('unhandled', {})).toBeUndefined();
    await expect(f.run('settings', { ns: 'credentials' })).rejects.toMatchObject({
      code: 'unsupported-setting',
    });
  });
  it('reads the pinned preset independently of the legacy settings', async () => {
    const f = fixture();
    f.rows[1]!.value = {};
    expect(await f.run('model-catalog')).toEqual({
      models: [],
      default: route,
      defaultRevision: 1,
    });
    await expect(f.run('settings', { ns: 'agent-default-model' })).rejects.toMatchObject({
      code: 'unsupported-setting',
    });
    expect(await f.run('home-model-set', { route, expectedRevision: 1 })).toEqual({
      route,
      revision: 2,
    });
  });

  it('keeps Bot overrides while changing the Default preset with its revision', async () => {
    const f = fixture();
    await f.run('model-plan-set', { slug: 'one', expectedRevision: 0, ...fullPlan });
    const original = f.registry.get('one')!.modelPlan;
    const operation = (await f.prepare('home-model-set', {
      route: alternate,
      expectedRevision: 1,
    }))!;
    expect(operation.proposal).toMatchObject({
      target: f.pinned.id,
      previousValue: f.pinned,
      patch: { orchestrator: alternate },
      expectedRevision: 1,
    });
    expect(Object.isFrozen(operation.proposal!.patch)).toBe(true);
    expect(await operation.run(() => {})).toEqual({ route: alternate, revision: 2 });
    expect(f.registry.get('one')!.modelPlan).toEqual(original);
    expect(f.registry.get('two')!.modelPlan).toBeUndefined();
    await f.run('home-model-set', { route, expectedRevision: 2 });
    expect(f.rows[1]!.value).toEqual(route);
    expect(f.native.replace).not.toHaveBeenCalled();
  });
  it('stops following the default Routing Group when the Host default model is set', async () => {
    const f = fixture();
    const group = f.routingGroups.create({
      name: 'Daily',
      members: [{ kind: 'model', ...route }],
    });
    f.presets.setDefaultMain({ route, groupId: group.id, expectedRevision: 1 });
    await f.run('home-model-set', { route: alternate, expectedRevision: 2 });
    expect(f.presets.get(f.pinned.id)).toMatchObject({ revision: 3, orchestrator: alternate });
    expect(f.presets.get(f.pinned.id)?.orchestratorGroupId).toBeUndefined();
  });
  it('rejects stale native settings before review and after review without overwriting', async () => {
    const f = fixture();
    const args = {
      ns: 'botharness-client',
      patch: { assignmentConcurrencyLimit: 3 },
      previousValue: { assignmentConcurrencyLimit: 8 },
      expectedRevision: 0,
    };
    const operation = (await f.prepare('settings-set', args))!;
    f.rows[0]!.revision++;
    await expect(operation.run(() => {})).rejects.toMatchObject({ code: 'stale-setting' });
    await expect(f.prepare('settings-set', args)).rejects.toMatchObject({ code: 'stale-setting' });
    expect(f.native.update).not.toHaveBeenCalled();
  });
  it('updates all supported runtime preferences and rejects unsupported or malformed fields', async () => {
    const f = fixture();
    const patch = {
      assignmentConcurrencyLimit: 3,
      developerMode: true,
      showBotSessions: false,
      showApprovalReviewSessions: true,
      nativeSessionAttention: false,
    };
    const previousValue = {
      assignmentConcurrencyLimit: 8,
      developerMode: false,
      showBotSessions: true,
      showApprovalReviewSessions: false,
      nativeSessionAttention: true,
    };
    expect(
      await f.run('settings-set', {
        ns: 'botharness-client',
        patch,
        previousValue,
        expectedRevision: 0,
      }),
    ).toMatchObject({ revision: 1, value: patch });
    expect(f.runtimeChanged).toHaveBeenCalledWith(patch);
    for (const bad of [
      { assignmentConcurrencyLimit: 33 },
      { developerMode: 'true' },
      { privateField: true },
    ]) {
      await expect(
        f.prepare('settings-set', {
          ns: 'botharness-client',
          patch: bad,
          previousValue: {},
          expectedRevision: 1,
        }),
      ).rejects.toBeInstanceOf(TobError);
    }
  });
  it('preserves owner CAS and reports late cancellation as an uncertain outcome', async () => {
    const f = fixture();
    const args = { route: alternate, expectedRevision: 1 };
    const op = (await f.prepare('home-model-set', args))!;
    const guard = vi
      .fn()
      .mockImplementationOnce(() => {})
      .mockImplementation(() => {
        throw new TobError('agent-context-expired');
      });
    await expect(op.run(guard)).rejects.toMatchObject({ code: 'setting-outcome-uncertain' });
    expect(f.presets.get(f.pinned.id)).toMatchObject({ orchestrator: alternate, revision: 2 });
    const conflict = fixture();
    const reviewed = (await conflict.prepare('home-model-set', args))!;
    conflict.presets.setDefaultMain({ route, expectedRevision: 1 });
    await expect(reviewed.run(() => {})).rejects.toMatchObject({
      code: 'stale-setting',
    });
  });
  it('revalidates model availability and authority after approval', async () => {
    const f = fixture();
    const op = (await f.prepare('model-plan-set', {
      slug: 'one',
      expectedRevision: 0,
      ...fullPlan,
    }))!;
    f.catalog.validate.mockRejectedValue(new Error('provider secret must not escape'));
    await expect(op.run(() => {})).rejects.toMatchObject({
      code: 'model-unavailable',
      message: 'model-unavailable',
    });
    expect(f.registry.get('one')!.modelPlan).toBeUndefined();
    f.catalog.validate.mockResolvedValue(undefined);
    await expect(
      op.run(() => {
        throw new TobError('agent-context-expired');
      }),
    ).rejects.toMatchObject({ code: 'agent-context-expired' });
    expect(f.registry.get('one')!.modelPlan).toBeUndefined();
  });
  it('keeps model reads pure, guards Bot revisions, and supports customize/inherit', async () => {
    const f = fixture();
    expect(await f.run('model-plan', { slug: 'one' })).toEqual({ revision: 0 });
    const op = (await f.prepare('model-plan-customize', {
      slug: 'one',
      orchestrator: alternate,
      expectedRevision: 0,
    }))!;
    await f.run('model-plan-set', { slug: 'one', expectedRevision: 0, ...fullPlan });
    await expect(op.run(() => {})).rejects.toMatchObject({ code: 'stale-setting' });
    await f.run('model-plan-customize', { slug: 'one', orchestrator: route, expectedRevision: 1 });
    expect(f.registry.get('one')!.modelPlan!.orchestrator).toEqual(route);
    await f.run('model-plan-inherit', { slug: 'one', expectedRevision: 2 });
    expect(await f.run('model-plan', { slug: 'one' })).toEqual({ revision: 3 });
  });
  it('creates and updates presets and refuses apply when either target changed', async () => {
    const f = fixture();
    await f.run('model-preset-create', { name: 'Fast', ...fullPlan });
    const preset = f.presets.list().find(({ name }) => name === 'Fast')!;
    const args = {
      slug: 'one',
      presetId: preset.id,
      expectedRevision: 0,
      expectedPresetRevision: 1,
    };
    const op = (await f.prepare('model-preset-apply', args))!;
    await f.run('model-preset-update', {
      id: preset.id,
      expectedRevision: 1,
      name: 'New',
      ...fullPlan,
    });
    await expect(op.run(() => {})).rejects.toMatchObject({ code: 'stale-setting' });
    const current = (await f.prepare('model-preset-apply', {
      ...args,
      expectedPresetRevision: 2,
    }))!;
    await current.run(() => {});
    expect(f.registry.get('one')!.modelPlan!.sourcePresetName).toBe('New');
    await expect(
      f.prepare('model-preset-apply', { ...args, expectedPresetRevision: 2 }),
    ).rejects.toMatchObject({ code: 'stale-setting' });
  });

  it('applies Default following main and a preset with only a Routing Group for sub', async () => {
    const f = fixture();
    await f.run('model-preset-apply', {
      slug: 'one',
      presetId: f.pinned.id,
      expectedRevision: 0,
      expectedPresetRevision: f.pinned.revision,
    });
    expect(f.registry.get('one')!.modelPlan).toMatchObject({
      sub: { default: { kind: 'model', ...route } },
      assignmentDefault: route,
    });

    const group = f.routingGroups.create({
      name: 'Daily',
      members: [{ kind: 'model', ...route }],
    });
    const initial = f.presets.create({
      name: 'Group only',
      orchestrator: route,
      assignmentDefault: route,
    });
    const choice = { kind: 'group', group: group.id } as const;
    const preset = f.presets.setSub(initial.id, initial.revision, {
      choices: [choice],
      default: choice,
    });
    await f.run('model-preset-apply', {
      slug: 'two',
      presetId: preset.id,
      expectedRevision: 0,
      expectedPresetRevision: preset.revision,
    });
    expect(f.registry.get('two')!.modelPlan).toMatchObject({
      sub: { choices: [choice], default: choice },
      assignmentDefaultGroupId: group.id,
    });
  });

  it('validates Assignment effort choices and supports changing only Assignment models', async () => {
    const f = fixture();
    await f.run('model-plan-set', { slug: 'one', expectedRevision: 0, ...fullPlan });
    const patch = {
      assignmentDefault: alternate,
      assignmentModels: [
        {
          provider: alternate.provider,
          model: alternate.model,
          allowedEfforts: ['low', 'high'],
          defaultEffort: 'high',
        },
      ],
    };
    await f.run('model-plan-assignments-set', { slug: 'one', expectedRevision: 1, ...patch });
    expect(f.registry.get('one')!.modelPlan).toMatchObject({ orchestrator: alternate, ...patch });
    await expect(
      f.prepare('model-plan-assignments-set', {
        slug: 'one',
        expectedRevision: 2,
        ...patch,
        assignmentDefault: route,
      }),
    ).rejects.toMatchObject({ code: 'invalid-input' });
    await expect(
      f.prepare('home-model-set', { route: { ...route, apiKey: 'secret' }, expectedRevision: 1 }),
    ).rejects.toMatchObject({ code: 'invalid-input' });
  });
});

it('keeps Owner Tob model reads and mutations scoped to its own Bots', async () => {
  const f = fixture();
  f.registry.create({
    slug: 'foreign',
    displayName: 'Foreign',
    ownerHumanId: 'other-human',
    model: 'private-model',
  });
  await expect(f.run('model-plan', { slug: 'foreign' })).rejects.toMatchObject({
    code: 'permission-required',
  });
  await expect(
    f.prepare('model-plan-inherit', { slug: 'foreign', expectedRevision: 0 }),
  ).rejects.toMatchObject({ code: 'permission-required' });
  expect(JSON.stringify(await f.run('list'))).not.toContain('foreign');
});
