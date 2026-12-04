import { defineSchemaPlan } from '../src/database/schema.js';
import { OWNER_HUMAN_CONTEXT } from '../src/humans/context.js';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { runBotCreateCli } from '../src/cli/bot-create-cli.js';
import { BOT_HARNESS_SCHEMA_PLAN } from '../src/database/schema-plan.js';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { createCore, type BotHarnessCore } from '../src/plugin.js';
import {
  attachOperationalModule,
  mountOperationalDatabase,
  validateOperationalSnapshot,
  withOperationalSnapshot,
} from '../src/database/owner.js';
import {
  inspectProfileBackup,
  profileBackupPreview,
  type ProfileBackupSource,
} from '../src/portability/package.js';
import { physicalDirectory } from '../src/portability/files.js';
import { writeZip } from '../src/bots/zip-archive.js';
import type { ModelCatalog } from '../src/models/catalog.js';
import { selectAssignmentRoute, type ModelRoute } from '../src/models/presets.js';
import { createModelRouteReadiness } from '../src/models/readiness.js';
import type { MessagingProvider } from '../src/messaging/provider.js';
import { PROFILE_BACKUP_PATH } from '../src/portability/http.js';
import {
  createProfileBackupHttp,
  exportProfileBackup,
  restoreProfileBackup,
} from '../src/features/profile-storage/backup.js';
import { requestListener } from './async-listener.js';

