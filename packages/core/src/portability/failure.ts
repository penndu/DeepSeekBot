import { homedir } from 'node:os';
import { isAbsolute, relative, sep } from 'node:path';
import {
  backupFailureDetailsSchema,
  type BackupFailureDetails,
  type BackupStep,
} from '@botharness/host-protocol/profile-backup-error';
import { ProfileBackupError } from './files.js';
import { OperationalDatabaseError } from '../database/owner-errors.js';

export class BackupFailure extends ProfileBackupError {
  constructor(
    code: string,
    message: string,
    readonly details: BackupFailureDetails,
    cause: unknown,
  ) {
    super(code, message, { cause });
  }
}

type FailureContext = {
  step: BackupStep;
  target: 'source' | 'destination' | 'archive';
  version: string;
  profile?: string;
  destination?: string | undefined;
  path?: string | undefined;
  databasePath?: string;
  cancelled?: boolean | undefined;
};

export function redactBackupPath(
  path: string,
  roots: Pick<FailureContext, 'profile' | 'destination'>,
): string {
  if (!isAbsolute(path)) return '<external>';
  for (const [name, root] of [
    ['profile', roots.profile],
    ['destination', roots.destination],
    ['home', homedir()],
  ]) {
    if (root === undefined) continue;
    const local = relative(root, path);
    if (local === '') return `<${name}>`;
    if (isAbsolute(local) || local === '..' || local.startsWith(`..${sep}`)) continue;
    const portable = local.split(sep).join('/');
    if (portable.length <= 980 && !/[\p{Cc}\\:<>]/u.test(portable)) return `<${name}>/${portable}`;
    return `<${name}>`;
  }
  return '<external>';
}

type SystemFailure = { errno: string; syscall: string | undefined; path: string | undefined };
const sqliteCodes: Partial<Record<number, string>> = {
  3: 'SQLITE_PERM',
  5: 'SQLITE_BUSY',
  6: 'SQLITE_LOCKED',
  8: 'SQLITE_READONLY',
  13: 'SQLITE_FULL',
};

function systemFailure(error: Error): SystemFailure | undefined {
  if (!('code' in error) || typeof error.code !== 'string') return;
  const sqlite =
    error.code === 'ERR_SQLITE_ERROR' && 'errcode' in error && typeof error.errcode === 'number'
      ? error.errcode
      : undefined;
  const errno = sqlite === undefined ? error.code : (sqliteCodes[sqlite & 255] ?? error.code);
  if (!/^[A-Z][A-Z0-9_]{0,63}$/u.test(errno)) return;
  const path =
    'dest' in error && typeof error.dest === 'string'
      ? error.dest
      : 'path' in error && typeof error.path === 'string'
        ? error.path
        : undefined;
  return {
    errno,
    syscall:
      sqlite !== undefined
        ? 'sqlite'
        : 'syscall' in error && typeof error.syscall === 'string'
          ? error.syscall
          : undefined,
    path,
  };
}

function causes(error: unknown): Error[] {
  const chain: Error[] = [];
  while (error instanceof Error && chain.length < 12 && !chain.includes(error)) {
    chain.push(error);
    error = error.cause;
  }
  return chain;
}

export function backupCauseStack(error: unknown): string {
  return causes(error)
    .map((cause) => cause.stack ?? cause.name)
    .join('\nCaused by: ')
    .slice(0, 32_768);
}

function classifySystemError(
  errno: string,
  target: FailureContext['target'],
  path?: string,
): { code: string; message: string } | undefined {
  if (errno === 'ENOSPC' || errno === 'EDQUOT' || errno === 'SQLITE_FULL')
    return { code: 'disk-space-insufficient', message: 'Not enough disk space for the backup.' };
  const overlongWindowsPath =
    process.platform === 'win32' &&
    errno === 'ENOENT' &&
    path !== undefined &&
    (path.length >= 32_767 || path.split(/[\\/]/u).some((part) => part.length > 255));
  if (errno === 'ENAMETOOLONG' || overlongWindowsPath)
    return { code: 'backup-path-too-long', message: 'A path used by the backup is too long.' };
  if (
    errno === 'EBUSY' ||
    errno === 'ETXTBSY' ||
    errno === 'SQLITE_BUSY' ||
    errno === 'SQLITE_LOCKED' ||
    (process.platform === 'win32' && target === 'source' && errno === 'EPERM')
  )
    return {
      code: 'backup-file-locked',
      message: 'A file needed for the backup is locked or busy.',
    };
  if (target === 'source' && (errno === 'EACCES' || errno === 'EPERM' || errno === 'SQLITE_PERM'))
    return {
      code: 'backup-source-not-readable',
      message: 'A source file could not be read. Check its permissions.',
    };
  if (target === 'source' && errno === 'ENOENT')
    return {
      code: 'backup-source-changed',
      message: 'A source file disappeared while preparing the backup.',
    };
  if (target === 'destination' && errno === 'EEXIST')
    return { code: 'destination-exists', message: 'Choose a new backup filename or directory.' };
  if (
    target === 'destination' &&
    ['EACCES', 'EPERM', 'EROFS', 'ENOENT', 'ENOTDIR', 'SQLITE_PERM', 'SQLITE_READONLY'].includes(
      errno,
    )
  )
    return {
      code: 'backup-destination-not-writable',
      message: 'The backup could not be written to this location.',
    };
}

export function classifyBackupFailure(error: unknown, context: FailureContext): BackupFailure {
  if (error instanceof BackupFailure) return error;
  const chain = causes(error);
  const system = chain.map(systemFailure).find((value) => value !== undefined);
  const known =
    chain.find(
      (cause): cause is ProfileBackupError =>
        cause instanceof ProfileBackupError && cause.code !== 'required-file-missing',
    ) ?? (error instanceof ProfileBackupError ? error : undefined);
  const sourceUnavailable =
    error instanceof OperationalDatabaseError &&
    ['closed', 'recovery-mode', 'read-failed'].includes(error.code)
      ? { code: 'source-unavailable', message: 'The Profile database is unavailable.' }
      : undefined;
  const systemDiagnosis =
    system === undefined
      ? undefined
      : classifySystemError(system.errno, context.target, system.path);
  const fileDiagnosis =
    systemDiagnosis?.code === 'backup-source-changed' && known?.code === 'required-file-missing'
      ? known
      : systemDiagnosis;
  const integrity =
    error instanceof OperationalDatabaseError && error.code === 'integrity-failed'
      ? error
      : undefined;
  const diagnosis =
    context.cancelled || (error instanceof Error && error.name === 'AbortError')
      ? { code: 'cancelled', message: 'Backup operation was cancelled.' }
      : (fileDiagnosis ??
        known ??
        sourceUnavailable ??
        integrity ?? {
          code: 'backup-io-failed',
          message: 'Could not read or save the backup. See diagnostic logs for details.',
        });
  const rawPath =
    system?.path ??
    known?.path ??
    context.path ??
    (system?.syscall === 'sqlite' ? context.databasePath : undefined);
  const details = backupFailureDetailsSchema.parse({
    step: context.step,
    errno: system?.errno,
    syscall: /^[a-zA-Z][a-zA-Z0-9_]{0,63}$/u.test(system?.syscall ?? '')
      ? system?.syscall
      : undefined,
    path: rawPath === undefined ? undefined : redactBackupPath(rawPath, context),
    version: /^[\w.+-]{1,80}$/u.test(context.version) ? context.version : 'unknown',
    os: process.platform,
  });
  return new BackupFailure(diagnosis.code, diagnosis.message, details, error);
}
