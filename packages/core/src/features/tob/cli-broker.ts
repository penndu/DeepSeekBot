import { toolApprovalRequired } from '../../workspaces/tool-effects.js';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';
import { TOB_AGENT_COMMAND_USAGE } from '../../kernel/tob-cli-usage.js';
import { TOB_CLI_SHELL_CALL_HEADER } from '../../kernel/tob-cli-request.js';
import { TobError, type TobSetting } from '../../tob/service.js';
import { DIAGNOSTIC_ERROR_CODES } from './cli-diagnostic-operations.js';
import { TobCliCommandError, TOB_HOST_CLI_ERROR_CODES } from './cli-host-commands.js';
import { SHARE_DRAFT_ERROR_CODES } from './cli-share-draft-operations.js';
import { TOB_VOICE_ERROR_CODES } from './cli-voice-operations.js';
import { TOB_MEMORY_LEASE_ERROR_CODES } from '../../tob/memory-lease.js';
import { TOB_MEMORY_EDIT_ERROR_CODES } from './cli-memory-edit-operations.js';
import type {
  PrepareTobOperation,
  TobCliCapability,
  TobCliExecutionGuard,
  TobManagementProposal,
} from '../../kernel/tob-cli-operations.js';
import { requestListener } from '../../kernel/request-listener.js';

const NAMESPACE = 'botharness-client';
const FIELD = 'assignmentConcurrencyLimit';
const MAX_BODY_BYTES = 3 * 1024 * 1024;
const SMALL_BODY_BYTES = 16 * 1024;
const GROUP_AVATAR_BODY_BYTES = 256 * 1024;
const IMAGE_COMMANDS = new Set([
  'create',
  'bot-avatar-set',
  'bot-banner-set',
  'bot-appearance-set',
  'group-avatar-set',
]);
const LARGE_TEXT_COMMANDS = new Set(['share-draft-decide', 'cli', 'memory-save']);
const CODES = new Set([
  'bot-not-found',
  'permission-required',
  ...DIAGNOSTIC_ERROR_CODES,
  ...TOB_HOST_CLI_ERROR_CODES,
  ...SHARE_DRAFT_ERROR_CODES,
  ...TOB_VOICE_ERROR_CODES,
  ...TOB_MEMORY_LEASE_ERROR_CODES,
  ...TOB_MEMORY_EDIT_ERROR_CODES,
  'tob-authority-required',
  'human-dm-required',
  'stale-setting',
  'invalid-setting',
  'settings-unavailable',
  'setting-outcome-uncertain',
  'setting-readback-mismatch',
  'approval-denied',
  'approval-unavailable',
  'approval-cancelled',
  'approval-authority-changed',
  'agent-context-expired',
  'operation-cancelled',
  'operation-failed',
  'operation-in-progress',
  'unsupported-command',
  'invalid-request',
  'invalid-input',
  'unsupported-setting',
  'stale-revision',
  'request-too-large',
  'unauthorized',
  'stale-model',
  'model-unavailable',
  'unknown-bot',
  'unknown-preset',
  'model-plan-required',
  'preset-name-conflict',
  'legacy-model-repair-required',
  'telemetry-locked',
  'maintenance-unavailable',
  'confirmation-required',
  'restart-not-pending',
  'operation-outcome-uncertain',
  'readback-mismatch',
  'protected-bot',
  'stale-profile',
  'archived-bot',
  'unknown-channel',
  'not-group-channel',
  'not-group-member',
  'channel-access-denied',
  'operation-key-conflict',
  'channel-operation-unavailable',
  'stale-channel',
  'group-invite-unavailable',
  'invitation-not-pending',
  'join-request-not-pending',
  'unknown-invitation',
  'unknown-join-request',
  'channel-outcome-uncertain',
  'creation-key-conflict',
  'invalid-operation-key',
  'creation-identity-unavailable',
  'creation-dm-unavailable',
  'creation-memory-conflict',
  'invalid-create-scope',
  'creation-outcome-uncertain',
  'creation-recovery-required',
  'creation-target-unavailable',
  'git-not-found',
  'memory-unavailable',
  'invalid-memory-dir',
]);

export interface TobCliProposal {
  readonly ns: typeof NAMESPACE;
  readonly patch: Readonly<{ assignmentConcurrencyLimit: number }>;
  readonly expectedRevision: number;
  readonly previousValue: Readonly<{ assignmentConcurrencyLimit: number }>;
}
export type TobCliWriteProposal = TobCliProposal | TobManagementProposal;