const roots: string[] = [];
const cores: BotHarnessCore[] = [];
const route = { provider: 'deepseek', model: 'deepseek-chat' };
const catalog: ModelCatalog = { list: async () => [], validate: async () => undefined };
afterEach(async () => {
  for (const core of cores.splice(0)) {
    await core.runtime.close();
    core.schedules.close();
    core.externalMessaging.close();
    core.operationalDatabase.close();
  }
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
function root() {
  const value = realpathSync(mkdtempSync(join(tmpdir(), 'bh-profile-backup-')));
  roots.push(value);
  return value;
}
function mount(home = root()) {
  const core = createCore({ dshHome: home });
  cores.push(core);
  expect(core.operationalDatabase.mode).toBe('ready');
  return core;
}
function source(core: BotHarnessCore): ProfileBackupSource {
  return {
    database: core.operationalDatabase,
    registry: core.registry,
    deletions: core.deletions,
    attachments: core.attachments,
    purge: core.contentPurge,
    version: 'test',
    runtimeVersions: async () => ({ host: '0.2.0-rc.1', tools: '0.2.0-rc.1' }),
    sessionCount: () => core.ownership.list().length,
  };
}

it('runs online preview, download and inspection through the CLI and the same Profile Backup owner', async () => {
  const core = mount();
  const handler = createProfileBackupHttp(source(core), root(), core.profileRecovery, catalog);
  const server = createServer(
    requestListener(async (request, response) => {
      const url = new URL(request.url ?? '/', 'http://localhost');
      if (url.pathname === '/') {
        if (url.searchParams.get('token') !== 'synthetic-private-token') {
          response.writeHead(401).end();
          return;
        }
        response.setHeader('set-cookie', 'authority=synthetic; HttpOnly');
        response.writeHead(302, { location: '/' }).end();
        return;
      }
      if (request.headers.cookie !== 'authority=synthetic') {
        response.writeHead(401).end();
        return;
      }
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(Buffer.from(chunk));
      const reply = await handler(
        new Request(url, {
          method: request.method ?? 'GET',
          ...(request.method === 'POST' ? { body: new Uint8Array(Buffer.concat(chunks)) } : {}),
        }),
      );
      response.writeHead(reply.status, Object.fromEntries(reply.headers));
      response.end(Buffer.from(await reply.arrayBuffer()));
    }),
  );
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Missing test listener');
    const invoke = async (args: string[], stdin = '') => {
      const stdout: string[] = [];
      const stderr: string[] = [];
      const code = await runBotCreateCli(args, {
        env: {
          DEEPSEEKBOT_HOST: `http://127.0.0.1:${address.port}`,
          DEEPSEEKBOT_HOST_TOKEN: 'synthetic-private-token',
        },
        stdout: (value) => stdout.push(value),
        stderr: (value) => stderr.push(value),
        readStdin: async () => stdin,
      });
      if (code === 0) expect(stderr).toEqual([]);
      expect(stdout).toHaveLength(1);
      expect(stdout[0]).not.toContain('synthetic-private-token');
      return { code, value: JSON.parse(stdout[0]!) };
    };
    const preview = await invoke(['profile-backup-preview']);
    for (const args of [
      ['profile-backup-restore'],
      ['profile-backup-authorize', 'keeper'],
      ['profile-backup-activate', 'keeper', '--confirm'],
      ['profile-backup-export'],
    ]) {
      const refused = await invoke(args);
      expect(refused.code).not.toBe(0);
      expect(refused.value).toMatchObject({ error: { code: 'usage' } });
    }
    expect((await invoke(['profile-backup-recovery'])).value).toMatchObject({ restored: false });
    expect(preview.code).toBe(0);
    expect(preview.value).toMatchObject({ bots: 0, confirmation: null });
    expect(preview.value).not.toHaveProperty('token');
    const confirmation = join(root(), 'confirmation.json');
    const saved = await invoke(['profile-backup-preview', '--out', confirmation]);
    expect(saved.value).toMatchObject({ bots: 0, confirmation: { path: confirmation } });
    expect(saved.value).not.toHaveProperty('token');
    const path = join(root(), 'download.botharness-backup');
    const unwritable = await invoke(
      ['profile-backup-export', '--out', join(root(), 'missing', 'backup'), '--confirmation-stdin'],
      readFileSync(confirmation, 'utf8'),
    );
    expect(unwritable.code).not.toBe(0);
    expect(unwritable.value).toMatchObject({
      error: {
        code: 'backup-destination-not-writable',
        details: { step: 'write', errno: 'ENOENT', syscall: 'mkdtemp' },
      },
    });
    const downloaded = await invoke([
      'profile-backup-export',
      '--out',
      path,
      '--confirmation-file',
      confirmation,
    ]);
    expect(downloaded.code).toBe(0);
    expect(downloaded.value).toMatchObject({ bytes: readFileSync(path).length });
    const inspected = await invoke(['profile-backup-inspect', '--file', path]);
    expect(inspected.code).toBe(0);
    expect(inspected.value).toMatchObject({ manifest: { version: 2, counts: { bots: 0 } } });
    const destination = join(root(), 'restored-cli');
    const restored = await invoke([
      'profile-backup-restore',
      '--file',
      path,
      '--new-home',
      destination,
      '--confirm',
    ]);
    expect(restored.code).toBe(0);
    expect(restored.value).toMatchObject({ state: 'stopped' });
    expect(mount(destination).registry.list()).toEqual([]);
    writeFileSync(path, 'damaged backup');
    const invalid = await invoke(['profile-backup-inspect', '--file', path]);
    expect(invalid.code).not.toBe(0);
    expect(invalid.value).toMatchObject({
      error: { code: 'package-invalid', operation: 'inspect' },
    });
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

it('reports unavailable source capability as an export refusal instead of a damaged package', async () => {
  const core = mount();
  const handler = createProfileBackupHttp(source(core), root(), core.profileRecovery, catalog);
  core.operationalDatabase.close();
  const response = await handler(new Request('http://dsh.internal' + PROFILE_BACKUP_PATH));
  expect(await response.json()).toMatchObject({
    error: { code: 'source-unavailable', operation: 'preview' },
  });
});

it('exports and restores compatible data from a newer DSH without a release-label lock', async () => {
  const { core } = await scene();
  const current = {
    ...source(core),
    runtimeVersions: async () => ({ host: '0.2.1-rc.3', tools: '0.2.1-rc.2' }),
  };
  expect(profileBackupPreview(current).bots).toBe(3);
  const parent = root();
  const path = join(parent, 'current.botharness-backup');
  await exportProfileBackup(current, path);
  const archive = readFileSync(path);
  expect(inspectProfileBackup(archive).manifest.producer.dsh).toBe('0.2.1-rc.3');
  expect(inspectProfileBackup(archive).manifest.producer).toMatchObject({ dshTools: '0.2.1-rc.2' });
  const destination = join(parent, 'restored');
  await restoreProfileBackup(archive, destination);
  const restored = mount(destination);
  expect(restored.registry.get('keeper')?.paused).toBe(true);
  expect(restored.ownership.resolve('old-orchestrator')?.botSlug).toBe('keeper');
});

it('restores the fixed historical v1 archive without rewriting it and keeps cold identity across restart', async () => {
  const archive = readFileSync(
    new URL('./fixtures/profile-backup/legacy-v1.botharness-backup', import.meta.url),
  );
  expect(inspectProfileBackup(archive).manifest).toMatchObject({
    version: 1,
    producer: { dsh: '0.2.0-rc.1' },
  });
  const destination = join(root(), 'historical');
  await restoreProfileBackup(archive, destination);
  let restored = mount(destination);
  const verify = () => {
    expect(restored.registry.get('keeper')).toMatchObject({
      createdAt: '2026-10-25T16:22:53.325Z',
      paused: true,
    });
    expect(
      readFileSync(join(restored.registry.memoryDirFor('keeper')!, 'SOUL.md'), 'utf8'),
    ).toContain('Synthetic Soul');
    expect(
      readFileSync(
        restored.attachments.fileTarget('file:8fe02f42-1218-4b1e-a4ba-debe6c6de967').path,
        'utf8',
      ),
    ).toBe('current editable bytes');
    expect(restored.channels.message('group-synthetic-history', 'kept')?.body).toBe(
      'Sensitive synthetic history',
    );
    expect(restored.channels.message('group-synthetic-history', 'purged')?.body).toBe('');
    expect(restored.contentPurge.checkpoint().facts).toHaveLength(1);
    expect(restored.registry.getHistorical('deleted-retained')).toBeDefined();
    expect(restored.ownership.contentAvailable('old-orchestrator')).toBe(false);
    expect(() => restored.profileRecovery.requireExecution('keeper')).toThrow(
      'Settings → Environment backup',
    );
  };
  verify();
  restored.schedules.close();
  await restored.runtime.close();
  restored.operationalDatabase.close();
  restored = mount(destination);
  verify();
});

it.each(['0.2.0-rc.2', '0.2.1-rc.2', '0.2.1-rc.3', '9.0.0-next.1', null])(
  'exports provenance %s without equating release labels to data compatibility',
  async (host) => {
    const core = mount();
    const current = { ...source(core), runtimeVersions: async () => ({ host, tools: null }) };
    const path = join(root(), 'portable.botharness-backup');
    const result = await exportProfileBackup(current, path);
    expect(result.manifest).toMatchObject({ version: 2, producer: { dsh: host, dshTools: null } });
    await restoreProfileBackup(readFileSync(path), join(root(), 'target'));
  },
);

it('delegates an older operational Schema Generation to the existing staged migrations', async () => {
  const core = mount();
  const older = mountOperationalDatabase({
    dshHome: root(),
    schemaPlan: defineSchemaPlan(
      BOT_HARNESS_SCHEMA_PLAN.migrations.filter((migration) => migration.generation <= 105),
    ),
  });
  try {
    expect(older.mode).toBe('ready');
    const path = join(root(), 'older.botharness-backup');
    await exportProfileBackup({ ...source(core), database: older }, path);
    expect(inspectProfileBackup(readFileSync(path)).manifest.schemaGeneration).toBe(105);
    const destination = join(root(), 'migrated');
    await restoreProfileBackup(readFileSync(path), destination);
    expect(mount(destination).operationalDatabase.generation).toBe(
      BOT_HARNESS_SCHEMA_PLAN.targetGeneration,
    );
  } finally {
    older.close();
  }
});

it.each([
  ['future format', 'format-upgrade-required'],
  ['future schema', 'upgrade-required'],
  ['missing core', 'core-contract-invalid'],
  ['optional core', 'core-contract-invalid'],
  ['unknown contract', 'dependency-incompatible'],
  ['unknown kind', 'dependency-incompatible'],
] as const)('refuses %s before publishing a restored destination', async (scenario, code) => {
  const archive = readFileSync(
    new URL('./fixtures/profile-backup/legacy-v1.botharness-backup', import.meta.url),
  );
  const { manifest, entries } = inspectProfileBackup(archive);
  const changed = {
    ...manifest,
    ...(scenario === 'future format' ? { version: 999 } : {}),
    ...(scenario === 'future schema' ? { schemaGeneration: 9999 } : {}),
    dependencies: manifest.dependencies.flatMap((dependency) => {
      if (dependency.kind !== 'runtime' || dependency.scope !== 'core') return [dependency];
      if (scenario === 'missing core') return [];
      if (scenario === 'optional core') return [{ ...dependency, required: false }];
      if (scenario === 'unknown contract') return [{ ...dependency, contract: 'future-core/99' }];
      return [dependency];
    }),
  };
  if (scenario === 'unknown kind')
    changed.dependencies.push({
      kind: 'future-extension',
      scope: 'extra',
      reference: 'future',
      required: true,
      contract: 'future/1',
    });
  const destination = join(root(), 'refused');
  const modified = writeZip(
    entries.map((entry) =>
      entry.path === 'manifest.json'
        ? { ...entry, data: Buffer.from(JSON.stringify(changed)) }
        : entry,
    ),
  );
  await expect(restoreProfileBackup(modified, destination)).rejects.toMatchObject({ code });
  expect(existsSync(destination)).toBe(false);
});
async function scene() {
  const home = root();
  const core = mount(home);
  const custom = join(root(), 'custom-memory');
  expect(
    core.registry.create({
      slug: 'keeper',
      displayName: 'Keeper',
      persona: 'Synthetic Soul',
      memoryDir: custom,
    }).ok,
  ).toBe(true);
  expect(core.registry.create({ slug: 'deleted-retained', displayName: 'Retained' }).ok).toBe(true);
  expect(core.registry.create({ slug: 'deleted-erased', displayName: 'Erased' }).ok).toBe(true);
  const preset = core.modelPresets.create({
    name: 'Reusable',
    orchestrator: route,
    assignmentDefault: route,
  });
  core.registry.applyModelPreset('keeper', preset);
  core.registry.customizeModelPlan('keeper', { ...route, model: 'independent-model' }, 1);
  core.modelPresets.update(preset.id, {
    name: 'Reusable edited later',
    expectedRevision: preset.revision,
    orchestrator: route,
    assignmentDefault: route,
  });
  core.registry.setComputerAccess('keeper', true);
  core.registry.setBrowserAccess('keeper', true);
  core.ownership.claim({
    sessionId: 'old-orchestrator',
    botSlug: 'keeper',
    rootRole: 'orchestrator',
    at: '2026-10-08T00:00:00Z',
  });
  const retained = core.deletions.preview('deleted-retained');
  await core.deletions.confirm(retained.slug, retained.token, false);
  const erased = core.deletions.preview('deleted-erased');
  expect(erased.eraseAvailable).toBe(true);
  await core.deletions.confirm(erased.slug, erased.token, true);
  const channel = core.channels.createGroup(OWNER_HUMAN_CONTEXT, {
    name: 'Synthetic history',
    members: [],
  });
  const file = await core.attachments.upload({
    name: 'editable.txt',
    data: (async function* () {
      yield Buffer.from('original');
    })(),
  });
  await core.channels.appendMessage(OWNER_HUMAN_CONTEXT, channel.id, {
    id: 'kept',
    at: '2026-10-08T00:00:00Z',
    body: 'Sensitive synthetic history',
    author: { kind: 'human' },
    attachments: [file],
  });
  writeFileSync(core.attachments.fileTarget(file.fileId!).path, 'current editable bytes');
  await core.channels.appendMessage(OWNER_HUMAN_CONTEXT, channel.id, {
    id: 'purged',
    at: '2026-10-08T00:00:01Z',
    body: 'Synthetic erased body',
    author: { kind: 'human' },
  });
  core.channels.deleteGroup(channel.id);
  const selected = core.contentPurge
    .sources(OWNER_HUMAN_CONTEXT, channel.id)
    .sources.find((item) => item.messageId === 'purged')!;
  const preview = core.contentPurge.preview(OWNER_HUMAN_CONTEXT, channel.id, [
    selected.sourceEventId,
  ]);
  core.contentPurge.confirm(
    OWNER_HUMAN_CONTEXT,
    channel.id,
    [selected.sourceEventId],
    preview.token,
  );
  return { core, home, custom, file, channel };
}

it('refuses a managed path reached through a symlink while canonical roots export', () => {
  const target = root();
  const child = join(target, 'child');
  mkdirSync(child);
  const link = join(root(), 'linked-home');
  try {
    symlinkSync(target, link);
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === 'EPERM') return;
    throw error;
  }
  expect(physicalDirectory(child)).toBe(realpathSync(child));
  expect(() => physicalDirectory(join(link, 'child'))).toThrowError(
    expect.objectContaining({ code: 'backup-unsupported-path' }),
  );
});

it('round trips the complete core, custom/deleted Memory, editable attachment identity, real purge checkpoint and independent plans across cold restart', async () => {
  const { core, file, channel } = await scene();
  const parent = root();
  const packagePath = join(parent, 'complete.botharness-backup');
  const originalPlan = core.registry.get('keeper')!.modelPlan;
  const templates = core.modelPresets.list();
  const receipt = await exportProfileBackup(source(core), packagePath);
  expect(receipt.bytes).toBe(readFileSync(packagePath).length);
  expect(receipt.manifest.purge.facts).toHaveLength(1);
  expect(
    receipt.manifest.memories.find((repo) => repo.slug === 'deleted-erased')?.disposition,
  ).toBe('erased');
  const destination = join(parent, 'restored');
  await restoreProfileBackup(readFileSync(packagePath), destination);
  let restored = mount(destination);
  expect(restored.modelPresets.list()).toEqual(templates);
  expect(restored.registry.get('keeper')?.modelPlan).toEqual(originalPlan);
  expect(restored.registry.get('keeper')).toMatchObject({
    paused: true,
    browserAccess: false,
    computerAccess: false,
    workspaces: [],
  });
  expect(
    readFileSync(join(restored.registry.memoryDirFor('keeper')!, 'SOUL.md'), 'utf8'),
  ).toContain('Synthetic Soul');
  expect(readFileSync(restored.attachments.fileTarget(file.fileId!).path, 'utf8')).toBe(
    'current editable bytes',
  );
  expect(restored.contentPurge.checkpoint().facts).toHaveLength(1);
  expect(restored.channels.message(channel.id, 'purged')?.body).toBe('');
  expect(restored.channels.message(channel.id, 'kept')?.body).toBe('Sensitive synthetic history');
  expect(restored.ownership.resolve('old-orchestrator')?.botSlug).toBe('keeper');
  expect(restored.ownership.contentAvailable('old-orchestrator')).toBe(false);
  expect(() => restored.profileRecovery.requireExecution('keeper')).toThrow(
    'Settings → Environment backup',
  );
  expect(() => restored.profileRecovery.activate('keeper', true)).toThrow();
  await restored.profileRecovery.authorizeModel('keeper', catalog);
  expect(() => restored.profileRecovery.activate('keeper', false)).toThrow();
  const fresh = restored.profileRecovery.activate('keeper', true);
  expect(fresh).not.toBe('old-orchestrator');
  expect(restored.ownership.contentAvailable(fresh)).toBe(true);
  expect(() => restored.profileRecovery.requireExecution('keeper')).not.toThrow();
  restored.schedules.close();
  await restored.runtime.close();
  restored.operationalDatabase.close();
  restored = mount(destination);
  expect(restored.profileRecovery.activate('keeper', true)).toBe(fresh);
  expect(restored.registry.getHistorical('deleted-retained')).toBeDefined();
  expect(restored.deletions.get('deleted-retained')?.memoryDir).toContain(destination);
  expect(
    restored.registry.create({ slug: 'new-after-restore', displayName: 'New identity' }).ok,
  ).toBe(true);
  expect(() => restored.profileRecovery.requireExecution('new-after-restore')).not.toThrow();
  expect((await restored.profileRecovery.status(catalog)).bots.map((bot) => bot.slug)).toEqual([
    'keeper',
  ]);
});

it('preserves independent model snapshots, Assignment choices and template revisions without importing credentials or falling back after restore', async () => {
  const home = root();
  const core = mount(home);
  for (const slug of ['customized', 'applied'])
    expect(core.registry.create({ slug, displayName: slug }).ok).toBe(true);
  const reasoning = { ...route, model: 'reasoner', reasoningEffort: 'high' };
  const choices = [
    { ...route, allowedEfforts: [''], defaultEffort: '' },
    {
      provider: reasoning.provider,
      model: reasoning.model,
      allowedEfforts: ['low', 'high'],
      defaultEffort: 'high',
      note: 'Use for hard debugging',
    },
  ];
  const template = core.modelPresets.create({
    name: 'Shared template',
    orchestrator: route,
    assignmentDefault: reasoning,
    assignmentModels: choices,
  });
  for (const slug of ['customized', 'applied'])
    expect(core.registry.applyModelPreset(slug, template).ok).toBe(true);
  expect(core.registry.customizeModelPlan('customized', reasoning, 1).ok).toBe(true);
  expect(core.registry.setAssignmentModels('customized', route, choices, 2).ok).toBe(true);
  const editedTemplate = core.modelPresets.update(template.id, {
    expectedRevision: template.revision,
    name: 'Edited after applying',
    orchestrator: { ...route, model: 'template-only-model' },
    assignmentDefault: route,
    assignmentModels: [choices[0]!],
  });
  expect(editedTemplate?.revision).toBe(2);
  const customized = core.registry.get('customized')!.modelPlan!;
  const applied = core.registry.get('applied')!.modelPlan!;
  expect(customized).toMatchObject({
    revision: 3,
    sourcePresetId: template.id,
    orchestrator: reasoning,
    assignmentDefault: route,
    overrides: ['main', 'sub'],
  });
  expect(applied).toMatchObject({
    revision: 1,
    sourcePresetId: template.id,
    sourcePresetName: 'Edited after applying',
    orchestrator: { ...route, model: 'template-only-model' },
    assignmentDefault: route,
  });
  const credential = 'SYNTHETIC-EXCLUDED-PROFILE-CREDENTIAL';
  writeFileSync(join(home, '.credentials.yaml'), 'deepseek: ' + credential);
  const path = join(root(), 'model-plans.botharness-backup');
  await exportProfileBackup(source(core), path);
  const archive = readFileSync(path);
  const inspected = inspectProfileBackup(archive);
  expect(inspected.entries.some((entry) => entry.data.includes(Buffer.from(credential)))).toBe(
    false,
  );
  expect(inspected.manifest.dependencies).toContainEqual({
    kind: 'model',
    scope: 'customized/assignment-option',
    reference: JSON.stringify(choices[1]),
    required: false,
    contract: 'assignment-model-option/1',
  });
  const destination = join(root(), 'restored');
  await restoreProfileBackup(archive, destination);
  expect(existsSync(join(destination, '.credentials.yaml'))).toBe(false);
  let restored = mount(destination);
  expect(restored.modelPresets.list()).toEqual([editedTemplate]);
  const restoredCustomized = restored.registry.get('customized')!.modelPlan!;
  const restoredApplied = restored.registry.get('applied')!.modelPlan!;
  expect(restoredCustomized).toEqual(customized);
  expect(restoredApplied).toEqual(applied);
  const validated: ModelRoute[] = [];
  let available = false;
  const targetCatalog: ModelCatalog = {
    list: async () => [],
    validate: async (selected) => {
      validated.push(selected);
      if (!available) throw new Error('Target provider, model or credential is unavailable');
    },
  };
  await expect(
    restored.profileRecovery.authorizeModel('customized', targetCatalog),
  ).rejects.toThrow('unavailable');
  expect(() => restored.profileRecovery.activate('customized', true)).toThrow();
  available = true;
  await restored.profileRecovery.authorizeModel('customized', targetCatalog);
  restored.profileRecovery.activate('customized', true);
  const readiness = createModelRouteReadiness(restored.registry, targetCatalog);
  expect(selectAssignmentRoute(restoredCustomized)).toEqual(route);
  expect(selectAssignmentRoute(restoredApplied)).toEqual(route);
  const selected = selectAssignmentRoute(restoredCustomized, {
    provider: reasoning.provider,
    model: reasoning.model,
  });
  await readiness.prepare('customized', 'assignment', selected);
  expect(validated.at(-1)).toEqual(reasoning);
  expect(() =>
    selectAssignmentRoute(restoredCustomized, { ...route, model: 'outside-allowlist' }),
  ).toThrow('not allowed');
  expect(() =>
    selectAssignmentRoute(restoredCustomized, { ...reasoning, reasoningEffort: 'medium' }),
  ).toThrow('not allowed');
  available = false;
  const attempts = validated.length;
  await expect(readiness.prepare('customized', 'assignment', selected)).rejects.toThrow(
    'unavailable',
  );
  expect(validated.slice(attempts)).toEqual([reasoning]);
  restored.modelPresets.update(template.id, {
    expectedRevision: editedTemplate!.revision,
    name: 'Target-local template edit',
    orchestrator: route,
    assignmentDefault: route,
    assignmentModels: [choices[0]!],
  });
  restored.schedules.close();
  await restored.runtime.close();
  restored.operationalDatabase.close();
  restored = mount(destination);
  expect(restored.modelPresets.get(template.id)?.revision).toBe(3);
  expect(restored.registry.get('customized')?.modelPlan).toEqual({
    ...customized,
    sourcePresetName: 'Target-local template edit',
  });
  expect(restored.registry.get('applied')?.modelPlan).toMatchObject({
    sourcePresetName: 'Target-local template edit',
    orchestrator: route,
  });
  expect(() => restored.profileRecovery.requireExecution('customized')).not.toThrow();
  expect(() => restored.profileRecovery.requireExecution('applied')).toThrow();
});

it('suspends a real provider grant and preserves issued Outbox uncertainty without replay across restore', async () => {
  const core = mount();
  expect(core.registry.create({ slug: 'keeper', displayName: 'Keeper' }).ok).toBe(true);
  core.registry.applyModelPreset(
    'keeper',
    core.modelPresets.create({
      name: 'Explicit route',
      orchestrator: route,
      assignmentDefault: route,
    }),
  );
  let sends = 0;
  let settle!: (value: { accepted: true }) => void;
  let entered!: () => void;
  const issuing = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const effect = new Promise<{ accepted: true }>((resolve) => {
    settle = resolve;
  });
  const account = {
    ref: 'account',
    platform: 'test',
    name: 'Synthetic account',
    fingerprint: 'a'.repeat(64),
    connected: true,
  };
  const target = { ref: 'self', name: 'Synthetic target', digest: 'b'.repeat(64) };
  const provider: MessagingProvider = {
    id: 'test-provider',
    accounts: async () => [account],
    targets: async () => [target],
    inspect: async () => ({ account, target }),
    send: async () => {
      sends++;
      entered();
      return effect;
    },
  };
  core.externalMessaging.register(provider);
  const grant = await core.externalMessaging.authorize({
    botSlug: 'keeper',
    providerId: provider.id,
    accountRef: account.ref,
    targetRef: target.ref,
    fingerprint: account.fingerprint,
    targetDigest: target.digest,
  });
  const sending = core.externalMessaging.send(
    'keeper',
    grant.id,
    'issued-request',
    'Synthetic issued effect',
  );
  await issuing;
  const path = join(root(), 'in-flight.botharness-backup');
  await exportProfileBackup(source(core), path);
  settle({ accepted: true });
  await sending;
  const destination = join(root(), 'restored');
  await restoreProfileBackup(readFileSync(path), destination);
  const restored = mount(destination);
  restored.externalMessaging.register(provider);
  expect(restored.registry.get('keeper')?.paused).toBe(true);
  expect((await restored.externalMessaging.snapshot('keeper')).grants[0]?.suspendedReason).toBe(
    'rebind-required',
  );
  await restored.profileRecovery.authorizeModel('keeper', catalog);
  restored.profileRecovery.activate('keeper', true);
  const snapshot = await restored.externalMessaging.snapshot('keeper');
  expect(snapshot.grants[0]).toMatchObject({
    suspendedReason: 'rebind-required',
    availability: 'unavailable',
  });
  expect(snapshot.intents[0]).toMatchObject({
    state: 'unknown-outcome',
    reason: 'disaster-restore-no-replay',
  });
  expect(sends).toBe(1);
  await expect(
    restored.externalMessaging.send(
      'keeper',
      grant.id,
      'new-after-restore',
      'Must remain suspended',
    ),
  ).rejects.toThrow();
  expect(sends).toBe(1);
});

it('keeps existing output and releases the Backup Barrier after mutable-file failure, space refusal and cancellation', async () => {
  const { core, custom } = await scene();
  const parent = root();
  const target = join(parent, 'complete.botharness-backup');
  await expect(
    exportProfileBackup(source(core), target, { availableBytes: () => 0 }),
  ).rejects.toMatchObject({ code: 'disk-space-insufficient' });
  expect(existsSync(target)).toBe(false);
  await expect(
    exportProfileBackup(source(core), target, {
      captured: () => writeFileSync(join(custom, 'SOUL.md'), 'changed while captured'),
    }),
  ).rejects.toMatchObject({ code: 'snapshot-changed' });
  expect(core.registry.update('keeper', { displayName: 'Still writable' }).ok).toBe(true);
  const controller = new AbortController();
  await expect(
    exportProfileBackup(source(core), target, {
      signal: controller.signal,
      captured: () => controller.abort(),
    }),
  ).rejects.toThrow();
  expect(existsSync(target)).toBe(false);
  await exportProfileBackup(source(core), target);
  const prior = readFileSync(target);
  await expect(exportProfileBackup(source(core), target)).rejects.toMatchObject({
    code: 'destination-exists',
  });
  expect(readFileSync(target)).toEqual(prior);
});

it('refuses missing retained Memory or attachment bytes rather than publishing a partial core', async () => {
  const { core, file } = await scene();
  const target = join(root(), 'missing.botharness-backup');
  rmSync(core.attachments.fileTarget(file.fileId!).path);
  await expect(exportProfileBackup(source(core), target)).rejects.toMatchObject({
    code: 'required-file-missing',
  });
  const retained = core.deletions.get('deleted-retained')!.memoryDir;
  rmSync(retained, { recursive: true });
  await expect(exportProfileBackup(source(core), target)).rejects.toMatchObject({
    code: 'required-file-missing',
  });
});

it('rejects damaged/hash-missing/unsafe/newer packages and cancelled or racing restore without a committed destination', async () => {
  const { core } = await scene();
  const parent = root();
  const packagePath = join(parent, 'complete.botharness-backup');
  await exportProfileBackup(source(core), packagePath);
  const archive = readFileSync(packagePath);
  const parsed = inspectProfileBackup(archive);
  const destination = join(parent, 'new-home');
  const damaged = parsed.entries.map((entry) =>
    entry.path === 'database.sqlite' ? { ...entry, data: Buffer.from('bad sqlite') } : entry,
  );
  await expect(restoreProfileBackup(writeZip(damaged), destination)).rejects.toMatchObject({
    code: 'package-invalid',
  });
  const metadata = parsed.entries.find((entry) => entry.path === 'manifest.json')!;
  const incompatible = {
    ...parsed.manifest,
    dependencies: [
      ...parsed.manifest.dependencies,
      {
        kind: 'runtime',
        scope: 'required-extension',
        reference: 'unavailable@1',
        required: true,
        contract: 'unknown/1',
      },
    ],
  };
  await expect(
    restoreProfileBackup(
      writeZip(
        parsed.entries.map((entry) =>
          entry === metadata
            ? { ...entry, data: Buffer.from(JSON.stringify(incompatible)) }
            : entry,
        ),
      ),
      destination,
    ),
  ).rejects.toMatchObject({ code: 'dependency-incompatible' });
  expect(existsSync(destination)).toBe(false);
  const future = { ...parsed.manifest, schemaGeneration: 9999 };
  await expect(
    restoreProfileBackup(
      writeZip(
        parsed.entries.map((entry) =>
          entry === metadata ? { ...entry, data: Buffer.from(JSON.stringify(future)) } : entry,
        ),
      ),
      destination,
    ),
  ).rejects.toMatchObject({ code: 'upgrade-required' });
  expect(() =>
    inspectProfileBackup(
      writeZip([...parsed.entries, { path: '../escape', data: Buffer.from('bad') }]),
    ),
  ).toThrow();
  const badDb = Buffer.from('not a database');
  const consistent = {
    ...parsed.manifest,
    files: parsed.manifest.files.map((file) =>
      file.path === 'database.sqlite'
        ? { ...file, bytes: badDb.length, sha256: createHash('sha256').update(badDb).digest('hex') }
        : file,
    ),
  };
  consistent.counts.bytes = consistent.files.reduce((sum, file) => sum + file.bytes, 0);
  await expect(
    restoreProfileBackup(
      writeZip(
        parsed.entries.map((entry) =>
          entry === metadata
            ? { ...entry, data: Buffer.from(JSON.stringify(consistent)) }
            : entry.path === 'database.sqlite'
              ? { ...entry, data: badDb }
              : entry,
        ),
      ),
      destination,
    ),
  ).rejects.toThrow();
  expect(existsSync(destination)).toBe(false);
  const controller = new AbortController();
  await expect(
    restoreProfileBackup(archive, destination, {
      signal: controller.signal,
      beforeCommit: () => controller.abort(),
    }),
  ).rejects.toThrow();
  expect(existsSync(destination)).toBe(false);
  await expect(
    restoreProfileBackup(archive, destination, { beforeCommit: () => mkdirSync(destination) }),
  ).rejects.toMatchObject({ code: 'destination-exists' });
  expect(existsSync(join(destination, 'botharness'))).toBe(false);
});

it('uses the real Writer Lease and invalidates the snapshot revision after a write', async () => {
  const core = mount();
  const parent = root();
  const second = mountOperationalDatabase({ dshHome: join(core.rootDir, '..', '..') });
  expect(second.recovery?.code).toBe('lease-unavailable');
  second.close();
  const port = attachOperationalModule(core.operationalDatabase, 'test');
  const snapshot = join(parent, 'snapshot.sqlite');
  await withOperationalSnapshot(
    core.operationalDatabase,
    snapshot,
    () => {},
    async (unchanged) => {
      expect(validateOperationalSnapshot(snapshot)).toBe(core.operationalDatabase.generation);
      expect(unchanged()).toBe(true);
      port.transaction(() => undefined);
      expect(unchanged()).toBe(true);
      port.transaction((database) =>
        database.exec('CREATE TABLE backup_revision_test (id INTEGER)'),
      );
      expect(unchanged()).toBe(false);
    },
  );
});

it('exports through the Settings transport only after a current preview, inspects the resulting file and gates activation on authorization', async () => {
  const { core } = await scene();
  const handler = createProfileBackupHttp(source(core), root(), core.profileRecovery, catalog);
  const request = (suffix = '', value?: unknown) =>
    new Request('http://dsh.internal' + PROFILE_BACKUP_PATH + suffix, {
      ...(value === undefined ? {} : { method: 'POST', body: JSON.stringify(value) }),
    });
  const stale = await (await handler(request())).json();
  core.registry.update('keeper', { displayName: 'Changed since preview' });
  expect(await (await handler(request('', { token: stale.token }))).json()).toMatchObject({
    error: { code: 'preview-stale' },
  });
  const preview = await (await handler(request())).json();
  const downloaded = await handler(request('', { token: preview.token }));
  expect(downloaded.status).toBe(200);
  const archive = Buffer.from(await downloaded.arrayBuffer());
  expect(Number(downloaded.headers.get('content-length'))).toBe(archive.length);
  const inspected = await handler(
    new Request('http://dsh.internal' + PROFILE_BACKUP_PATH + '/inspect', {
      method: 'POST',
      body: new Uint8Array(archive),
    }),
  );
  expect(await inspected.json()).toMatchObject({
    bytes: archive.length,
    restore: 'trusted-local-stopped-profile-only',
  });
  const destination = join(root(), 'restored');
  await restoreProfileBackup(archive, destination);
  const restored = mount(destination);
  const targetHandler = createProfileBackupHttp(
    source(restored),
    root(),
    restored.profileRecovery,
    catalog,
  );
  expect(
    await (
      await targetHandler(request('/activate', { slug: 'keeper', acknowledgeSplitBrain: true }))
    ).json(),
  ).toMatchObject({ error: { code: 'activation-required' } });
  await targetHandler(request('/authorize', { slug: 'keeper' }));
  expect(
    await (
      await targetHandler(request('/activate', { slug: 'keeper', acknowledgeSplitBrain: true }))
    ).json(),
  ).toMatchObject({ restored: true, bots: [{ slug: 'keeper', activated: true }] });
  const plan = restored.registry.get('keeper')!.modelPlan!;
  restored.registry.customizeModelPlan(
    'keeper',
    { ...route, model: 'drifted-model' },
    plan.revision,
  );
  expect(() => restored.profileRecovery.requireExecution('keeper')).not.toThrow();
  const unavailable: ModelCatalog = {
    list: async () => [],
    validate: async () => {
      throw new Error('missing target credential');
    },
  };
  await expect(restored.profileRecovery.authorizeModel('keeper', unavailable)).rejects.toThrow();
  expect(() => restored.profileRecovery.requireExecution('keeper')).not.toThrow();
});

it('rejects a self-consistent manifest whose database references omitted attachment bytes and preserves the source', async () => {
  const { core, file } = await scene();
  const path = join(root(), 'complete.botharness-backup');
  await exportProfileBackup(source(core), path);
  const parsed = inspectProfileBackup(readFileSync(path));
  const prefix = 'attachments/files/' + file.fileId!.slice(5) + '/';
  const files = parsed.manifest.files.filter((entry) => !entry.path.startsWith(prefix));
  expect(files.length).toBeLessThan(parsed.manifest.files.length);
  const manifest = {
    ...parsed.manifest,
    files,
    counts: {
      ...parsed.manifest.counts,
      files: files.length,
      bytes: files.reduce((sum, entry) => sum + entry.bytes, 0),
    },
  };
  const archive = writeZip(
    parsed.entries
      .filter((entry) => !entry.path.startsWith(prefix))
      .map((entry) =>
        entry.path === 'manifest.json'
          ? { ...entry, data: Buffer.from(JSON.stringify(manifest)) }
          : entry,
      ),
  );
  const destination = join(root(), 'bad-closure');
  await expect(restoreProfileBackup(archive, destination)).rejects.toMatchObject({
    code: 'required-file-missing',
  });
  expect(existsSync(destination)).toBe(false);
  expect(readFileSync(core.attachments.fileTarget(file.fileId!).path, 'utf8')).toBe(
    'current editable bytes',
  );
});
