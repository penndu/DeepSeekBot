import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { ModelCatalog } from '../models/catalog.js';
import type { BackupStep } from '@botharness/host-protocol/profile-backup-error';
import { validateOperationalSnapshot } from '../database/owner.js';
import { digest, ProfileBackupError } from './files.js';
import { backupCauseStack, classifyBackupFailure } from './failure.js';
import {
  type exportProfileBackup,
  type BackupCollectProgress,
  inspectProfileBackup,
  profileBackupPreview,
  PROFILE_BACKUP_LIMITS,
  type ProfileBackupSource,
} from './package.js';
import type { ProfileRecovery } from './recovery.js';

export const PROFILE_BACKUP_PATH = '/api/botharness/profile-backup';
const headers = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
type ActiveExport = { token: string; progress: BackupCollectProgress | null };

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
    },
  ) => ReturnType<typeof exportProfileBackup>,
  source: ProfileBackupSource,
  stagingRoot: string,
  recovery: ProfileRecovery,
  catalog: ModelCatalog,
  settleStartupMemoryScans?: () => Promise<void> | undefined,
) {
  let exporting: ActiveExport | undefined;
  const plans = new Map<string, { signature: string; expires: number }>();
  const preview = () => profileBackupPreview(source);
  return async (request: Request): Promise<Response> => {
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
        await settleStartupMemoryScans?.();
        request.signal.throwIfAborted();
        const value = preview();
        const token = randomUUID();
        for (const [id, plan] of plans) if (plan.expires < Date.now()) plans.delete(id);
        if (plans.size >= 32) plans.delete(plans.keys().next().value!);
        plans.set(token, { signature: JSON.stringify(value), expires: Date.now() + 5 * 60_000 });
        return Response.json({ ...value, token, collectProgress: true }, { headers });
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
      const plan = plans.get(token);
      if (!plan || plan.expires < Date.now() || plan.signature !== JSON.stringify(preview()))
        throw new ProfileBackupError(
          'preview-stale',
          'Environment changed; review a fresh preview',
        );
      if (exporting)
        throw new ProfileBackupError('operation-busy', 'A Profile export is already running');
      plans.delete(token);
      const operation: ActiveExport = { token, progress: null };
      exporting = operation;
      try {
        const destination = join(makeStage(), 'environment.botharness-backup');
        const result = await exportBackup(source, destination, {
          signal: request.signal,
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
}
