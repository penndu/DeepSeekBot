import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { writeZip } from '../src/bots/zip-archive.js';
import { attachOperationalModule, validateOperationalSnapshot } from '../src/database/owner.js';
import { createCore } from '../src/plugin.js';
import { inspectProfileBackup } from '../src/portability/package.js';
import {
  exportProfileBackup,
  restoreProfileBackup,
} from '../src/features/profile-storage/backup.js';
import { createTempRoot } from './helpers.js';
import { damageIndexEntries, databasePath } from './support/operational-database.js';

function exportCore(
  core: ReturnType<typeof createCore>,
  packagePath: string,
  options?: Parameters<typeof exportProfileBackup>[2],
) {
  return exportProfileBackup(
    {
      database: core.operationalDatabase,
      registry: core.registry,
      deletions: core.deletions,
      attachments: core.attachments,
      purge: core.contentPurge,
      version: 'test',
      runtimeVersions: async () => ({ host: '0.2.0-rc.1', tools: '0.2.0-rc.1' }),
      sessionCount: () => 0,
    },
    packagePath,
    options,
  );
}

async function closeCore(core: ReturnType<typeof createCore>) {
  await core.runtime.close();
  core.schedules.close();
  core.externalMessaging.close();
  core.operationalDatabase.close();
}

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
