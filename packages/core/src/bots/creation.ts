import { OWNER_HUMAN_CONTEXT, humanContext, type HumanContext } from '../humans/context.js';
import type { ZipEntry } from './zip-archive.js';
import type { HttpsFallback } from '../memory/clone.js';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import type { OperationalDatabaseModulePort } from '../database/owner.js';
import type { ChannelStore } from '../channels/store.js';
import { dmChannelId } from '../kernel/channel-ids.js';
import type { CreatePersonaBotInput, PersonaBotRecord } from './persona-bot.js';
import type { PersonaBotRegistry } from './registry.js';

export type BotCreationInput = Omit<CreatePersonaBotInput, 'slug'>;
export interface BotCreationReceipt {
  operationKey: string;
  botSlug: string;
  status: 'reserved' | 'created';
  channelId?: string;
}
export interface BotCreationResult {
  record: PersonaBotRecord;
  channelId: string;
  receipt?: BotCreationReceipt;
  httpsFallback?: HttpsFallback;
}
export interface BotImportInput {
  ownerHumanId?: string;
  displayName: string;
  description?: string;
  roles?: string[];
  source:
    | { kind: 'git'; gitUrl: string; commit: string }
    | { kind: 'archive'; sha256: string; files: readonly ZipEntry[]; history?: Buffer };
}
export type BotImportReference = Omit<BotImportInput, 'source'> & {
  source: { kind: 'git'; gitUrl: string; commit: string } | { kind: 'archive'; sha256: string };
};
function importFingerprint(input: BotImportReference): string {
  const source = input.source;
  return fingerprint({
    kind: 'bot-import-v1',
    ...(input.ownerHumanId === undefined ? {} : { ownerHumanId: input.ownerHumanId }),
    displayName: input.displayName,
    ...(input.description === undefined ? {} : { description: input.description }),
    ...(input.roles === undefined ? {} : { roles: input.roles }),
    source:
      source.kind === 'git'
        ? source
        : {
            kind: source.kind,
            sha256: source.sha256,
          },
  });
}
function matchImport(row: CreationRow, input: BotImportReference): void {
  if (row.payload_hash !== importFingerprint(input))
    throw new BotCreationError(
      'creation-key-conflict',
      'This operation key belongs to a different creation/import request.',
    );
}

