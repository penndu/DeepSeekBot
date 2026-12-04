import {
  linkSync,
  lstatSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { z } from 'zod';
import type { BackupStep } from '@botharness/host-protocol/profile-backup-error';
import type { BotCreateCliIo } from './bot-create-cli.js';
import { CliLiveError } from './cli-live-error.js';
import type { connectLiveHost } from './cli-live.js';
import { inspectProfileBackup, PROFILE_BACKUP_LIMITS } from '../portability/package.js';
import { restoreProfileBackup } from '../features/profile-storage/backup.js';
import { digest, ProfileBackupError } from '../portability/files.js';
import { classifyBackupFailure } from '../portability/failure.js';
import { readReleaseIdentity } from '../release/identity.js';

const PATH = '/api/botharness/profile-backup';
export const PROFILE_BACKUP_COMMANDS = [
  {
    command: 'profile-backup-preview',
    description:
      'preview a complete environment backup on the Host; --out <new private file> saves its export confirmation',
  },
  {
    command: 'profile-backup-export',
    description:
      'download the reviewed preview with --confirmation-file <file> (or --confirmation-stdin) --out <new file>',
  },
  { command: 'profile-backup-inspect', description: 'inspect --file <backup> through the Host' },
  {
    command: 'profile-backup-restore',
    description: 'restore --file <backup> locally into --new-home <new directory> --confirm',
  },
  {
    command: 'profile-backup-recovery',
    description: 'read the restored Profile readiness on the Host',
  },
  {
    command: 'profile-backup-authorize',
    description: 'authorize the restored Bot model: <bot> --confirm',
  },
  {
    command: 'profile-backup-activate',
    description: 'activate a restored Bot: <bot> --confirm --acknowledge-risk',
  },
] as const;
type Command = (typeof PROFILE_BACKUP_COMMANDS)[number]['command'];
export function isProfileBackupCommand(command: string): command is Command {
  return PROFILE_BACKUP_COMMANDS.some((entry) => entry.command === command);
}
type Values = {
  file?: string;
  out?: string;
  'new-home'?: string;
  'confirmation-stdin'?: boolean;
  'confirmation-file'?: string;
  confirm?: boolean;
  'acknowledge-risk'?: boolean;
  host?: string;
  'token-file'?: string;
};
function usage(message: string): never {
  throw new CliLiveError('usage', message);
}
function cliBackupError(failure: ReturnType<typeof classifyBackupFailure>): CliLiveError {
  const error = new CliLiveError(failure.code, failure.message);
  error.details = failure.details;
  return error;
}
function cliVersion(): string {
  const identity = readReleaseIdentity(import.meta.url);
  return identity.kind === 'release' ? identity.version : identity.kind;
}
async function readConfirmation(values: Values, io: BotCreateCliIo): Promise<string> {
  const file = values['confirmation-file'];
  if ((file === undefined) === (values['confirmation-stdin'] !== true))
    usage('Pass the saved preview with --confirmation-file <file> or --confirmation-stdin.');
  const text =
    file === undefined
      ? ((await io.readStdin?.()) ?? 'null')
      : statSync(file).size > 64 * 1024
        ? usage('The confirmation file is not a saved preview.')
        : readFileSync(file, 'utf8');
  const parsed = z.object({ token: z.string().min(1).max(512) }).safeParse(JSON.parse(text));
  if (!parsed.success)
    usage(
      'Save the preview with profile-backup-preview --out <new private file> and pass that file.',
    );
  return parsed.data.token;
}
async function preview(
  values: Values,
  io: BotCreateCliIo,
  connect: () => ReturnType<typeof connectLiveHost>,
): Promise<unknown> {
  const destination = values.out === undefined ? undefined : resolve(values.out);
  if (destination && lstatSync(destination, { throwIfNoEntry: false }))
    throw new CliLiveError('destination-exists', 'Choose a new confirmation filename.');
  let host = await connect();
  let token: string | undefined;
  let saved = false;
  try {
    let lastProgress = '';
    for (;;) {
      const response =
        token === undefined
          ? await host.http(PATH)
          : await host
              .stream(PATH, { headers: { 'x-backup-prepare': token } })
              .then(async (response) => ({
                response,
                bytes: new Uint8Array(await response.arrayBuffer()),
              }));
      const value = JSON.parse(Buffer.from(response.bytes).toString('utf8')) as Record<
        string,
        unknown
      >;
      const { token: received, ...review } = value;
      if (
        typeof received !== 'string' ||
        received === '' ||
        received.length > 512 ||
        (token !== undefined && token !== received)
      )
        throw new CliLiveError(
          'host-protocol-error',
          'The Host returned a preview without an export confirmation; update the Host.',
        );
      token = received;
      if (response.response.status === 202) {
        const progress = z
          .object({ done: z.number().int().nonnegative(), total: z.number().int().positive() })
          .safeParse(review.startupChecks);
        if (!progress.success)
          throw new CliLiveError(
            'host-protocol-error',
            'The Host returned invalid startup check progress.',
          );
        const message = `Preparing backup (startup checks ${progress.data.done}/${progress.data.total})`;
        if (message !== lastProgress) io.stderr(message);
        lastProgress = message;
        await delay(500);
        host = await connect();
        continue;
      }
      if (!destination) return { ...review, confirmation: null };
      try {
        writeFileSync(destination, JSON.stringify({ ...review, token }) + '\n', {
          flag: 'wx',
          mode: 0o600,
        });
      } catch (error) {
        throw cliBackupError(
          classifyBackupFailure(error, {
            step: 'write',
            target: 'destination',
            destination: dirname(destination),
            version: cliVersion(),
          }),
        );
      }
      saved = true;
      return { ...review, confirmation: { path: destination } };
    }
  } finally {
    if (token && !saved) await host.http(PATH, { token, cancel: true }).catch(() => undefined);
  }
}
function readArchive(file: string | undefined): Buffer {
  if (!file) usage('Pass --file <backup>.');
  if (statSync(file).size > PROFILE_BACKUP_LIMITS.maxTotalBytes)
    throw new CliLiveError('too-large', 'Backup exceeds the supported size.');
  return readFileSync(file);
}

export async function runProfileBackupCommand(
  command: Command,
  rest: string[],
  values: Values,
  io: BotCreateCliIo,
  connect: () => ReturnType<typeof connectLiveHost>,
): Promise<unknown> {
  const activation =
    command === 'profile-backup-authorize' || command === 'profile-backup-activate';
  if (rest.length !== (activation ? 1 : 0))
    usage(activation ? 'Pass exactly one Bot id.' : 'This command takes no positional arguments.');
  if ((activation || command === 'profile-backup-restore') && values.confirm !== true)
    usage('Review this operation and pass --confirm.');
  if (command === 'profile-backup-activate' && values['acknowledge-risk'] !== true)
    usage(
      'Resolve possible duplicate execution on the source Profile and pass --acknowledge-risk.',
    );
  let step: BackupStep = 'collect';
  let failureTarget: 'destination' | 'archive' = 'archive';
  let path: string | undefined;
  let destinationDirectory: string | undefined;
  try {
    if (command === 'profile-backup-restore') {
      if (!values['new-home']) usage('Pass --new-home <new stopped Profile directory>.');
      if (values.host || values['token-file'])
        usage('Restore is local and offline; omit --host and --token-file.');
      const controller = new AbortController();
      const cancel = () => controller.abort();
      process.once('SIGINT', cancel);
      try {
        const archive = readArchive(values.file);
        path = resolve(values['new-home']);
        destinationDirectory = dirname(path);
        step = 'write';
        failureTarget = 'destination';
        const receipt = await restoreProfileBackup(archive, path, { signal: controller.signal });
        return {
          id: receipt.id,
          home: receipt.destinationHome,
          state: 'stopped',
          mode: receipt.mode,
          next: 'Launch the restored Profile with a compatible trusted Tobs installation, review readiness and explicitly activate each Bot.',
        };
      } finally {
        process.removeListener('SIGINT', cancel);
      }
    }
    if (command === 'profile-backup-export') {
      if (!values.out) usage('Pass --out <new file>.');
      const token = await readConfirmation(values, io);
      const destination = resolve(values.out);
      step = 'write';
      failureTarget = 'destination';
      path = destination;
      destinationDirectory = dirname(destination);
      if (lstatSync(destination, { throwIfNoEntry: false }))
        throw new ProfileBackupError('destination-exists', 'Choose a new backup filename.');
      const stage = mkdtempSync(join(destinationDirectory, '.backup-download-'));
      try {
        const host = await connect();
        const { bytes, response } = await host.http(PATH, { token });
        step = 'verify';
        failureTarget = 'archive';
        const archive = Buffer.from(bytes);
        const { manifest } = inspectProfileBackup(archive);
        const sha256 = digest(archive);
        if (sha256 !== response.headers.get('x-backup-sha256'))
          throw new ProfileBackupError(
            'package-invalid',
            'Downloaded backup did not match the Host checksum.',
          );
        const file = join(stage, 'verified.botharness-backup');
        step = 'write';
        failureTarget = 'destination';
        writeFileSync(file, archive, { flag: 'wx', mode: 0o600 });
        linkSync(file, destination);
        return {
          id: manifest.id,
          file: destination,
          bytes: bytes.length,
          counts: manifest.counts,
          sha256,
          producer: manifest.producer,
        };
      } finally {
        try {
          rmSync(stage, { recursive: true, force: true });
        } catch {
          io.stderr('tobs: Could not remove the temporary backup files.');
        }
      }
    }
    if (command === 'profile-backup-inspect') {
      const archive = readArchive(values.file);
      const host = await connect();
      const response = await host.stream(PATH + '/inspect', {
        method: 'POST',
        headers: { 'content-type': 'application/octet-stream' },
        body: new Uint8Array(archive),
      });
      return await response.json();
    }
    if (command === 'profile-backup-preview') return await preview(values, io, connect);
    const host = await connect();
    if (activation) {
      const action = command === 'profile-backup-authorize' ? '/authorize' : '/activate';
      const { bytes } = await host.http(PATH + action, {
        slug: rest[0],
        ...(action === '/activate' ? { acknowledgeSplitBrain: true } : {}),
      });
      return JSON.parse(Buffer.from(bytes).toString('utf8'));
    }
    const { bytes } = await host.http(PATH + '/recovery');
    return JSON.parse(Buffer.from(bytes).toString('utf8'));
  } catch (error) {
    const failure =
      error instanceof CliLiveError
        ? error
        : error instanceof SyntaxError
          ? new CliLiveError('usage', 'Expected valid JSON.')
          : cliBackupError(
              classifyBackupFailure(error, {
                step,
                target: failureTarget,
                destination: destinationDirectory,
                path,
                version: cliVersion(),
              }),
            );
    failure.operation = command.slice('profile-backup-'.length);
    throw failure;
  }
}
