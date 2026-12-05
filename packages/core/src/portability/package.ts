import { randomUUID } from 'node:crypto';
import {
  closeSync,
  existsSync,
  fsyncSync,
  linkSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  statfsSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { setImmediate } from 'node:timers/promises';
import { z } from 'zod';
import { readZip, writeZip, type ZipEntry } from '../bots/zip-archive.js';
import {
  mountOperationalDatabase,
  validateOperationalSnapshot,
  withOperationalSnapshot,
  type OperationalDatabaseOwner,
} from '../database/owner.js';
import { BOT_HARNESS_SCHEMA_PLAN } from '../database/schema-plan.js';
import type { PersonaBotRegistry } from '../bots/registry.js';
import { openPersonaBotRegistry } from '../bots/registry.js';
import type { PersonaBotDeletions } from '../bots/deletion.js';
import { restoreProfileRegistry } from '../bots/profile-restore.js';
import { createAttachmentStore, type AttachmentStore } from '../attachments/store.js';
import { profileAttachmentFiles } from './attachment-files.js';
import { profileMemoryFiles } from './memory-files.js';
import { backupCauseStack, classifyBackupFailure } from './failure.js';
import type { BackupStep } from '@botharness/host-protocol/profile-backup-error';
import { purgeCheckpointSchema, type ContentPurge } from '../purge/contracts.js';
import { mountContentPurge } from '../purge/owner.js';
import { createSessionOwnership } from '../sessions/ownership.js';
import { attachOperationalModule } from '../database/owner.js';
import {
  suspendRestoredMessaging,
  profileMessagingDependencies,
} from '../messaging/profile-restore.js';
import { createProfileRecovery } from './recovery.js';
import {
  digest,
  collectManagedFile,
  fixedFile,
  physicalDirectory,
  portablePath,
  ProfileBackupError,
  sameManagedFile,
  treeFiles,
} from './files.js';
export const PROFILE_BACKUP_LIMITS = { maxEntries: 60_000, maxTotalBytes: 512 * 1024 * 1024 };
const hash = z.string().regex(/^[0-9a-f]{64}$/u);
const manifestContents = z
  .object({
    format: z.literal('botharness-backup'),
    id: z.uuid(),
    createdAt: z.iso.datetime(),
    schemaGeneration: z.number().int().min(70),
    sessions: z
      .object({
        status: z.literal('unsupported'),
        count: z.number().int().min(0),
        reason: z.literal('No portable Session Persistence adapter'),
      })
      .strict(),
    memories: z
      .array(
        z
          .object({
            slug: z
              .string()
              .regex(/^[a-z0-9][a-z0-9-]*$/u)
              .max(64),
            repository: z.string().regex(/^(memory\/[0-9]+)?$/u),
            disposition: z.enum(['retained', 'erased']),
          })
          .strict(),
      )
      .max(10_000),
    dependencies: z
      .array(
        z
          .object({
            kind: z.string().min(1).max(100),
            scope: z.string().max(200),
            reference: z.string().max(2000),
            required: z.boolean(),
            contract: z.string().max(100),
          })
          .strict(),
      )
      .max(50_000),
    purge: purgeCheckpointSchema,
    files: z
      .array(
        z
          .object({ path: z.string().max(1000), bytes: z.number().int().min(0), sha256: hash })
          .strict(),
      )
      .max(PROFILE_BACKUP_LIMITS.maxEntries),
    counts: z
      .object({
        bots: z.number().int().min(0),
        files: z.number().int().min(0),
        bytes: z.number().int().min(0),
      })
      .strict(),
  })
  .strict();
const versionEvidence = z.string().trim().min(1).max(100);
const manifestSchema = z.discriminatedUnion('version', [
  manifestContents.extend({
    version: z.literal(1),
    producer: z.object({ botharness: versionEvidence, dsh: versionEvidence }).strict(),
  }),
  manifestContents.extend({
    version: z.literal(2),
    producer: z
      .object({
        botharness: versionEvidence,
        dsh: versionEvidence.nullable(),
        dshTools: versionEvidence.nullable(),
      })
      .strict(),
  }),
]);
export type ProfileBackupManifest = z.infer<typeof manifestSchema>;

function validateDependencyContracts(manifest: ProfileBackupManifest): void {
  const contracts = {
    runtime: 'botharness-core/1',
    model: 'model-route/1',
    provider: 'messaging-binding/1',
    workspace: 'workspace-grant/1',
  };
  const core = manifest.dependencies.filter(
    (item) => item.kind === 'runtime' && item.scope === 'core',
  );
  if (core.length !== 1 || core[0]?.required !== true)
    throw new ProfileBackupError(
      'core-contract-invalid',
      'Backup must retain the required core data contract',
    );
  for (const dependency of manifest.dependencies) {
    if (!dependency.required) continue;
    const referenceSupported =
      dependency.kind !== 'runtime' ||
      (manifest.version === 1
        ? /^dsh@\S+$/u.test(dependency.reference)
        : dependency.reference === 'botharness-core');
    if (
      !Object.hasOwn(contracts, dependency.kind) ||
      dependency.contract !== contracts[dependency.kind as keyof typeof contracts] ||
      !referenceSupported
    )
      throw new ProfileBackupError(
        'dependency-incompatible',
        'Upgrade Tobs to read the required backup data contract',
      );
  }
}

export interface ProfileBackupSource {
  database: OperationalDatabaseOwner;
  registry: PersonaBotRegistry;
  deletions: PersonaBotDeletions;
  attachments: AttachmentStore;
  purge: ContentPurge;
  version: string;
  runtimeVersions(): Promise<{ host: string | null; tools: string | null }>;
  sessionCount(): number;
  log?(message: string): void;
}

export function inspectProfileBackup(archive: Buffer): {
  manifest: ProfileBackupManifest;
  entries: ZipEntry[];
} {
  try {
    if (archive.length > PROFILE_BACKUP_LIMITS.maxTotalBytes)
      throw new Error('Package resource bound exceeded');
    const entries = readZip(archive, PROFILE_BACKUP_LIMITS);
    const byPath = new Map(entries.map((entry) => [entry.path, entry]));
    const metadata = entries.find((entry) => entry.path === 'manifest.json');
    if (!metadata || metadata.data.length > 8 * 1024 * 1024)
      throw new Error('Manifest missing or too large');
    const input: unknown = JSON.parse(metadata.data.toString('utf8'));
    const envelope = z
      .object({
        format: z.literal('botharness-backup'),
        version: z.number().int().positive(),
      })
      .parse(input);
    if (envelope.version > 2)
      throw new ProfileBackupError(
        'format-upgrade-required',
        'Upgrade Tobs to read this backup format',
      );
    const manifest = manifestSchema.parse(input);
    if (manifest.schemaGeneration > BOT_HARNESS_SCHEMA_PLAN.targetGeneration)
      throw new ProfileBackupError('upgrade-required', 'Backup requires a newer BotHarness schema');
    validateDependencyContracts(manifest);
    const names = new Set<string>();
    let bytes = 0;
    for (const file of manifest.files) {
      portablePath(file.path);
      if (
        file.path !== 'database.sqlite' &&
        !/^memory\/[0-9]+\//u.test(file.path) &&
        !/^attachments\/(files|objects)\//u.test(file.path) &&
        !/^recovery-git\//u.test(file.path)
      )
        throw new Error('Unknown required file');
      const key = file.path.toLowerCase();
      if (names.has(key)) throw new Error('Duplicate package file');
      names.add(key);
      const entry = byPath.get(file.path);
      if (!entry || entry.data.length !== file.bytes || digest(entry.data) !== file.sha256)
        throw new Error('Missing or damaged package file');
      if (
        /^attachments\/objects\//u.test(file.path) &&
        digest(entry.data) !== file.path.split('/').at(-1)
      )
        throw new Error('Legacy CAS content does not match identity');
      bytes += file.bytes;
    }
    if (
      !names.has('database.sqlite') ||
      entries.length !== manifest.files.length + 1 ||
      manifest.counts.files !== manifest.files.length ||
      manifest.counts.bytes !== bytes ||
      manifest.counts.bots !== manifest.memories.length
    )
      throw new Error('Incomplete package closure');
    for (const item of manifest.memories) {
      if (
        item.disposition === 'retained' &&
        (!item.repository || !byPath.has(item.repository + '/.git/HEAD'))
      )
        throw new Error('Required Memory is missing');
      if (item.disposition === 'erased' && item.repository)
        throw new Error('Erased Memory has files');
    }
    const repositories = new Set(
      manifest.memories
        .filter((item) => item.disposition === 'retained')
        .map((item) => item.repository),
    );
    for (const file of manifest.files)
      if (file.path.startsWith('memory/')) {
        if (!repositories.has(file.path.split('/').slice(0, 2).join('/')))
          throw new Error('Unowned Memory repository');
        if (/\/\.git\/(?:commondir|objects\/info\/alternates)$/u.test(file.path))
          throw new Error('External Git object store');
      }
    return { manifest, entries };
  } catch (error) {
    if (error instanceof ProfileBackupError) throw error;
    throw new ProfileBackupError(
      'package-invalid',
      'Backup manifest, file paths or integrity are invalid',
    );
  }
}

function profileBackupPlan(source: ProfileBackupSource) {
  if (source.database.mode !== 'ready')
    throw new ProfileBackupError(
      'source-unavailable',
      'The Profile database is unavailable; resolve its recovery state before exporting',
    );
  const memories = profileMemoryFiles(source.registry, source.deletions);
  const memoryFiles = memories.flatMap((repo) => repo.files);
  const memoryBytes = memoryFiles.reduce((sum, file) => sum + statSync(file.path).size, 0);
  if (
    memoryFiles.length >= PROFILE_BACKUP_LIMITS.maxEntries ||
    memoryBytes > PROFILE_BACKUP_LIMITS.maxTotalBytes
  )
    throw new ProfileBackupError('too-large', 'Profile exceeds package resource bound');
  const legacy = new Set<string>();
  for (const file of memoryFiles)
    if (/\.(md|json|txt)$/iu.test(file.local)) {
      const fixed = fixedFile(file.path);
      for (const match of fixed.data.toString('utf8').matchAll(/sha256:[0-9a-f]{64}/gu))
        legacy.add(match[0]);
      fixed.verify();
    }
  const attachments = profileAttachmentFiles(source.database, source.attachments, [...legacy]);
  const quarantine = join(dirname(source.registry.rootDir), 'recovery-git');
  const recoveryFiles = () =>
    lstatSync(quarantine, { throwIfNoEntry: false }) ? treeFiles(quarantine) : [];
  const recovery = recoveryFiles();
  const candidates = [
    ...memories.flatMap((memory) =>
      memory.files.map((file) => ({
        path: file.path,
        local: memory.repository + '/' + file.local,
      })),
    ),
    ...attachments,
    ...recovery.map((file) => ({ path: file.path, local: 'recovery-git/' + file.local })),
  ];
  const uniqueFiles = new Map<string, (typeof candidates)[number]>();
  for (const file of candidates)
    if (!uniqueFiles.has(file.local)) uniqueFiles.set(file.local, file);
  const files = [...uniqueFiles.values()].map((file) => ({
    ...file,
    stats: lstatSync(file.path),
  }));
  const diagnostics = source.database.diagnostics();
  const estimatedBytes =
    diagnostics.databaseBytes +
    diagnostics.walBytes +
    files.reduce((sum, file) => sum + file.stats.size, 0);
  if (
    files.length >= PROFILE_BACKUP_LIMITS.maxEntries - 1 ||
    estimatedBytes > PROFILE_BACKUP_LIMITS.maxTotalBytes
  )
    throw new ProfileBackupError('too-large', 'Profile exceeds package resource bound');
  const preview = {
    bots: memories.length,
    files: files.length + 1,
    estimatedBytes,
    revision: diagnostics.metrics.transactionsCommitted,
    sessions: { status: 'unsupported', count: source.sessionCount() },
    limits: PROFILE_BACKUP_LIMITS,
  };
  const unchanged = () =>
    JSON.stringify(attachments) ===
      JSON.stringify(profileAttachmentFiles(source.database, source.attachments, [...legacy])) &&
    JSON.stringify(memories) ===
      JSON.stringify(profileMemoryFiles(source.registry, source.deletions)) &&
    JSON.stringify(recovery) === JSON.stringify(recoveryFiles());
  return { preview, memories, files, unchanged };
}

export function profileBackupPreview(source: ProfileBackupSource) {
  return profileBackupPlan(source).preview;
}

export function profileBackupReview(source: ProfileBackupSource) {
  const plan = profileBackupPlan(source);
  return { preview: plan.preview, signature: backupInventorySignature(plan) };
}

function backupInventorySignature({
  preview,
  memories,
  files,
}: ReturnType<typeof profileBackupPlan>) {
  return digest(
    Buffer.from(
      JSON.stringify([
        preview.sessions,
        memories.map(({ slug, disposition }) => [slug, disposition]),
        files.map(({ path, local, stats }) => [
          path,
          local,
          stats.dev,
          stats.ino,
          stats.size,
          stats.mtimeMs,
          stats.ctimeMs,
        ]),
      ]),
    ),
  );
}

function space(path: string, required: number, available?: (path: string) => number): void {
  const fs = statfsSync(path);
  const free = available?.(path) ?? fs.bavail * fs.bsize;
  if (free < required + 1024 * 1024)
    throw new ProfileBackupError(
      'disk-space-insufficient',
      'Not enough space for verified staging',
    );
}
function durableFile(path: string, data: Uint8Array): void {
  const fd = openSync(path, 'wx', 0o600);
  try {
    writeFileSync(fd, data);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}
function removeStage(path: string, parent: string): void {
  if (dirname(resolve(path)) !== resolve(parent)) throw new Error('Invalid staging cleanup scope');
  rmSync(path, { force: true, recursive: true });
}

export type BackupCollectProgress = { filesDone: number; filesTotal: number; bytes: number };

export async function exportProfileBackup(
  profileWorkspaceDependencies: (
    database: OperationalDatabaseOwner,
  ) => ProfileBackupManifest['dependencies'],
  source: ProfileBackupSource,
  destination: string,
  options: {
    signal?: AbortSignal;
    availableBytes?: (path: string) => number;
    onProgress?: (progress: BackupCollectProgress | null) => void;
    captured?: () => void;
    review?: { signature: string; unchanged(): boolean };
  } = {},
) {
  const destinationDirectory = dirname(resolve(destination));
  let parent = destinationDirectory;
  let stage: string | undefined;
  let step: BackupStep = 'collect';
  let target: 'source' | 'destination' | 'archive' = 'source';
  let path: string | undefined;
  const started = performance.now();
  const id = randomUUID();
  const log = (phase: string, reason?: string) =>
    source.log?.(
      `profile-backup initiator=human operation=${id} phase=${phase} durationMs=${Math.round(performance.now() - started)}${reason ? ' reason=' + reason : ''}`,
    );
  try {
    options.signal?.throwIfAborted();
    const runtime = await source.runtimeVersions();
    const plan = profileBackupPlan(source);
    if (options.review) {
      const sourceChanged = !options.review.unchanged()
        ? 'database'
        : options.review.signature !== backupInventorySignature(plan)
          ? 'inventory'
          : undefined;
      if (sourceChanged !== undefined) {
        log('review-changed', sourceChanged);
        throw new ProfileBackupError(
          'preview-stale',
          'Environment changed; review a fresh preview',
        );
      }
    }
    const { preview, memories, files, unchanged } = plan;
    step = 'write';
    target = 'destination';
    parent = physicalDirectory(destinationDirectory);
    if (lstatSync(destination, { throwIfNoEntry: false }))
      throw new ProfileBackupError('destination-exists', 'Choose a new backup filename');
    path = parent;
    space(parent, preview.estimatedBytes * 3, options.availableBytes);
    stage = mkdtempSync(join(parent, '.botharness-backup-'));
    step = 'collect';
    target = 'source';
    path = source.database.databasePath;
    log('capture');
    const snapshotPath = join(stage, 'database.sqlite');
    const entries: ZipEntry[] = [];
    const collectStarted = performance.now();
    let lastAdvance = collectStarted;
    let lastYield = collectStarted;
    const idleLimit = 90_000;
    const overallLimit = 120_000 + Math.ceil(preview.estimatedBytes / (1024 * 1024)) * 1000;
    const checkTime = () => {
      options.signal?.throwIfAborted();
      const now = performance.now();
      if (now - lastAdvance >= idleLimit || now - collectStarted >= overallLimit)
        throw new ProfileBackupError(
          'backup-collect-timeout',
          now - lastAdvance >= idleLimit
            ? 'Backup collection stopped making progress; retry'
            : 'Backup collection exceeded the time allowed for this size; retry',
        );
      return now;
    };
    const advance = () => {
      lastAdvance = checkTime();
    };
    const yieldToHost = async () => {
      if (checkTime() - lastYield < 50) return;
      await setImmediate();
      lastYield = checkTime();
    };
    const progress = (bytes: number) =>
      options.onProgress?.({ filesDone: entries.length, filesTotal: preview.files, bytes });
    progress(0);
    let copiedDatabaseBytes = 0;
    const databaseProgress = (copied: number) => {
      checkTime();
      if (copied <= copiedDatabaseBytes) return;
      advance();
      copiedDatabaseBytes = copied;
      progress(copied);
    };
    const manifest = await source.purge.withCheckpoint((checkpoint) =>
      withOperationalSnapshot(
        source.database,
        snapshotPath,
        databaseProgress,
        async (databaseUnchanged) => {
          let bytes = 0;
          let readBytes = 0;
          const checks = [];
          let shownBytes = copiedDatabaseBytes;
          const inventory = [
            { path: snapshotPath, local: 'database.sqlite', stats: lstatSync(snapshotPath) },
            ...files,
          ];
          for (const file of inventory) {
            await yieldToHost();
            path = file.path;
            if (file.stats.size > PROFILE_BACKUP_LIMITS.maxTotalBytes - bytes)
              throw new ProfileBackupError(
                'too-large',
                'Profile exceeds this version’s documented resource bound',
              );
            const data = Buffer.allocUnsafe(file.stats.size);
            const hash = await collectManagedFile(file.path, file.stats, data, (size) => {
              advance();
              readBytes += size;
              if (readBytes > shownBytes) {
                shownBytes = readBytes;
                progress(shownBytes);
              }
            });
            const archived = /\/\.git\/config(?:\.worktree)?$/iu.test(file.local)
              ? Buffer.from(
                  '[core]\n\trepositoryformatversion = 0\n\tbare = false\n\tlogallrefupdates = true\n',
                )
              : data;
            bytes += archived.length;
            if (bytes > PROFILE_BACKUP_LIMITS.maxTotalBytes)
              throw new ProfileBackupError('too-large', 'Profile exceeds package resource bound');
            entries.push({ path: portablePath(file.local), data: archived });
            checks.push({ file, hash });
            advance();
            progress(shownBytes);
          }
          options.captured?.();
          const verificationBuffer = Buffer.allocUnsafe(1024 * 1024);
          for (const { file, hash } of checks) {
            await yieldToHost();
            path = file.path;
            if (
              (await collectManagedFile(file.path, file.stats, verificationBuffer, advance)) !==
              hash
            )
              throw new ProfileBackupError(
                'snapshot-changed',
                'Managed file changed during capture; retry',
              );
            advance();
          }
          path = source.database.databasePath;
          if (
            !unchanged() ||
            !files.every((file) =>
              sameManagedFile(file.stats, lstatSync(file.path, { throwIfNoEntry: false })),
            ) ||
            !databaseUnchanged()
          )
            throw new ProfileBackupError(
              'snapshot-changed',
              'Profile changed during capture; retry',
            );
          checkTime();
          source.log?.(
            `profile-backup initiator=human operation=${id} phase=collect-complete durationMs=${Math.round(performance.now() - collectStarted)} files=${entries.length} bytes=${readBytes}`,
          );
          options.onProgress?.(null);
          step = 'verify';
          const dependencies: ProfileBackupManifest['dependencies'] = [
            ...profileMessagingDependencies(source.database),
            ...profileWorkspaceDependencies(source.database),
            {
              kind: 'runtime',
              scope: 'core',
              reference: 'botharness-core',
              required: true,
              contract: 'botharness-core/1',
            },
          ];
          for (const bot of source.registry.listHistorical()) {
            if (bot.modelPlan) {
              for (const [role, route] of [
                ['orchestrator', bot.modelPlan.orchestrator],
                ['assignment', bot.modelPlan.assignmentDefault],
              ] as const) {
                if (route === undefined) continue;
                dependencies.push({
                  kind: 'model',
                  scope: bot.slug + '/' + role,
                  reference: JSON.stringify(route),
                  required: true,
                  contract: 'model-route/1',
                });
              }
              for (const option of bot.modelPlan.assignmentModels ?? [])
                dependencies.push({
                  kind: 'model',
                  scope: bot.slug + '/assignment-option',
                  reference: JSON.stringify(option),
                  required: false,
                  contract: 'assignment-model-option/1',
                });
            } else
              dependencies.push({
                kind: 'model',
                scope: bot.slug + '/orchestrator',
                reference: bot.model ?? 'source-native-default-unresolved',
                required: true,
                contract: 'model-route/1',
              });
            for (const workspace of bot.workspaces)
              dependencies.push({
                kind: 'workspace',
                scope: bot.slug,
                reference: workspace,
                required: false,
                contract: 'workspace-grant/1',
              });
          }
          return manifestSchema.parse({
            format: 'botharness-backup',
            version: 2,
            id,
            createdAt: new Date().toISOString(),
            schemaGeneration: source.database.generation,
            producer: {
              botharness: source.version,
              dsh: runtime.host,
              dshTools: runtime.tools,
            },
            sessions: {
              status: 'unsupported',
              count: source.sessionCount(),
              reason: 'No portable Session Persistence adapter',
            },
            memories: memories.map(({ slug, repository, disposition }) => ({
              slug,
              repository,
              disposition,
            })),
            dependencies,
            purge: checkpoint,
            files: entries.map((entry) => ({
              path: entry.path,
              bytes: entry.data.length,
              sha256: digest(entry.data),
            })),
            counts: { bots: memories.length, files: entries.length, bytes },
          });
        },
      ),
    );
    step = 'write';
    target = 'destination';
    log('package');
    await setImmediate();
    options.signal?.throwIfAborted();
    const archive = writeZip([
      { path: 'manifest.json', data: Buffer.from(JSON.stringify(manifest)) },
      ...entries,
    ]);
    const packaged = join(stage, 'verified.botharness-backup');
    path = parent;
    space(parent, archive.length, options.availableBytes);
    path = packaged;
    durableFile(packaged, archive);
    step = 'verify';
    target = 'archive';
    inspectProfileBackup(readFileSync(packaged));
    path = snapshotPath;
    if (validateOperationalSnapshot(snapshotPath) !== manifest.schemaGeneration)
      throw new ProfileBackupError('package-invalid', 'Database schema does not match manifest');
    await setImmediate();
    options.signal?.throwIfAborted();
    step = 'write';
    target = 'destination';
    path = destination;
    const receipt = { id, bytes: archive.length, sha256: digest(archive), manifest };
    linkSync(packaged, destination);
    log('published');
    return receipt;
  } catch (error) {
    const failure = classifyBackupFailure(error, {
      step,
      target,
      path,
      version: source.version,
      profile: dirname(dirname(source.database.databasePath)),
      destination: destinationDirectory,
      cancelled: options.signal?.aborted,
    });
    log('refused', failure.code);
    throw failure;
  } finally {
    if (stage !== undefined) {
      try {
        removeStage(stage, parent);
      } catch (error) {
        log('cleanup-failed');
        source.log?.(
          `profile-backup operation=${id} phase=cleanup cause=${JSON.stringify(backupCauseStack(error))}`,
        );
      }
    }
  }
}
export async function restoreProfileBackup(
  suspendRestoredExecution: (database: OperationalDatabaseOwner) => void,
  archive: Buffer,
  destinationHome: string,
  options: {
    signal?: AbortSignal;
    availableBytes?: (path: string) => number;
    beforeCommit?: () => void;
  } = {},
) {
  const destination = resolve(destinationHome);
  const parent = physicalDirectory(dirname(destination));
  if (lstatSync(destination, { throwIfNoEntry: false }))
    throw new ProfileBackupError(
      'destination-exists',
      'Restore requires a new stopped environment; existing targets are never replaced',
    );
  options.signal?.throwIfAborted();
  const { manifest, entries } = inspectProfileBackup(archive);
  space(parent, manifest.counts.bytes * 3, options.availableBytes);
  const stage = mkdtempSync(join(parent, '.botharness-restore-'));
  let owner: OperationalDatabaseOwner | undefined;
  try {
    for (const entry of entries) {
      if (entry.path === 'manifest.json') continue;
      const local = entry.path === 'database.sqlite' ? 'botharness.db' : portablePath(entry.path);
      const path = join(stage, 'botharness', local);
      mkdirSync(dirname(path), { recursive: true });
      durableFile(path, entry.data);
    }
    const databasePath = join(stage, 'botharness', 'botharness.db');
    if (validateOperationalSnapshot(databasePath) !== manifest.schemaGeneration)
      throw new ProfileBackupError('package-invalid', 'Database schema does not match manifest');
    owner = mountOperationalDatabase({ dshHome: stage, schemaPlan: BOT_HARNESS_SCHEMA_PLAN });
    if (owner.mode !== 'ready')
      throw new ProfileBackupError(
        owner.recovery?.code ?? 'profile-in-use',
        'Staging database cannot acquire Writer Lease, validate or migrate',
      );
    const legacy = new Set<string>();
    for (const entry of entries)
      if (/^memory\/.*\.(md|json|txt)$/iu.test(entry.path))
        for (const match of entry.data.toString('utf8').matchAll(/sha256:[0-9a-f]{64}/gu))
          legacy.add(match[0]);
    const attachments = createAttachmentStore({
      rootDir: join(stage, 'botharness', 'attachments'),
    });
    mountContentPurge({
      dshHome: stage,
      database: owner,
      attachments,
      restoring: true,
      restoreCheckpoint: manifest.purge,
    });
    if (owner.mode !== 'ready')
      throw new ProfileBackupError(
        'package-invalid',
        'Purge checkpoint is inconsistent with the database',
      );
    profileAttachmentFiles(owner, attachments, [...legacy]);
    const registry = openPersonaBotRegistry({
      rootDir: join(stage, 'botharness', 'bots'),
      database: owner,
    });
    const ownership = createSessionOwnership(attachOperationalModule(owner, 'session-ownership'));
    const recovery = createProfileRecovery(owner, registry, ownership);
    recovery.recordRestore(manifest.id);
    restoreProfileRegistry(owner, registry, manifest.memories, stage, destination);
    ownership.markContentUnavailable();
    suspendRestoredMessaging(owner);
    suspendRestoredExecution(owner);
    for (const repo of new Set(
      manifest.memories
        .filter((item) => item.disposition === 'retained')
        .map((item) => item.repository),
    )) {
      const git = join(stage, 'botharness', repo, '.git');
      const quarantine = join(stage, 'botharness', 'recovery-git', manifest.id, repo);
      for (const name of ['config', 'hooks'])
        if (existsSync(join(git, name))) {
          mkdirSync(quarantine, { recursive: true });
          renameSync(join(git, name), join(quarantine, name));
        }
      durableFile(
        join(git, 'config'),
        Buffer.from(
          '[core]\n\trepositoryformatversion = 0\n\tbare = false\n\tlogallrefupdates = true\n',
        ),
      );
    }
    owner.close();
    owner = undefined;
    validateOperationalSnapshot(databasePath);
    durableFile(
      join(stage, 'botharness', 'restore-receipt.json'),
      Buffer.from(
        JSON.stringify({
          id: manifest.id,
          packageSha256: digest(archive),
          sessions: 'unsupported',
          mode: 'disaster-restore',
        }),
      ),
    );
    await setImmediate();
    options.beforeCommit?.();
    options.signal?.throwIfAborted();
    if (lstatSync(destination, { throwIfNoEntry: false }))
      throw new ProfileBackupError('destination-exists', 'Destination appeared during staging');
    renameSync(stage, destination);
    return {
      id: manifest.id,
      destinationHome: destination,
      mode: 'disaster-restore' as const,
      manifest,
    };
  } finally {
    owner?.close();
    if (existsSync(stage)) removeStage(stage, parent);
  }
}