export interface BotCreationService {
  create(input: BotCreationInput, operationKey?: string, scope?: object): BotCreationResult;
  lookup(
    operationKey: string,
    input: BotCreationInput,
    scope?: object,
  ): BotCreationReceipt | undefined;
  lookupImport(operationKey: string, input: BotImportReference): BotCreationReceipt | undefined;
  importBot(
    input: BotImportInput,
    operationKey: string,
    authorize?: () => void,
  ): Promise<BotCreationResult>;
}
export class BotCreationError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'BotCreationError';
  }
}
interface CreationRow {
  operation_key: string;
  payload_hash: string;
  bot_slug: string;
  status: 'reserved' | 'created';
}
export function validBotCreationKey(key: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/u.test(key);
}
function checkedKey(key: string): void {
  if (!validBotCreationKey(key))
    throw new BotCreationError(
      'invalid-operation-key',
      'The operation key must be 8–128 letters, digits, dots, colons, underscores or hyphens.',
    );
}
function fingerprint(input: object): string {
  const canonical = Object.fromEntries(
    Object.entries(input)
      .filter(([, value]) => value !== undefined)
      .sort(([a], [b]) => a.localeCompare(b)),
  );
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}
export function createBotCreation(options: {
  database: OperationalDatabaseModulePort;
  registry: PersonaBotRegistry;
  channels: ChannelStore;
  log?: (message: string) => void;
}): BotCreationService {
  const { database, registry, channels } = options;
  const read = (key: string) =>
    database.read(
      (db) =>
        db
          .prepare(
            'SELECT operation_key, payload_hash, bot_slug, status FROM bot_creation_operations WHERE operation_key = ?',
          )
          .get(key) as CreationRow | undefined,
    );
  const keyed = (input: BotCreationInput, scope?: object): string =>
    fingerprint(scope === undefined ? input : { ...input, scope });
  const match = (row: CreationRow, input: BotCreationInput, scope?: object): void => {
    if (row.payload_hash !== keyed(input, scope))
      throw new BotCreationError(
        'creation-key-conflict',
        'This operation key belongs to a different creation request.',
      );
  };
  const receipt = (row: CreationRow, ownerHumanId: string): BotCreationReceipt => {
    const bot = registry.get(row.bot_slug);
    if (
      bot?.paused === true ||
      (bot !== undefined && (bot.ownerHumanId ?? OWNER_HUMAN_CONTEXT.humanId) !== ownerHumanId) ||
      (!bot && registry.getHistorical(row.bot_slug)) ||
      (!bot && row.status === 'created')
    )
      throw new BotCreationError(
        'creation-identity-unavailable',
        'The original Bot is no longer active; this key cannot recreate it.',
      );
    const channelId = dmChannelId(row.bot_slug);
    const complete = bot !== undefined && channels.get(channelId) !== undefined;
    return {
      operationKey: row.operation_key,
      botSlug: row.bot_slug,
      status: complete ? 'created' : 'reserved',
      ...(complete ? { channelId } : {}),
    };
  };
  const pending = new Map<string, Promise<BotCreationResult>>();
  const lookupImport = (operationKey: string, input: BotImportReference) => {
    checkedKey(operationKey);
    const row = read(operationKey);
    if (!row) return undefined;
    matchImport(row, input);
    return receipt(row, input.ownerHumanId ?? OWNER_HUMAN_CONTEXT.humanId);
  };
  const importBot = async (
    input: BotImportInput,
    operationKey: string,
    authorize?: () => void,
  ): Promise<BotCreationResult> => {
    checkedKey(operationKey);
    const identity = importFingerprint(input);
    const existing = pending.get(operationKey);
    if (existing) {
      const row = read(operationKey);
      if (row) matchImport(row, input);
      await existing;
      authorize?.();
      return importBot(input, operationKey, authorize);
    }
    const execute = async (): Promise<BotCreationResult> => {
      authorize?.();
      database.transaction((db) =>
        db
          .prepare(
            'INSERT OR IGNORE INTO bot_creation_operations (operation_key,payload_hash,bot_slug,status) VALUES (?,?,?,?)',
          )
          .run(operationKey, identity, 'bot-' + randomUUID().replaceAll('-', ''), 'reserved'),
      );
      const row = read(operationKey)!;
      matchImport(row, input);
      receipt(row, input.ownerHumanId ?? OWNER_HUMAN_CONTEXT.humanId);
      let record = registry.get(row.bot_slug);
      let httpsFallback: HttpsFallback | undefined;
      if (!record) {
        if (existsSync(registry.defaultMemoryDirFor(row.bot_slug)))
          throw new BotCreationError(
            'creation-memory-conflict',
            'Reserved import Memory needs repair before retry.',
          );
        const metadata = {
          slug: row.bot_slug,
          ...(input.ownerHumanId === undefined ? {} : { ownerHumanId: input.ownerHumanId }),
          displayName: input.displayName,
          ...(input.description === undefined ? {} : { description: input.description }),
          ...(input.roles === undefined ? {} : { roles: input.roles }),
        };
        const result =
          input.source.kind === 'git'
            ? await registry.createFromGit(
                { ...metadata, gitUrl: input.source.gitUrl, expectedCommit: input.source.commit },
                authorize,
              )
            : await registry.createFromFiles(
                {
                  ...metadata,
                  files: input.source.files,
                  ...(input.source.history === undefined ? {} : { history: input.source.history }),
                },
                authorize,
              );
        if (!result.ok)
          throw new BotCreationError(result.reason, 'The selected source could not be imported.');
        record = result.record;
        httpsFallback = result.httpsFallback;
      }
      authorize?.();
      const channel = channels.getOrCreateDm(
        humanContext(record.ownerHumanId ?? OWNER_HUMAN_CONTEXT.humanId),
        record.slug,
        record.displayName,
      );
      if (!channel)
        throw new BotCreationError(
          'creation-dm-unavailable',
          'Import identity exists; reconcile its receipt before retry.',
        );
      database.transaction((db) =>
        db
          .prepare("UPDATE bot_creation_operations SET status = 'created' WHERE operation_key = ?")
          .run(operationKey),
      );
      return {
        record,
        channelId: channel.id,
        receipt: { operationKey, botSlug: record.slug, status: 'created', channelId: channel.id },
        ...(httpsFallback === undefined ? {} : { httpsFallback }),
      };
    };
    const operation = execute();
    pending.set(operationKey, operation);
    try {
      return await operation;
    } finally {
      if (pending.get(operationKey) === operation) pending.delete(operationKey);
    }
  };
  return {
    lookupImport,
    async importBot(input, operationKey, authorize) {
      const startedAt = performance.now();
      const log = (phase: 'started' | 'complete' | 'refused', reason?: string) => {
        try {
          options.log?.(
            'bot-import initiator=import-request phase=' +
              phase +
              ' source=' +
              input.source.kind +
              ' durationMs=' +
              (phase === 'started' ? 0 : Math.round(performance.now() - startedAt)) +
              (reason === undefined ? '' : ' reason=' + reason),
          );
        } catch {}
      };
      log('started');
      try {
        const result = await importBot(input, operationKey, authorize);
        log('complete');
        return result;
      } catch (error) {
        const reason =
          error instanceof BotCreationError &&
          [
            'invalid-operation-key',
            'creation-key-conflict',
            'creation-memory-conflict',
            'creation-identity-unavailable',
            'creation-dm-unavailable',
            'git-source-changed',
            'git-not-found',
            'invalid-git-url',
            'git-clone-failed',
            'git-clone-timeout',
            'invalid-zip',
            'memory-unavailable',
            'duplicate',
            'invalid-slug',
            'invalid-input',
          ].includes(error.code)
            ? error.code
            : 'import-failed';
        log('refused', reason);
        throw error;
      }
    },
    lookup(operationKey, input, scope) {
      checkedKey(operationKey);
      const row = read(operationKey);
      if (!row) return undefined;
      match(row, input, scope);
      return receipt(row, input.ownerHumanId ?? OWNER_HUMAN_CONTEXT.humanId);
    },
    create(input, operationKey, scope) {
      let row: CreationRow | undefined;
      if (operationKey !== undefined) {
        checkedKey(operationKey);
        if (input.memoryDir !== undefined || input.memoryLocation !== undefined)
          throw new BotCreationError(
            'invalid-create-scope',
            'Stable creation uses the managed Memory location; move Memory separately after creation.',
          );
        const hash = keyed(input, scope);
        database.transaction((db) => {
          db.prepare(
            'INSERT OR IGNORE INTO bot_creation_operations (operation_key,payload_hash,bot_slug,status) VALUES (?,?,?,?)',
          ).run(operationKey, hash, 'bot-' + randomUUID().replaceAll('-', ''), 'reserved');
        });
        row = read(operationKey)!;
        match(row, input, scope);
        receipt(row, input.ownerHumanId ?? OWNER_HUMAN_CONTEXT.humanId);
      }
      const slug = row?.bot_slug ?? 'bot-' + randomUUID().replaceAll('-', '');
      let record = registry.get(slug);
      if (record === undefined) {
        if (row !== undefined && existsSync(registry.defaultMemoryDirFor(slug)))
          throw new BotCreationError(
            'creation-memory-conflict',
            'The reserved Memory folder already exists without its Bot identity; repair it before retrying this operation.',
          );
        const created = registry.create({ ...input, slug });
        if (!created.ok)
          throw new BotCreationError(
            created.reason,
            created.detail ?? 'The Bot could not be created.',
          );
        record = created.record;
      }
      const channel = channels.getOrCreateDm(
        humanContext(record.ownerHumanId ?? OWNER_HUMAN_CONTEXT.humanId),
        slug,
        record.displayName,
      );
      if (!channel)
        throw new BotCreationError(
          'creation-dm-unavailable',
          'The Bot identity exists but its DM could not be prepared; retry with the same operation key.',
        );
      if (row !== undefined)
        database.transaction((db) => {
          db.prepare(
            "UPDATE bot_creation_operations SET status = 'created' WHERE operation_key = ?",
          ).run(row!.operation_key);
        });
      return {
        record,
        channelId: channel.id,
        ...(row === undefined
          ? {}
          : {
              receipt: {
                operationKey: row.operation_key,
                botSlug: slug,
                status: 'created' as const,
                channelId: channel.id,
              },
            }),
      };
    },
  };
}

