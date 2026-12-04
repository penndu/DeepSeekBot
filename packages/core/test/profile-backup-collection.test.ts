import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { attachOperationalModule } from '../src/database/owner.js';
import { exportProfileBackup } from '../src/features/profile-storage/backup.js';
import { createCore, type BotHarnessCore } from '../src/plugin.js';
import { inspectProfileBackup, type ProfileBackupSource } from '../src/portability/package.js';

let root: string;
let core: BotHarnessCore;
let source: ProfileBackupSource;
let destination: string;

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'bh-profile-collect-')));
  core = createCore({ dshHome: root });
  expect(core.operationalDatabase.mode).toBe('ready');
  source = {
    database: core.operationalDatabase,
    registry: core.registry,
    deletions: core.deletions,
    attachments: core.attachments,
    purge: core.contentPurge,
    version: 'test',
    runtimeVersions: async () => ({ host: null, tools: null }),
    sessionCount: () => 0,
  };
  destination = join(root, 'environment.botharness-backup');
});

afterEach(async () => {
  vi.restoreAllMocks();
  await core.runtime.close();
  core.schedules.close();
  core.externalMessaging.close();
  core.operationalDatabase.close();
  rmSync(root, { recursive: true, force: true });
});

it('exports a large Profile when advancing reads take longer than five seconds', async () => {
  const payload = Buffer.alloc(12 * 1024 * 1024, 65);
  const recovery = join(root, 'botharness', 'recovery-git');
  mkdirSync(recovery, { recursive: true });
  writeFileSync(join(recovery, 'large.bin'), payload);
  const now = performance.now.bind(performance);
  let delay = 0;
  let previousBytes = 0;
  let finalFiles = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => now() + delay);

  const receipt = await exportProfileBackup(source, destination, {
    captured() {
      delay = Math.max(delay, 6000);
    },
    onProgress(progress) {
      if (!progress) return;
      if (progress.bytes > previousBytes) delay += 600;
      expect(progress.bytes).toBeGreaterThanOrEqual(previousBytes);
      previousBytes = progress.bytes;
      finalFiles = progress.filesDone;
    },
  });
  expect(delay).toBeGreaterThan(5000);
  expect(finalFiles).toBe(receipt.manifest.counts.files);
  const { entries } = inspectProfileBackup(readFileSync(destination));
  expect(
    entries.find((entry) => entry.path === 'recovery-git/large.bin')?.data.equals(payload),
  ).toBe(true);
});

it('refuses a concurrent database write and leaves the write intact', async () => {
  const port = attachOperationalModule(core.operationalDatabase, 'backup-test');
  await expect(
    exportProfileBackup(source, destination, {
      captured() {
        port.transaction((db) =>
          db.exec('CREATE TABLE backup_collection_test (id INTEGER) STRICT'),
        );
      },
    }),
  ).rejects.toMatchObject({ code: 'snapshot-changed' });
  expect(existsSync(destination)).toBe(false);
  port.transaction((db) => db.exec('DROP TABLE backup_collection_test'));
});

it('diagnoses a stalled collect and leaves no published archive', async () => {
  const now = performance.now.bind(performance);
  let delay = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => now() + delay);
  await expect(
    exportProfileBackup(source, destination, {
      captured() {
        delay = 31_000;
      },
    }),
  ).rejects.toMatchObject({
    code: 'backup-collect-timeout',
    details: { step: 'collect' },
  });
  expect(existsSync(destination)).toBe(false);
  delay = 0;
  await exportProfileBackup(source, destination);
  expect(existsSync(destination)).toBe(true);
});
