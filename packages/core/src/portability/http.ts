import { randomUUID } from 'node:crypto';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { ModelCatalog } from '../models/catalog.js';
import type { BackupStep } from '@botharness/host-protocol/profile-backup-error';
import { validateOperationalSnapshot } from '../database/owner.js';
import { digest, ProfileBackupError } from './files.js';
import { backupCauseStack, classifyBackupFailure } from './failure.js';
import {
  type exportProfileBackup,
  type BackupCollectProgress,
  inspectProfileBackup,
  profileBackupReview,
  PROFILE_BACKUP_LIMITS,
  type ProfileBackupSource,
} from './package.js';
import type { ProfileRecovery } from './recovery.js';

export const PROFILE_BACKUP_PATH = '/api/botharness/profile-backup';
const headers = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
type ActiveExport = { token: string; progress: BackupCollectProgress | null };
type StartupPause = { remaining(): number; drained(): Promise<void>; release(): void };
type Reviewed = ReturnType<typeof profileBackupReview> & { unchanged(): boolean; close(): void };
type Plan = {
  pause: StartupPause | undefined;
  starting: number;
  expired: NodeJS.Timeout;
  review?: Reviewed;
};

function watchBackupDatabase(path: string) {
  const database = new DatabaseSync(path, { readOnly: true });
  try {
    const version = database.prepare('PRAGMA data_version');
    const initial = version.get()?.data_version;
    const identity = lstatSync(path);
    return {
      unchanged: () => {
        const current = lstatSync(path, { throwIfNoEntry: false });
        return (
          current?.ino === identity.ino &&
          current.dev === identity.dev &&
          version.get()?.data_version === initial
        );
      },
      close: () => database.close(),
    };
  } catch (error) {
    database.close();
    throw error;
  }
}

