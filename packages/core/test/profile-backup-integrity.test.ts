import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { writeZip } from '../src/bots/zip-archive.js';
import { attachOperationalModule, validateOperationalSnapshot } from '../src/database/owner.js';
import { createCore } from '../src/plugin.js';
import {
  exportProfileBackup,
  inspectProfileBackup,
  restoreProfileBackup,
} from '../src/portability/package.js';
import { createTempRoot } from './helpers.js';
import { damageIndexEntries } from './support/operational-database.js';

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
    await exportProfileBackup(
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
    );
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
    await core.runtime.close();
    core.schedules.close();
    core.externalMessaging.close();
    core.operationalDatabase.close();
  }
});
