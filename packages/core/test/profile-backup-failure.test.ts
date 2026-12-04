import { homedir } from 'node:os';
import { dirname, join, parse } from 'node:path';
import type { BackupStep } from '@botharness/host-protocol/profile-backup-error';
import { expect, it } from 'vitest';
import {
  backupCauseStack,
  classifyBackupFailure,
  redactBackupPath,
} from '../src/portability/failure.js';
import { ProfileBackupError } from '../src/portability/files.js';

const profile = join(homedir(), 'private-profile');
const path = join(profile, 'botharness', 'recovery-git', '记录.txt');
const cases: [string, BackupStep, 'source' | 'destination' | 'archive', string][] = [
  ['EACCES', 'write', 'destination', 'backup-destination-not-writable'],
  ['EPERM', 'write', 'destination', 'backup-destination-not-writable'],
  ['EROFS', 'write', 'destination', 'backup-destination-not-writable'],
  ['EACCES', 'collect', 'source', 'backup-source-not-readable'],
  ['EBUSY', 'collect', 'source', 'backup-file-locked'],
  [
    'EPERM',
    'collect',
    'source',
    process.platform === 'win32' ? 'backup-file-locked' : 'backup-source-not-readable',
  ],
  ['ENAMETOOLONG', 'collect', 'source', 'backup-path-too-long'],
  ['ENAMETOOLONG', 'write', 'destination', 'backup-path-too-long'],
  ['ENOSPC', 'write', 'destination', 'disk-space-insufficient'],
  ['ENOENT', 'collect', 'source', 'backup-source-changed'],
  ['ENOENT', 'verify', 'source', 'backup-source-changed'],
  ['ENOENT', 'write', 'destination', 'backup-destination-not-writable'],
  ['EIO', 'verify', 'archive', 'backup-io-failed'],
];

it.each(cases)('classifies %s in %s (%s) as %s', (errno, step, target, code) => {
  const cause = Object.assign(new Error(`Private error at ${path}`), {
    code: errno,
    syscall: 'open',
    path,
  });
  const failure = classifyBackupFailure(cause, { step, target, profile, version: '1.8.0' });
  expect(failure).toMatchObject({
    code,
    details: {
      errno,
      step,
      syscall: 'open',
      path: '<profile>/botharness/recovery-git/记录.txt',
      version: '1.8.0',
      os: process.platform,
    },
  });
  expect(failure.message).not.toContain(profile);
  expect(backupCauseStack(failure)).toContain(cause.stack);
});

it('finds a nested SQLite lock and keeps the failing cause out of public details', () => {
  const cause = Object.assign(new Error('database is locked'), {
    code: 'ERR_SQLITE_ERROR',
    errcode: 261,
  });
  const error = new ProfileBackupError('required-file-missing', 'Could not read an attachment', {
    cause,
  });
  const failure = classifyBackupFailure(error, {
    step: 'collect',
    target: 'source',
    version: '1.8.0',
    profile,
    path,
  });
  expect(failure).toMatchObject({
    code: 'backup-file-locked',
    details: { step: 'collect', errno: 'SQLITE_BUSY', syscall: 'sqlite' },
  });
  expect(backupCauseStack(failure)).toContain(cause.stack);
  expect(JSON.stringify(failure.details)).not.toContain('database is locked');
});

it('preserves relative paths under trusted roots and hides paths outside those roots', () => {
  expect(redactBackupPath(path, { profile })).toBe('<profile>/botharness/recovery-git/记录.txt');
  expect(redactBackupPath(join(homedir(), 'memory', 'note.md'), { profile })).toBe(
    '<home>/memory/note.md',
  );
  expect(redactBackupPath(join(parse(profile).root, 'unrelated', 'private.txt'), { profile })).toBe(
    '<external>',
  );
  expect(
    redactBackupPath(join(profile, 'archives', 'backup'), {
      destination: join(profile, 'archives'),
    }),
  ).toBe('<destination>/backup');
  expect(
    redactBackupPath(join(dirname(profile), 'private-profile-other', 'note.md'), { profile }),
  ).toBe('<home>/private-profile-other/note.md');
  expect(redactBackupPath('relative-private-path', { profile })).toBe('<external>');
});

it.runIf(process.platform === 'win32')(
  'distinguishes overlong Windows paths that report ENOENT from missing files',
  () => {
    const tooLong = join(profile, 'x'.repeat(300));
    const cause = Object.assign(new Error('file not found'), {
      code: 'ENOENT',
      syscall: 'stat',
      path: tooLong,
    });
    const failure = classifyBackupFailure(cause, {
      step: 'collect',
      target: 'source',
      profile,
      version: '1.8.0',
    });
    expect(failure).toMatchObject({
      code: 'backup-path-too-long',
      details: { step: 'collect', errno: 'ENOENT' },
    });
  },
);