export function privateBotCreations(
  service: BotCreationService,
  human: HumanContext,
  isOwner = () => human.humanId === OWNER_HUMAN_CONTEXT.humanId,
  authorize?: () => void,
): BotCreationService {
  const key = (value: string): string => {
    checkedKey(value);
    if (human.humanId === OWNER_HUMAN_CONTEXT.humanId) return value;
    return (
      'member:' +
      createHash('sha256')
        .update(JSON.stringify([human.humanId, value]))
        .digest('hex')
    );
  };
  const inputFor = (input: BotCreationInput): BotCreationInput => ({
    ...input,
    ...(human.humanId === OWNER_HUMAN_CONTEXT.humanId && isOwner()
      ? {}
      : { ownerHumanId: human.humanId }),
  });
  const importFor = <T extends BotImportReference>(input: T): T => ({
    ...input,
    ...(human.humanId === OWNER_HUMAN_CONTEXT.humanId ? {} : { ownerHumanId: human.humanId }),
  });
  return {
    lookupImport(operationKey, input) {
      const found = service.lookupImport(key(operationKey), importFor(input));
      return found === undefined ? undefined : { ...found, operationKey };
    },
    async importBot(input, operationKey, check) {
      const created = await service.importBot(importFor(input), key(operationKey), () => {
        authorize?.();
        check?.();
      });
      return {
        ...created,
        ...(created.receipt ? { receipt: { ...created.receipt, operationKey } } : {}),
      };
    },
    lookup(operationKey, input, scope) {
      const found = service.lookup(key(operationKey), inputFor(input), scope);
      return found === undefined ? undefined : { ...found, operationKey };
    },
    create(input, operationKey, scope) {
      const created = service.create(
        inputFor(input),
        operationKey === undefined ? undefined : key(operationKey),
        scope,
      );
      return {
        ...created,
        ...(created.receipt && operationKey
          ? { receipt: { ...created.receipt, operationKey } }
          : {}),
      };
    },
  };
}