async function body(request: Request, limit: number): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (!request.body) return Buffer.alloc(0);
  const reader = request.body.getReader();
  try {
    while (true) {
      request.signal.throwIfAborted();
      const next = await reader.read();
      if (next.done) break;
      size += next.value.byteLength;
      if (size > limit)
        throw new ProfileBackupError('too-large', 'Request exceeds documented resource bound');
      chunks.push(next.value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  return Buffer.concat(chunks);
}

async function jsonBody(request: Request): Promise<Record<string, unknown>> {
  const input = (await body(request, 4096)).toString('utf8');
  try {
    const value = JSON.parse(input);
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
  }
  throw new ProfileBackupError('invalid-input', 'Expected a JSON request object');
}
export function createProfileBackupHttp(
  exportBackup: (
    source: ProfileBackupSource,
    destination: string,
    options: {
      signal: AbortSignal;
      onProgress: (progress: BackupCollectProgress | null) => void;
      review: Reviewed;
    },
  ) => ReturnType<typeof exportProfileBackup>,
  source: ProfileBackupSource,
  stagingRoot: string,
  recovery: ProfileRecovery,
  catalog: ModelCatalog,
  pauseStartupMemoryScans?: () => StartupPause | undefined,
) {
  let exporting: ActiveExport | undefined;
  const plans = new Map<string, Plan>();
  const release = (token: string) => {
    const plan = plans.get(token);
    if (!plan) return;
    plans.delete(token);
    clearTimeout(plan.expired);
    plan.pause?.release();
    plan.review?.close();
  };
  const stale = () =>
    new ProfileBackupError('preview-stale', 'Environment changed; review a fresh preview');
  const fetch = async (request: Request): Promise<Response> => {
    let stage: string | undefined;
    const action = new URL(request.url).pathname.slice(PROFILE_BACKUP_PATH.length);
    const operation =
      action === ''
        ? request.method === 'GET'
          ? 'preview'
          : 'export'
        : ['/inspect', '/recovery', '/authorize', '/activate'].includes(action)
          ? action.slice(1)
          : 'request';
    let step: BackupStep = operation === 'inspect' ? 'verify' : 'collect';
    let target: 'source' | 'destination' | 'archive' =
      operation === 'inspect' ? 'archive' : 'source';
    const makeStage = () => {
      step = 'write';
      target = 'destination';
      mkdirSync(stagingRoot, { recursive: true });
      stage = mkdtempSync(join(stagingRoot, 'operation-'));
      return stage;
    };
    try {
      if (request.method === 'GET' && action === '/recovery')
        return Response.json(await recovery.status(catalog), { headers });
      if (request.method === 'GET' && action === '') {
        const progressToken = request.headers.get('x-backup-progress');
        if (progressToken !== null)
          return Response.json(exporting?.token === progressToken ? exporting.progress : null, {
            headers,
          });
        request.signal.throwIfAborted();
        const prepare = request.headers.get('x-backup-prepare');
        const continuation = prepare === 'start' ? null : prepare;
        const token = continuation ?? randomUUID();
        let plan = plans.get(token);
        if (continuation !== null && !plan) throw stale();
        if (!plan) {
          if (plans.size >= 32)
            throw new ProfileBackupError('operation-busy', 'Too many Profile export previews');
          const pause = pauseStartupMemoryScans?.();
          plan = {
            pause,
            starting: pause?.remaining() ?? 0,
            expired: setTimeout(() => release(token), 30_000).unref(),
          };
          plans.set(token, plan);
        }
        try {
          if (prepare === null && plan.starting > 0) {
            await plan.pause?.drained();
            request.signal.throwIfAborted();
            if (!plans.has(token)) throw stale();
          }
          if (plan.review)
            return Response.json(
              { ...plan.review.preview, token, collectProgress: true, cancelPreview: true },
              { headers },
            );
          const remaining = plan.pause?.remaining() ?? 0;
          if (remaining > 0) {
            plan.expired.refresh();
            return Response.json(
              { token, startupChecks: { done: plan.starting - remaining, total: plan.starting } },
              { status: 202, headers },
            );
          }
          const review = profileBackupReview(source);
          plan.review = { ...review, ...watchBackupDatabase(source.database.databasePath) };
          clearTimeout(plan.expired);
          plan.expired = setTimeout(() => release(token), 5 * 60_000).unref();
          return Response.json(
            { ...review.preview, token, collectProgress: true, cancelPreview: true },
            { headers },
          );
        } catch (error) {
          release(token);
          throw error;
        }
      }
      if (request.method !== 'POST') return new Response(null, { status: 405, headers });
      if (action === '/authorize' || action === '/activate') {
        const value = await jsonBody(request);
        if (typeof value.slug !== 'string')
          throw new ProfileBackupError('invalid-input', 'Bot identity is required');
        if (action === '/authorize') await recovery.authorizeModel(value.slug, catalog);
        else {
          const bot = source.registry.get(value.slug);
          if (!bot?.modelPlan)
            throw new ProfileBackupError('model-plan-required', 'Select an explicit Model Plan');
          await catalog.validate(bot.modelPlan.orchestrator);
          recovery.activate(value.slug, value.acknowledgeSplitBrain === true);
        }
        return Response.json(await recovery.status(catalog), { headers });
      }
      if (action === '/inspect') {
        const archive = await body(request, PROFILE_BACKUP_LIMITS.maxTotalBytes);
        const { manifest, entries } = inspectProfileBackup(archive);
        const database = join(makeStage(), 'inspection.sqlite');
        writeFileSync(database, entries.find((entry) => entry.path === 'database.sqlite')!.data, {
          flag: 'wx',
          mode: 0o600,
        });
        step = 'verify';
        target = 'archive';
        if (validateOperationalSnapshot(database) !== manifest.schemaGeneration)
          throw new ProfileBackupError(
            'package-invalid',
            'Database schema does not match manifest',
          );
        return Response.json(
          {
            manifest,
            bytes: archive.length,
            sha256: digest(archive),
            restore: 'trusted-local-stopped-profile-only',
          },
          { headers },
        );
      }
      if (action !== '') return new Response(null, { status: 404, headers });
      const value = await jsonBody(request);
      const token = typeof value.token === 'string' ? value.token : '';
      if (value.cancel === true) {
        release(token);
        return new Response(null, { status: 204, headers });
      }
      const plan = plans.get(token);
      const review = plan?.review;
      if (!plan || !review) throw stale();
      if (exporting)
        throw new ProfileBackupError('operation-busy', 'A Profile export is already running');
      plans.delete(token);
      clearTimeout(plan.expired);
      const operation: ActiveExport = { token, progress: null };
      exporting = operation;
      try {
        const destination = join(makeStage(), 'environment.botharness-backup');
        const result = await exportBackup(source, destination, {
          signal: request.signal,
          review,
          onProgress: (progress) => {
            operation.progress = progress;
          },
        });
        step = 'verify';
        target = 'archive';
        return new Response(new Uint8Array(readFileSync(destination)), {
          headers: {
            ...headers,
            'content-type': 'application/octet-stream',
            'content-length': String(result.bytes),
            'content-disposition': `attachment; filename="environment-${result.id}.botharness-backup"`,
            'x-backup-sha256': result.sha256,
          },
        });
      } finally {
        exporting = undefined;
        plan.pause?.release();
        review.close();
      }
    } catch (error) {
      const failure = classifyBackupFailure(error, {
        step,
        target,
        version: source.version,
        profile: dirname(dirname(source.database.databasePath)),
        databasePath: source.database.databasePath,
        destination: stagingRoot,
        cancelled: request.signal.aborted,
      });
      source.log?.(
        `profile-backup initiator=human operation=${operation} phase=refused reason=${failure.code} step=${failure.details.step} cause=${JSON.stringify(backupCauseStack(error))}`,
      );
      return Response.json(
        {
          error: {
            code: failure.code,
            operation,
            message:
              failure.code === 'integrity-failed'
                ? 'The backup database failed its integrity check.'
                : failure.message,
            details: failure.details,
          },
        },
        { status: 400, headers },
      );
    } finally {
      if (stage && existsSync(stage)) {
        try {
          rmSync(stage, { recursive: true, force: true });
        } catch (error) {
          source.log?.(
            `profile-backup operation=${operation} phase=cleanup-failed cause=${JSON.stringify(backupCauseStack(error))}`,
          );
        }
      }
    }
  };
  return Object.assign(fetch, {
    dispose() {
      for (const token of plans.keys()) release(token);
    },
  });
}
