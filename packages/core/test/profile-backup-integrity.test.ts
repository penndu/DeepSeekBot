import { createHash } from 'node:crypto';
import { existsSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';
import { writeZip } from '../src/bots/zip-archive.js';
import { attachOperationalModule, validateOperationalSnapshot } from '../src/database/owner.js';
import { createActivityDelivery } from '../src/live-activity/delivery.js';
import { createCore } from '../src/plugin.js';
import { PROFILE_BACKUP_PATH } from '../src/portability/http.js';
import { inspectProfileBackup, type ProfileBackupSource } from '../src/portability/package.js';
import {
  createProfileBackupHttp,
  exportProfileBackup,
  restoreProfileBackup,
} from '../src/features/profile-storage/backup.js';
import { createTempRoot } from './helpers.js';
import { damageIndexEntries, databasePath } from './support/operational-database.js';

const backupUrl = 'http://dsh.internal' + PROFILE_BACKUP_PATH;
const catalog = { list: async () => [], validate: async () => undefined };

function backupSource(core: ReturnType<typeof createCore>): ProfileBackupSource {
  return {
    database: core.operationalDatabase,
    registry: core.registry,
    deletions: core.deletions,
    attachments: core.attachments,
    purge: core.contentPurge,
    version: 'test',
    runtimeVersions: async () => ({ host: '0.2.0-rc.1', tools: '0.2.0-rc.1' }),
    sessionCount: () => 0,
  };
}

function exportCore(
  core: ReturnType<typeof createCore>,
  packagePath: string,
  options?: Parameters<typeof exportProfileBackup>[2],
) {
  return exportProfileBackup(backupSource(core), packagePath, options);
}

async function closeCore(core: ReturnType<typeof createCore>) {
  await core.runtime.close();
  core.schedules.close();
  core.externalMessaging.close();
  core.operationalDatabase.close();
}

it('keeps an unchanged Memory rescan from expiring the reviewed export', async () => {
  const dshHome = createTempRoot('profile-backup-memory-preview-');
  const seed = createCore({ dshHome });
  try {
    expect(seed.registry.create({ slug: 'keeper', displayName: 'Keeper' }).ok).toBe(true);
    await seed.runtime.reconcileMemoryChangesOnStartup?.();
    const memoryDir = seed.registry.memoryDirFor('keeper');
    if (memoryDir === undefined) throw new Error('Keeper has no Memory directory');
    const earlier = new Date('2020-01-01T00:00:00Z');
    utimesSync(join(memoryDir, '.gitattributes'), earlier, earlier);
  } finally {
    await closeCore(seed);
  }

  let start: (() => void) | undefined;
  const logs: string[] = [];
  const core = createCore({ dshHome, scheduleMemoryObservation: (callback) => (start = callback) });
  try {
    const handler = createProfileBackupHttp(
      { ...backupSource(core), log: (message) => logs.push(message) },
      dshHome,
      core.profileRecovery,
      catalog,
    );
    const preview = await (await handler(new Request(backupUrl))).json();
    if (!start) throw new Error('Startup Memory observation was not scheduled');
    start();
    await core.runtime.whenIdle();
    const response = await handler(
      new Request(backupUrl, { method: 'POST', body: JSON.stringify({ token: preview.token }) }),
    );
    expect(response.ok, response.ok ? undefined : [await response.text(), ...logs].join('\n')).toBe(
      true,
    );
    expect(response.headers.get('content-type')).toBe('application/octet-stream');
    const { manifest } = inspectProfileBackup(Buffer.from(await response.arrayBuffer()));
    expect(manifest.counts.bots).toBe(1);
  } finally {
    await closeCore(core);
  }
}, 45_000);

it('keeps the reviewed export valid when Live Activity has nothing to prune', async () => {
  const dshHome = createTempRoot('profile-backup-activity-preview-');
  const core = createCore({ dshHome });
  const delivery = createActivityDelivery({
    database: attachOperationalModule(core.operationalDatabase, 'live-activity'),
    provider: {
      capability: async () => undefined,
      async call() {
        throw new Error('An idle reconciliation must not call the provider');
      },
    },
    deviceActive: () => false,
    request: () => undefined,
  });
  try {
    const handler = createProfileBackupHttp(
      backupSource(core),
      dshHome,
      core.profileRecovery,
      catalog,
    );
    const preview = await (await handler(new Request(backupUrl))).json();
    await delivery.reconcile();
    const response = await handler(
      new Request(backupUrl, { method: 'POST', body: JSON.stringify({ token: preview.token }) }),
    );
    expect(response.headers.get('content-type')).toBe('application/octet-stream');
    expect(
      inspectProfileBackup(Buffer.from(await response.arrayBuffer())).manifest.counts.bots,
    ).toBe(0);
  } finally {
    delivery.dispose();
    await closeCore(core);
  }
});

it('keeps a reviewed export valid across an empty transaction and WAL checkpoint', async () => {
  const dshHome = createTempRoot('profile-backup-noop-preview-');
  const core = createCore({ dshHome });
  try {
    const handler = createProfileBackupHttp(
      backupSource(core),
      dshHome,
      core.profileRecovery,
      catalog,
    );
    const preview = await (await handler(new Request(backupUrl))).json();
    const module = attachOperationalModule(core.operationalDatabase, 'test');
    module.transaction(() => undefined);
    using connection = new DatabaseSync(core.operationalDatabase.databasePath);
    connection.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    const response = await handler(
      new Request(backupUrl, { method: 'POST', body: JSON.stringify({ token: preview.token }) }),
    );
    expect(response.headers.get('content-type')).toBe('application/octet-stream');
    expect(
      inspectProfileBackup(Buffer.from(await response.arrayBuffer())).manifest.counts.bots,
    ).toBe(0);
  } finally {
    await closeCore(core);
  }
});

it('reports active startup checks and holds the first preview through export', async () => {
  const dshHome = createTempRoot('profile-backup-startup-pause-');
  const core = createCore({ dshHome, scheduleMemoryObservation: () => undefined });
  try {
    const slugs = Array.from({ length: 5 }, (_, index) => `keeper-${index}`);
    for (const slug of slugs)
      expect(core.registry.create({ slug, displayName: slug }).ok).toBe(true);
    const scanning = core.runtime.reconcileMemoryChangesOnStartup?.();
    await new Promise<void>((resolve) => setImmediate(resolve));
    const handler = createProfileBackupHttp(
      backupSource(core),
      dshHome,
      core.profileRecovery,
      catalog,
      () => core.runtime.pauseStartupMemoryScans?.(),
    );
    const pending = await handler(
      new Request(backupUrl, { headers: { 'x-backup-prepare': 'start' } }),
    );
    expect(pending.status).toBe(202);
    const { token, startupChecks } = await pending.json();
    expect(startupChecks).toEqual({ done: 0, total: 4 });
    await Promise.all(slugs.map((slug) => core.runtime.startupMemoryScanFor?.(slug)));
    expect(core.runtime.startupMemoryScanFor?.('keeper-4')).toBeUndefined();
    const preview = await handler(
      new Request(backupUrl, { headers: { 'x-backup-prepare': token } }),
    );
    expect(preview.status).toBe(200);
    const response = await handler(
      new Request(backupUrl, { method: 'POST', body: JSON.stringify({ token }) }),
    );
    expect(response.headers.get('content-type')).toBe('application/octet-stream');
    expect(
      inspectProfileBackup(Buffer.from(await response.arrayBuffer())).manifest.counts.bots,
    ).toBe(5);
    await scanning;
  } finally {
    await closeCore(core);
  }
}, 120_000);

it('rejects a correctly hashed backup with an index that disagrees with its table', async () => {
  const core = createCore({ dshHome: createTempRoot('profile-backup-index-source-') });
  try {
    attachOperationalModule(core.operationalDatabase, 'test-index').transaction((database) => {
      database.exec(`
      CREATE TABLE test_records (id INTEGER PRIMARY KEY, value TEXT NOT NULL) STRICT;
      CREATE INDEX test_records_value ON test_records(value);
      INSERT INTO test_records VALUES (1, 'index-key-1');
    `);
    });
    const parent = createTempRoot('profile-backup-index-target-');
    const packagePath = join(parent, 'complete.botharness-backup');
    await exportCore(core, packagePath);
    const { manifest, entries } = inspectProfileBackup(readFileSync(packagePath));
    const snapshot = entries.find((entry) => entry.path === 'database.sqlite')!;
    const path = join(parent, snapshot.path);
    writeFileSync(path, snapshot.data);
    damageIndexEntries(path, 'test_records_value', ['index-key-1']);
    expect(validateOperationalSnapshot(path, 'quick_check')).toBe(manifest.schemaGeneration);
    const data = readFileSync(path);
    const changed = {
      ...manifest,
      files: manifest.files.map((file) =>
        file.path === snapshot.path
          ? { ...file, sha256: createHash('sha256').update(data).digest('hex') }
          : file,
      ),
    };
    const archive = writeZip(
      entries.map((entry) => {
        if (entry.path === 'manifest.json')
          return { ...entry, data: Buffer.from(JSON.stringify(changed)) };
        return entry.path === snapshot.path ? { ...entry, data } : entry;
      }),
    );
    const destination = join(parent, 'new-home');
    await expect(restoreProfileBackup(archive, destination)).rejects.toMatchObject({
      code: 'integrity-failed',
      message: expect.stringContaining('missing from index test_records_value'),
    });
    expect(existsSync(destination)).toBe(false);
  } finally {
    await closeCore(core);
  }
});

it('leaves the existing backup and Profile bytes alone when collecting a new backup fails', async () => {
  const core = createCore({ dshHome: createTempRoot('profile-backup-untouched-') });
  try {
    const parent = createTempRoot('profile-backup-existing-');
    const existing = join(parent, 'existing.backup');
    await exportCore(core, existing);
    const before = readFileSync(existing);
    const database = readFileSync(core.operationalDatabase.databasePath);
    const failed = join(parent, 'new.backup');
    await expect(
      exportCore(core, failed, {
        captured: () => {
          throw Object.assign(new Error('fixture file locked'), { code: 'EBUSY', syscall: 'open' });
        },
      }),
    ).rejects.toMatchObject({
      code: 'backup-file-locked',
      details: { step: 'collect', errno: 'EBUSY' },
    });
    expect(existsSync(failed)).toBe(false);
    expect(readFileSync(existing)).toEqual(before);
    expect(readFileSync(core.operationalDatabase.databasePath)).toEqual(database);
  } finally {
    await closeCore(core);
  }
});

it('refuses to export a Profile with an index that disagrees with its table', async () => {
  const dshHome = createTempRoot('profile-backup-index-export-');
  const seeded = createCore({ dshHome });
  attachOperationalModule(seeded.operationalDatabase, 'test-index').transaction((database) => {
    database.exec(`
      CREATE TABLE test_records (id INTEGER PRIMARY KEY, value TEXT NOT NULL) STRICT;
      CREATE INDEX test_records_value ON test_records(value);
      INSERT INTO test_records VALUES (1, 'index-key-1');
    `);
  });
  await closeCore(seeded);
  damageIndexEntries(databasePath(dshHome), 'test_records_value', ['index-key-1']);

  const core = createCore({ dshHome });
  try {
    expect(core.operationalDatabase.mode).toBe('ready');
    const packagePath = join(createTempRoot('profile-backup-index-refused-'), 'refused.backup');
    await expect(exportCore(core, packagePath)).rejects.toMatchObject({
      code: 'integrity-failed',
      message: expect.stringContaining('missing from index test_records_value'),
    });
    expect(existsSync(packagePath)).toBe(false);
  } finally {
    await closeCore(core);
  }
});