interface TobCliWriteScope {
  approvalChannelId?: string | undefined;
  authorize(): void;
  markSideEffect?(): void;
}

export interface TobCliBrokerOptions {
  signal: AbortSignal;
  log?(phase: string, details: Record<string, string | number>): void;
  authorize(): void;
  authorizeCommand?(command: unknown, args: Record<string, unknown>): void;
  readSetting(): TobSetting;
  writeSetting(value: number, expectedRevision: number, authorize: () => void): Promise<TobSetting>;
  beginWrite?(proposal: TobCliWriteProposal): TobCliWriteScope;
  approve(
    input: TobCliWriteProposal,
    signal: AbortSignal,
    scope: Pick<TobCliWriteScope, 'approvalChannelId' | 'authorize'>,
  ): Promise<void | TobCliExecutionGuard>;
  prepareOperation?: PrepareTobOperation;
  capabilities?: readonly TobCliCapability[];
}
export interface TobCliBroker {
  endpoint: string;
  token: string;
  close(): Promise<void>;
}

type BrokerLifetime =
  | TobCliBrokerOptions
  | {
      signal: AbortSignal;
      log?: TobCliBrokerOptions['log'];
      capture(callId: string): TobCliBrokerOptions | undefined;
    };

function refuse(code: string): never {
  throw new TobError(code);
}
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) refuse('invalid-request');
  return value as Record<string, unknown>;
}
function keys(value: Record<string, unknown>, expected: string[]): void {
  if (
    Object.keys(value).length !== expected.length ||
    expected.some((key) => !Object.hasOwn(value, key))
  )
    refuse('invalid-request');
}
function setting(value: unknown): number {
  const input = object(value);
  keys(input, [FIELD]);
  const n = input[FIELD];
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > 32) refuse('invalid-setting');
  return n;
}
function proposal(args: Record<string, unknown>): TobCliProposal {
  keys(args, ['ns', 'patch', 'expectedRevision', 'previousValue']);
  if (args.ns !== NAMESPACE) refuse('unsupported-command');
  const value = setting(args.patch),
    previous = setting(args.previousValue);
  if (
    typeof args.expectedRevision !== 'number' ||
    !Number.isSafeInteger(args.expectedRevision) ||
    args.expectedRevision < 0
  )
    refuse('invalid-setting');
  return Object.freeze({
    ns: NAMESPACE,
    patch: Object.freeze({ assignmentConcurrencyLimit: value }),
    expectedRevision: args.expectedRevision,
    previousValue: Object.freeze({ assignmentConcurrencyLimit: previous }),
  });
}
function view(setting: TobSetting) {
  return {
    scope: 'global' as const,
    ns: NAMESPACE,
    revision: setting.revision,
    value: { assignmentConcurrencyLimit: setting.value },
  };
}
async function body(request: IncomingMessage): Promise<{ value: unknown; bytes: number }> {
  let length = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    length += bytes.length;
    if (length > MAX_BODY_BYTES) refuse('request-too-large');
    chunks.push(bytes);
  }
  try {
    return { value: JSON.parse(Buffer.concat(chunks).toString('utf8')), bytes: length };
  } catch {
    return refuse('invalid-request');
  }
}
function codeOf(error: unknown, fallback = 'operation-failed'): string {
  if (error instanceof TobError && CODES.has(error.code)) return error.code;
  return fallback;
}
function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(new TobError('operation-cancelled'));
    if (signal.aborted) {
      abort();
      return;
    }
    signal.addEventListener('abort', abort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

export async function startTobCliBroker(owner: BrokerLifetime): Promise<TobCliBroker> {
  if (owner.signal.aborted) refuse('operation-cancelled');
  const log = (phase: string, details: Record<string, string | number> = {}) => {
    try {
      owner.log?.(phase, details);
    } catch {}
  };
  const token = randomBytes(32).toString('base64url');
  const expectedAuth = Buffer.from('Bearer ' + token);
  const lifetime = new AbortController();
  let writing = false;
  const server = createServer(
    requestListener(async (request, response) => {
      const cancellation = new AbortController();
      const abortRequest = () => cancellation.abort();
      request.once('aborted', abortRequest);
      response.once('close', abortRequest);
      try {
        const actualAuth = Buffer.from(request.headers.authorization ?? '');
        if (actualAuth.length !== expectedAuth.length || !timingSafeEqual(actualAuth, expectedAuth))
          refuse('unauthorized');
        if (request.method !== 'POST' || request.url !== '/invoke') refuse('invalid-request');
        if (request.headers['content-type']?.split(';')[0]?.trim() !== 'application/json')
          refuse('invalid-request');
        const callId = request.headers[TOB_CLI_SHELL_CALL_HEADER];
        const options =
          'capture' in owner ? owner.capture(typeof callId === 'string' ? callId : '') : owner;
        if (options === undefined) refuse('tob-authority-required');
        const signal = AbortSignal.any([
          owner.signal,
          options.signal,
          lifetime.signal,
          cancellation.signal,
        ]);
        const authorize = () => {
          if (signal.aborted) refuse('operation-cancelled');
          options.authorize();
        };
        const approveWrite = async (proposal: TobCliWriteProposal) => {
          authorize();
          const scope = options.beginWrite?.(proposal);
          const requireWrite = () => {
            if (signal.aborted) refuse('operation-cancelled');
            if (scope) scope.authorize();
            else options.authorize();
          };
          const reviewGuard = await abortable(
            options.approve(proposal, signal, {
              approvalChannelId: scope?.approvalChannelId,
              authorize: requireWrite,
            }),
            signal,
          );
          const review: { reviewed?: true } = reviewGuard?.reviewed ? { reviewed: true } : {};
          const guard = Object.assign(() => {
            requireWrite();
            reviewGuard?.();
          }, review);
          const markSideEffect = scope?.markSideEffect;
          return {
            guard,
            markSideEffect:
              markSideEffect &&
              (() => {
                guard();
                markSideEffect();
              }),
          };
        };
        authorize();
        const received = await body(request);
        const input = object(received.value);
        keys(input, ['command', 'args']);
        const commandBodyLimit =
          input.command === 'group-avatar-set'
            ? GROUP_AVATAR_BODY_BYTES
            : IMAGE_COMMANDS.has(String(input.command)) ||
                LARGE_TEXT_COMMANDS.has(String(input.command))
              ? MAX_BODY_BYTES
              : SMALL_BODY_BYTES;
        if (received.bytes > commandBodyLimit) refuse('request-too-large');
        const args = object(input.args);
        authorize();
        options.authorizeCommand?.(input.command, args);
        let value: unknown;
        if (input.command === 'capabilities') {
          keys(args, []);
          value = {
            scope: 'global',
            ns: NAMESPACE,
            fields: {
              assignmentConcurrencyLimit: { type: 'integer', minimum: 1, maximum: 32 },
              ...(options.capabilities
                ? {
                    developerMode: { type: 'boolean' },
                    showBotSessions: { type: 'boolean' },
                    showApprovalReviewSessions: { type: 'boolean' },
                    nativeSessionAttention: { type: 'boolean' },
                  }
                : {}),
            },
            commands: options.capabilities
              ? ['capabilities', ...options.capabilities.map((entry) => entry.command)]
              : ['capabilities', 'settings', 'settings-set'],
            ...(options.capabilities
              ? {
                  operations: options.capabilities.map((entry) => ({
                    ...entry,
                    usage:
                      TOB_AGENT_COMMAND_USAGE[entry.command] ??
                      (entry.command === 'cli'
                        ? 'deepseekbot <any command> [options]; find one with deepseekbot search <words>'
                        : entry.command === 'settings'
                          ? 'deepseekbot settings [botharness-client]'
                          : 'deepseekbot settings-set <namespace> --patch-stdin --expected-revision <observed revision> --previous-value <JSON of previous values for patched fields>'),
                  })),
                }
              : {}),
            examples: [
              'deepseekbot settings botharness-client',
              'printf \'%s\' "$PATCH_JSON" | deepseekbot settings-set botharness-client --patch-stdin --expected-revision "$REVISION" --previous-value "$PREVIOUS_JSON"',
            ],
            write: {
              ...(options.capabilities
                ? {
                    rule: 'Read the current target before every write and pass its observed revision; follow each command usage. Never run a write to explore. After a stale refusal, read again and prepare a new proposal; after a denial, stop; after an uncertain outcome, read before retrying. Settings patches also require exact previous values for patched fields.',
                    humanDecision:
                      "Writes follow your Approval Template; a write that needs review, and deletion, Memory restore, credential and pairing commands, wait for the Human on an approval card. You never approve, dismiss or decide a pending request on the Human's behalf.",
                    maintenance:
                      'Installation and restart require --confirm plus a fresh Human decision. Never retry an uncertain maintenance write automatically.',
                    cli: 'Any other deepseekbot command also works. Commands that only read run at once; every other command follows your Approval Template, and when it asks, the Human approves the exact command on an approval card. The Host chooses the target, so --host, --token-file and --home are refused. Paths are read on the Host from your current folder.',
                  }
                : { required: ['ns', 'patch', 'expectedRevision', 'previousValue'] }),
              approval: 'existing-host-policy',
              scope: 'current-human-dm-shell',
            },
            errors: [...CODES],
          };
        } else if (options.prepareOperation) {
          if (typeof input.command !== 'string') refuse('invalid-request');
          const prepared = await options.prepareOperation(input.command, args, signal);
          authorize();
          if (!prepared) refuse('unsupported-command');
          if (
            !prepared.proposal &&
            !prepared.completed &&
            toolApprovalRequired('deepseekbot ' + input.command, { command: input.command }, false)
          )
            refuse('approval-unavailable');
          if (prepared.proposal) {
            if (writing) refuse('operation-in-progress');
            writing = true;
            try {
              const { guard, markSideEffect } = await approveWrite(prepared.proposal);
              guard();
              value = await prepared.run(guard, markSideEffect);
            } finally {
              writing = false;
            }
          } else {
            value = await prepared.run(authorize);
          }
        } else if (input.command === 'settings') {
          keys(args, ['ns']);
          if (args.ns !== NAMESPACE) refuse('unsupported-command');
          value = view(options.readSetting());
        } else if (input.command === 'settings-set') {
          const operation = proposal(args);
          if (writing) refuse('operation-in-progress');
          writing = true;
          const validateRevision = () => {
            const current = options.readSetting();
            if (
              current.revision !== operation.expectedRevision ||
              current.value !== operation.previousValue.assignmentConcurrencyLimit
            )
              refuse('stale-setting');
          };
          try {
            validateRevision();
            let approved: Awaited<ReturnType<typeof approveWrite>>;
            try {
              approved = await approveWrite(operation);
            } catch (error) {
              throw new TobError(
                codeOf(error, signal.aborted ? 'operation-cancelled' : 'approval-denied'),
              );
            }
            const validate = () => {
              approved.guard();
              validateRevision();
            };
            validate();
            log('approved', {
              namespace: NAMESPACE,
              previousValue: operation.previousValue.assignmentConcurrencyLimit,
              value: operation.patch.assignmentConcurrencyLimit,
              revision: operation.expectedRevision,
            });
            value = view(
              await options.writeSetting(
                operation.patch.assignmentConcurrencyLimit,
                operation.expectedRevision,
                () => {
                  validate();
                  approved.markSideEffect?.();
                },
              ),
            );
          } finally {
            writing = false;
          }
        } else refuse('unsupported-command');
        log('completed', { command: String(input.command) });
        response.writeHead(200, {
          'content-type': 'application/json',
          'cache-control': 'no-store',
        });
        response.end(JSON.stringify({ ok: true, value }));
      } catch (error) {
        if (!response.destroyed) {
          const passthrough = error instanceof TobCliCommandError ? error : undefined;
          const code = passthrough?.commandCode ?? codeOf(error);
          log('refused', { code: passthrough ? 'cli-command-failed' : code });
          response.writeHead(
            code === 'unauthorized' ? 401 : code === 'request-too-large' ? 413 : 400,
            { 'content-type': 'application/json', 'cache-control': 'no-store' },
          );
          response.end(
            JSON.stringify({
              ok: false,
              error: {
                code,
                message:
                  passthrough?.detail ??
                  (code === 'agent-context-expired' && 'capture' in owner
                    ? 'Run deepseekbot from a live main engine Shell tool call. Background subagents and finished Shell calls cannot use this broker.'
                    : code),
              },
            }),
          );
        }
      } finally {
        request.off('aborted', abortRequest);
        response.off('close', abortRequest);
      }
    }),
  );
  server.headersTimeout = 10_000;
  server.requestTimeout = 30_000;
  let closed: Promise<void> | undefined;
  const close = (): Promise<void> => {
    if (!closed) {
      lifetime.abort();
      log('closed');
      owner.signal.removeEventListener('abort', onAbort);
      closed = new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      });
    }
    return closed;
  };
  const onAbort = () => {
    void close();
  };
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject);
      resolve();
    });
  });
  owner.signal.addEventListener('abort', onAbort, { once: true });
  if (owner.signal.aborted) {
    await close();
    refuse('operation-cancelled');
  }
  const address = server.address();
  if (!address || typeof address === 'string') {
    await close();
    refuse('operation-failed');
  }
  log('started');
  return { endpoint: `http://127.0.0.1:${address.port}`, token, close };
}
