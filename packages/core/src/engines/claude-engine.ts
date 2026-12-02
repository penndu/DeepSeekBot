import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import type { HookCallback, Options } from '@anthropic-ai/claude-agent-sdk';

import { engineLaunch } from './engine-launch.js';
import { ENGINE_PROCESS_GROUP, ownEngineProcessGroup } from './engine-process-group.js';
import { quotaEmail, quotaTime, quotaWindow, type ProviderQuota } from './engine-quota.js';
import {
  type EngineAccount,
  type EngineApprovalDecision,
  type EngineChoice,
  type EngineCliEnvironment,
  type EngineEvent,
  type EngineGatewayEndpoint,
  type EngineModel,
  type EngineSendOptions,
  type EngineSession,
  type EngineStartOptions,
  type EngineSubagentStep,
  type EngineTurnEnd,
  type EngineWorkspaceMode,
  EngineRefusal,
  SUBAGENT_GATEWAY_REFUSAL,
  engineEffort,
  engineEnvironment,
} from './engine-session.js';

export const CLAUDE_GATEWAY_SERVER = 'deepseekbot';
const GATEWAY_PREFIX = `mcp__${CLAUDE_GATEWAY_SERVER}__`;
const READ_ONLY_TOOLS = ['Read', 'Glob', 'Grep', 'Agent'];
const WRITE_TOOLS = ['Edit', 'Write', 'NotebookEdit', 'Bash', 'PowerShell'];
const SUBAGENT_TOOLS = new Set(['Agent', 'Task']);

function claudeCliShellInput(name: string, input: Record<string, unknown>, callId: string) {
  const command = input['command'];
  if (
    (name !== 'Bash' && name !== 'PowerShell') ||
    typeof command !== 'string' ||
    !/\bdeepseekbot\b/iu.test(command) ||
    !/^[\w-]+$/u.test(callId)
  )
    return input;
  const binding =
    name === 'Bash'
      ? `export DEEPSEEKBOT_AGENT_CALL_ID='${callId}'`
      : `$env:DEEPSEEKBOT_AGENT_CALL_ID = '${callId}'`;
  return { ...input, command: `${binding}\n${command}` };
}

const bindFullAccessCliShell: HookCallback = async (event, _toolUseId, { signal }) => {
  if (event.hook_event_name !== 'PreToolUse' || event.agent_id !== undefined || signal.aborted)
    return {};
  const input = record(event.tool_input);
  const updatedInput = claudeCliShellInput(event.tool_name, input, event.tool_use_id);
  if (updatedInput === input) return {};
  return {
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'allow',
      updatedInput,
    },
  };
};

export async function refuseSubagentGateway(input: unknown) {
  const hook = record(input);
  if (text(hook['agent_id']) === '' || !text(hook['tool_name']).startsWith(GATEWAY_PREFIX))
    return { continue: true };
  return {
    hookSpecificOutput: {
      hookEventName: 'PreToolUse' as const,
      permissionDecision: 'deny' as const,
      permissionDecisionReason: SUBAGENT_GATEWAY_REFUSAL,
    },
  };
}

export interface ClaudeUserMessage {
  type: 'user';
  message: { role: 'user'; content: string };
  parent_tool_use_id: null;
  client_composed?: true;
}

export interface ClaudePermissionContext {
  signal: AbortSignal;
  toolUseID: string;
  agentID?: string;
  title?: string;
  description?: string;
  decisionReason?: string;
}

export type ClaudePermission =
  | { behavior: 'allow'; updatedInput: Record<string, unknown> }
  | { behavior: 'deny'; message: string };

export interface ClaudeSpawnOptions {
  command: string;
  args: string[];
  cwd?: string;
  env: Record<string, string | undefined>;
  signal: AbortSignal;
}

export interface ClaudeQueryOptions extends Pick<
  Options,
  | 'abortController'
  | 'allowDangerouslySkipPermissions'
  | 'persistSession'
  | 'tools'
  | 'disallowedTools'
  | 'settings'
  | 'forwardSubagentText'
  | 'hooks'
> {
  cwd: string;
  env: Record<string, string>;
  pathToClaudeCodeExecutable: string;
  settingSources: [];
  strictMcpConfig: true;
  mcpServers: Record<
    string,
    {
      type: 'http';
      url: string;
      headers: Record<string, string>;
      alwaysLoad: true;
    }
  >;
  mcpServersDelivery?: 'initialize';
  permissionMode: 'default' | 'acceptEdits' | 'bypassPermissions';
  model?: string;
  effort?: string;
  systemPrompt: { type: 'preset'; preset: 'claude_code'; append: string };
  resume?: string;
  sessionId?: string;
  canUseTool(
    toolName: string,
    input: Record<string, unknown>,
    context: ClaudePermissionContext,
  ): Promise<ClaudePermission>;
  stderr(data: string): void;
  spawnClaudeCodeProcess(options: ClaudeSpawnOptions): unknown;
}

export interface ClaudeQuery extends AsyncIterable<unknown> {
  accountInfo(): Promise<unknown>;
  supportedModels(): Promise<unknown>;
  interrupt(): Promise<unknown>;
  close(): void;
}

export type ClaudeQueryFactory = (params: {
  prompt: AsyncIterable<ClaudeUserMessage>;
  options: ClaudeQueryOptions;
}) => ClaudeQuery | Promise<ClaudeQuery>;

export const sdkClaudeQuery: ClaudeQueryFactory = async (params) => {
  const sdk = await import('@anthropic-ai/claude-agent-sdk');
  return sdk.query(params as unknown as Parameters<typeof sdk.query>[0]) as unknown as ClaudeQuery;
};

const PROVIDER_VARIABLE =
  /^(?:anthropic_|claude_code_use_|claude_code_oauth|aws_bearer_token_bedrock)/iu;

export function spawnClaudeProcess(
  options: ClaudeSpawnOptions,
  onStderr: (data: string) => void,
): unknown {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(options.env))
    if (value !== undefined && !PROVIDER_VARIABLE.test(key)) env[key] = value;
  const target = engineLaunch(options.command, options.args, { env });
  const child = spawn(target.file, target.args, {
    ...(options.cwd === undefined ? {} : { cwd: options.cwd }),
    env,
    signal: options.signal,
    stdio: ['pipe', 'pipe', 'pipe'],
    detached: ENGINE_PROCESS_GROUP,
    ...(target.windowsVerbatimArguments === true ? { windowsVerbatimArguments: true } : {}),
    shell: false,
    windowsHide: true,
  });
  ownEngineProcessGroup(child);
  child.stderr.on('data', (chunk: Buffer) => onStderr(chunk.toString('utf8')));
  child.on('error', () => undefined);
  return child;
}

export interface ClaudeProcessOptions extends EngineChoice {
  requireStart?(): void;
  executable: string;
  home: string;
  cwd: string;
  instructions: string;
  gateway?: EngineGatewayEndpoint;
  cli?: EngineCliEnvironment;
  permissionMode?: 'default' | 'acceptEdits';
  workspaceMode?: EngineWorkspaceMode;
  env?: Readonly<Record<string, string | undefined>>;
}

export function claudeQueryOptions(
  options: ClaudeProcessOptions,
  handlers: Pick<ClaudeQueryOptions, 'canUseTool' | 'stderr'>,
  session: { resume: string } | { sessionId: string },
): ClaudeQueryOptions {
  const readOnly = options.workspaceMode === 'read-only';
  const fullAccess = options.workspaceMode === 'danger-full-access';
  return {
    cwd: options.cwd,
    env: engineEnvironment(
      options.env ?? process.env,
      {
        CLAUDE_CONFIG_DIR: options.home,
        CLAUDE_AGENT_SDK_CLIENT_APP: 'deepseekbot',
      },
      options.cli,
    ),
    pathToClaudeCodeExecutable: options.executable,
    settingSources: [],
    strictMcpConfig: true,
    mcpServers:
      options.gateway === undefined
        ? {}
        : {
            [CLAUDE_GATEWAY_SERVER]: {
              type: 'http',
              url: options.gateway.url,
              headers: { Authorization: `Bearer ${options.gateway.token}` },
              alwaysLoad: true,
            },
          },
    ...(options.gateway === undefined ? {} : { mcpServersDelivery: 'initialize' as const }),
    permissionMode: fullAccess ? 'bypassPermissions' : (options.permissionMode ?? 'default'),
    ...(fullAccess ? { allowDangerouslySkipPermissions: true } : {}),
    ...(readOnly ? { tools: [...READ_ONLY_TOOLS], disallowedTools: [...WRITE_TOOLS] } : {}),
    ...(options.workspaceMode === 'workspace-write'
      ? { settings: { permissions: { ask: ['Bash', 'PowerShell'] } } }
      : {}),
    ...(options.model === undefined ? {} : { model: options.model }),
    ...(options.effort === undefined ? {} : { effort: options.effort }),
    systemPrompt: {
      type: 'preset',
      preset: 'claude_code',
      append: options.instructions,
    },
    forwardSubagentText: true,
    hooks: {
      PreToolUse: [
        { matcher: `${GATEWAY_PREFIX}.*`, hooks: [refuseSubagentGateway] },
        ...(fullAccess && options.cli?.broker
          ? [{ matcher: 'Bash|PowerShell', hooks: [bindFullAccessCliShell] }]
          : []),
      ],
    },
    ...session,
    ...handlers,
    spawnClaudeCodeProcess: (spawnOptions) => {
      options.requireStart?.();
      return spawnClaudeProcess(spawnOptions, handlers.stderr);
    },
  };
}

type Json = Record<string, unknown>;
const record = (value: unknown): Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Json) : {};
const text = (value: unknown): string => (typeof value === 'string' ? value : '');

export const CLAUDE_MIN_VERSION = '2.1.326';

export function olderThan(version: string, minimum: string): boolean {
  const parts = (value: string) => (value.match(/\d+/gu) ?? []).slice(0, 3).map(Number);
  const have = parts(version);
  const need = parts(minimum);
  for (let index = 0; index < need.length; index += 1) {
    const difference = (have[index] ?? 0) - need[index]!;
    if (difference !== 0) return difference < 0;
  }
  return false;
}

export function claudeAccount(info: unknown): EngineAccount {
  const account = record(info);
  const provider = text(account['apiProvider']);
  if (provider !== '' && provider !== 'firstParty')
    return { kind: 'metered', engine: 'claude', detail: `Claude Code runs on ${provider}` };
  const keySource = text(account['apiKeySource']);
  if (keySource !== '' && keySource !== 'none')
    return {
      kind: 'metered',
      engine: 'claude',
      detail: `Claude Code is signed in with an API key (${keySource})`,
    };
  const plan = text(account['subscriptionType']);
  if (plan !== '') {
    const email = quotaEmail(account['email']);
    return {
      kind: 'subscription',
      engine: 'claude',
      plan,
      ...(email === undefined ? {} : { email }),
    };
  }
  if (text(account['tokenSource']) !== '' || text(account['email']) !== '')
    return {
      kind: 'metered',
      engine: 'claude',
      detail: 'Claude Code is not signed in with a Claude subscription',
    };
  return { kind: 'signed-out', engine: 'claude' };
}

export function claudeModels(list: unknown): EngineModel[] {
  return (Array.isArray(list) ? list : []).flatMap((raw): EngineModel[] => {
    const entry = record(raw);
    const id = text(entry['value']);
    if (id === '') return [];
    const levels = entry['supportedEffortLevels'];
    const description = text(entry['description']);
    const resolvedModel = text(entry['resolvedModel']);
    return [
      {
        id,
        name: text(entry['displayName']) || id,
        ...(description === '' ? {} : { description }),
        ...(resolvedModel === '' ? {} : { resolvedModel }),
        efforts:
          entry['supportsEffort'] === false || !Array.isArray(levels)
            ? []
            : levels.flatMap((level) =>
                typeof level === 'string' && level !== '' ? [engineEffort(level)] : [],
              ),
        ...(entry['isDefault'] === true || id === 'default' ? { isDefault: true } : {}),
      },
    ];
  });
}

export function claudeToolName(name: string): string {
  return name.startsWith(GATEWAY_PREFIX) ? name.slice(GATEWAY_PREFIX.length) : name;
}

function asyncLaunch(message: Json, result: string): boolean {
  return (
    record(message['tool_use_result'])['status'] === 'async_launched' ||
    /^Async agent launched/i.test(result)
  );
}

function resultText(content: unknown): string {
  if (typeof content === 'string') return content;
  return (Array.isArray(content) ? content : [])
    .map((block) => {
      const entry = record(block);
      return entry['type'] === 'text' ? text(entry['text']) : '';
    })
    .filter(Boolean)
    .join('\n');
}

export function claudeRateLimit(info: unknown): Extract<EngineEvent, { kind: 'rate-limit' }> {
  const limit = record(info);
  const utilization = limit['utilization'];
  const resetsAt =
    typeof limit['resetsAt'] === 'number' ? quotaTime(limit['resetsAt'] * 1000) : undefined;
  const used =
    typeof utilization === 'number'
      ? utilization <= 1
        ? utilization * 100
        : utilization
      : undefined;
  const kind = limit['rateLimitType'];
  const windows =
    kind === 'five_hour'
      ? { session: quotaWindow(used, resetsAt, 300) }
      : kind === 'seven_day'
        ? { weekly: quotaWindow(used, resetsAt, 10_080) }
        : undefined;
  return {
    kind: 'rate-limit',
    ...(windows === undefined ? {} : { windows }),
    ...(kind === undefined && used !== undefined
      ? { unclassified: quotaWindow(used, resetsAt) }
      : {}),
    ...(resetsAt === undefined ? {} : { resetsAt }),
    limited:
      limit['status'] === 'rejected' ||
      limit['isUsingOverage'] === true ||
      limit['overageInUse'] === true,
  };
}

export function claudeQuotaReport(
  message: unknown,
): Extract<ProviderQuota, { status: 'ok' }>['windows'] | undefined {
  const report = record(record(message)['usage_report']);
  const rows = record(report['rate_limits'])['limits'];
  if (!Array.isArray(rows)) return undefined;
  const windows: Extract<ProviderQuota, { status: 'ok' }>['windows'] = {};
  for (const value of rows) {
    const row = record(value);
    if (row['kind'] !== 'session' && row['kind'] !== 'weekly_all') continue;
    const used = typeof row['percent'] === 'number' ? row['percent'] : undefined;
    const resetsAt = quotaTime(text(row['resets_at']));
    if (row['kind'] === 'session') windows.session = quotaWindow(used, resetsAt, 300);
    else windows.weekly = quotaWindow(used, resetsAt, 10_080);
  }
  return windows;
}

class InputQueue implements AsyncIterable<ClaudeUserMessage> {
  readonly #items: ClaudeUserMessage[] = [];
  readonly #waiters: Array<(result: IteratorResult<ClaudeUserMessage>) => void> = [];
  #closed = false;

  push(message: ClaudeUserMessage): void {
    const waiter = this.#waiters.shift();
    if (waiter !== undefined) waiter({ value: message, done: false });
    else this.#items.push(message);
  }

  close(): void {
    this.#closed = true;
    for (const waiter of this.#waiters.splice(0)) waiter({ value: undefined, done: true });
  }

  [Symbol.asyncIterator](): AsyncIterator<ClaudeUserMessage> {
    return {
      next: () => {
        const item = this.#items.shift();
        if (item !== undefined) return Promise.resolve({ value: item, done: false });
        if (this.#closed) return Promise.resolve({ value: undefined, done: true });
        return new Promise((resolve) => this.#waiters.push(resolve));
      },
      return: () => {
        this.close();
        return Promise.resolve({ value: undefined, done: true });
      },
    };
  }
}

export async function readClaudeQuota(
  options: ClaudeProcessOptions,
  open: ClaudeQueryFactory,
  abortController: AbortController,
): Promise<ProviderQuota> {
  const input = new InputQueue();
  const queryOptions = claudeQueryOptions(
    options,
    { canUseTool: async () => ({ behavior: 'deny', message: 'Quota read' }), stderr: () => {} },
    { sessionId: randomUUID() },
  );
  const query = await open({
    prompt: input,
    options: {
      ...queryOptions,
      tools: [],
      persistSession: false,
      abortController,
    },
  });
  let identity: { email?: string } = {};
  try {
    abortController.signal.throwIfAborted();
    const account = claudeAccount(await query.accountInfo());
    if (account.kind === 'signed-out') return { status: 'signed-out' };
    if (account.kind !== 'subscription') return { status: 'unavailable' };
    identity = account.email === undefined ? {} : { email: account.email };
    abortController.signal.throwIfAborted();
    input.push({
      type: 'user',
      message: { role: 'user', content: '/usage' },
      parent_tool_use_id: null,
    });
    for await (const message of query) {
      if (record(message)['type'] === 'result') break;
      const windows = claudeQuotaReport(message);
      if (windows !== undefined) return { status: 'ok', windows, ...identity };
    }
    return { status: 'unavailable', ...identity };
  } catch {
    return { status: 'unavailable', ...identity };
  } finally {
    input.close();
    query.close();
  }
}

interface ActiveTurn {
  options: EngineSendOptions;
  resolve(end: EngineTurnEnd): void;
  failure?: string;
  stopping?: boolean;
}

interface OpenQuery {
  query: ClaudeQuery;
  input: InputQueue;
  sessionId: string;
  resumed: boolean;
  exited: Promise<string>;
}

const SESSION_GONE = /no conversation found|session(?: id)? [\w-]+ (?:not found|does not exist)/iu;
const DENIED = 'The Human did not approve this tool call.';

export interface ClaudeEngineOptions
  extends ClaudeProcessOptions, Pick<EngineStartOptions, 'contextSeed'> {
  query: ClaudeQueryFactory;
  resume?: string;
  newSessionId?: () => string;
}

export class ClaudeEngineSession implements EngineSession {
  readonly engine = 'claude' as const;
  readonly #options: ClaudeEngineOptions;
  #open: Promise<OpenQuery> | undefined;
  #current: OpenQuery | undefined;
  #turn: ActiveTurn | undefined;
  #exited: string | undefined;
  #closed = false;
  #resumeLost = false;
  #metered: string | undefined;
  #outdated: string | undefined;
  #stderr = '';
  readonly #subagents = new Map<string, { background: boolean }>();
  readonly #retiredSubagents = new Set<string>();
  readonly #approvals = new Map<string, (decision: EngineApprovalDecision) => void>();

  constructor(options: ClaudeEngineOptions) {
    this.#options = options;
  }

  get ended(): boolean {
    return this.#exited !== undefined || this.#closed;
  }

  #model: string | undefined;

  get model(): string | undefined {
    return this.#model;
  }

  async account(): Promise<EngineAccount> {
    const open = await this.#ensure(this.#options.resume);
    const info = await Promise.race([
      open.query.accountInfo(),
      open.exited.then((detail) => Promise.reject(new Error(detail))),
    ]);
    if (this.#metered !== undefined)
      return { kind: 'metered', engine: 'claude', detail: this.#metered };
    return claudeAccount(info);
  }

  async start(resume?: string): Promise<string> {
    if (resume !== undefined && resume === this.#options.resume && this.#resumeLost)
      throw new EngineRefusal('engine-thread-gone', `Claude Code has no session ${resume}`);
    const open = await this.#ensure(resume);
    return open.sessionId;
  }

  async send(currentInput: string, options: EngineSendOptions): Promise<EngineTurnEnd> {
    const open = this.#current;
    if (open === undefined) throw new Error('Claude Code session is not started');
    if (this.#turn !== undefined) throw new Error('A Claude Code turn is already running');
    if (this.ended) return { status: 'failed', message: this.#exited ?? 'Claude Code is closed' };
    if (this.#metered !== undefined)
      return { status: 'failed', message: `${this.#metered}, which bills per use` };
    if (this.#outdated !== undefined) return { status: 'failed', message: this.#outdated };
    if (options.signal?.aborted === true) return { status: 'interrupted' };
    const input = (this.#options.contextSeed?.() ?? '') + currentInput;
    let active!: ActiveTurn;
    const ended = new Promise<EngineTurnEnd>((resolve) => {
      active = { options, resolve };
      this.#turn = active;
    });
    const abort = () => {
      active.stopping = true;
      for (const answer of [...this.#approvals.values()]) answer('decline');
      open.query.interrupt().catch(() => this.close());
    };
    options.signal?.addEventListener('abort', abort, { once: true });
    try {
      open.input.push({
        type: 'user',
        message: { role: 'user', content: input },
        parent_tool_use_id: null,
        ...(options.verbatimInput === true ? { client_composed: true } : {}),
      });
      options.onInputAccepted?.();
      return await ended;
    } finally {
      options.signal?.removeEventListener('abort', abort);
    }
  }

  async models(): Promise<EngineModel[]> {
    const open = await this.#ensure(this.#options.resume);
    return claudeModels(
      await Promise.race([
        open.query.supportedModels(),
        open.exited.then((detail) => Promise.reject(new Error(detail))),
      ]),
    );
  }

  answer(approvalId: string, decision: EngineApprovalDecision): void {
    const answer = this.#approvals.get(approvalId);
    if (answer === undefined) return;
    this.#approvals.delete(approvalId);
    answer(decision);
  }

  async close(): Promise<void> {
    this.#closed = true;
    for (const answer of [...this.#approvals.values()]) answer('decline');
    const open = this.#current;
    if (open === undefined) return;
    open.input.close();
    try {
      open.query.close();
    } catch {
      return;
    }
    await Promise.race([open.exited, new Promise((resolve) => setTimeout(resolve, 6000))]);
  }

  #ensure(resume: string | undefined): Promise<OpenQuery> {
    const current = this.#current;
    if (current !== undefined) {
      const matches = resume === undefined ? !current.resumed : current.sessionId === resume;
      if (matches || (resume === this.#options.resume && this.#resumeLost))
        return Promise.resolve(current);
      this.#current = undefined;
      this.#open = undefined;
      current.input.close();
      current.query.close();
    }
    this.#open ??= this.#launch(resume);
    return this.#open;
  }

  async #launch(resume: string | undefined): Promise<OpenQuery> {
    if (this.#closed) throw new EngineRefusal('engine-unavailable', 'Claude Code is closing');
    const attempt = async (id: string | undefined): Promise<OpenQuery> => {
      const sessionId = id ?? this.#options.newSessionId?.() ?? randomUUID();
      const input = new InputQueue();
      this.#options.requireStart?.();
      const query = await this.#options.query({
        prompt: input,
        options: claudeQueryOptions(
          this.#options,
          {
            canUseTool: (name, args, context) => this.#permission(name, args, context),
            stderr: (data) => {
              this.#stderr = (this.#stderr + data).slice(-4000);
            },
          },
          id === undefined ? { sessionId } : { resume: id },
        ),
      });
      if (this.#closed) {
        input.close();
        query.close();
        throw new EngineRefusal('engine-unavailable', 'Claude Code is closing');
      }
      let exited!: (detail: string) => void;
      const open: OpenQuery = {
        query,
        input,
        sessionId,
        resumed: id !== undefined,
        exited: new Promise((resolve) => (exited = resolve)),
      };
      this.#current = open;
      void this.#pump(open, exited);
      if (id !== undefined) {
        const detail = await Promise.race([
          query.accountInfo().then(
            () => undefined,
            (error: unknown) => (error instanceof Error ? error.message : String(error)),
          ),
          open.exited,
        ]);
        if (detail !== undefined && SESSION_GONE.test(`${detail}\n${this.#stderr}`)) {
          this.#resumeLost = true;
          this.#current = undefined;
          this.#exited = undefined;
          input.close();
          query.close();
          return attempt(undefined);
        }
      }
      return open;
    };
    return attempt(resume);
  }

  async #pump(open: OpenQuery, exited: (detail: string) => void): Promise<void> {
    let detail = 'Claude Code exited';
    try {
      for await (const message of open.query) {
        if (this.#current !== open) continue;
        this.#receive(record(message));
      }
    } catch (error) {
      detail = error instanceof Error ? error.message : String(error);
    }
    const stderr = this.#stderr.trim();
    if (stderr !== '' && !detail.includes(stderr)) detail = `${detail}: ${stderr.slice(-1000)}`;
    exited(detail);
    if (this.#current !== open) return;
    this.#exited = detail;
    for (const answer of [...this.#approvals.values()]) answer('decline');
    const turn = this.#turn;
    this.#turn = undefined;
    turn?.resolve(
      turn.stopping === true ? { status: 'interrupted' } : { status: 'failed', message: detail },
    );
  }

  #emit(event: EngineEvent): void {
    this.#turn?.options.onEvent(event);
  }

  #permission(
    name: string,
    input: Record<string, unknown>,
    context: ClaudePermissionContext,
  ): Promise<ClaudePermission> {
    if (name.startsWith(GATEWAY_PREFIX))
      return Promise.resolve(
        context.agentID === undefined
          ? { behavior: 'allow', updatedInput: input }
          : { behavior: 'deny', message: SUBAGENT_GATEWAY_REFUSAL },
      );
    if (this.#options.workspaceMode === 'read-only' && !READ_ONLY_TOOLS.includes(name))
      return Promise.resolve({ behavior: 'deny', message: 'Workspace access is read-only.' });
    const approvalId = context.toolUseID || randomUUID();
    if (this.#turn === undefined || context.signal.aborted)
      return Promise.resolve({ behavior: 'deny', message: DENIED });
    if (this.#options.workspaceMode === 'danger-full-access')
      return Promise.resolve({ behavior: 'allow', updatedInput: input });
    return new Promise((resolve) => {
      const answer = (decision: EngineApprovalDecision) => {
        this.#approvals.delete(approvalId);
        const updatedInput =
          this.#options.cli?.broker && context.agentID === undefined
            ? claudeCliShellInput(name, input, context.toolUseID)
            : input;
        resolve(
          decision === 'accept'
            ? { behavior: 'allow', updatedInput }
            : { behavior: 'deny', message: DENIED },
        );
      };
      this.#approvals.set(approvalId, answer);
      context.signal.addEventListener('abort', () => answer('decline'), { once: true });
      this.#emit({
        kind: 'approval',
        approvalId,
        ...(context.toolUseID ? { callId: context.toolUseID } : {}),
        tool: claudeToolName(name),
        input,
        summary:
          context.title ||
          context.description ||
          `${claudeToolName(name)} ${JSON.stringify(input).slice(0, 400)}`,
      });
    });
  }

  #refuse(failure: string): void {
    const turn = this.#turn;
    if (turn === undefined) return;
    turn.failure ??= failure;
    this.#current?.query.interrupt().catch(() => this.close());
  }

  #receive(message: Json): void {
    switch (message['type']) {
      case 'system': {
        if (message['subtype'] === 'task_notification') {
          this.#taskSettled(message);
          return;
        }
        if (message['subtype'] !== 'init') return;
        const model = text(message['model']);
        if (model !== '') this.#model = model;
        const keySource = text(message['apiKeySource']);
        if (keySource !== '' && keySource !== 'none') {
          this.#metered = `Claude Code is signed in with an API key (${keySource})`;
          this.#refuse(`${this.#metered}, which bills per use`);
        }
        const version = text(message['claude_code_version']);
        if (version !== '' && olderThan(version, CLAUDE_MIN_VERSION)) {
          this.#outdated = `Claude Code ${version} is too old for DeepSeekBot. Update it to ${CLAUDE_MIN_VERSION} or newer`;
          this.#refuse(this.#outdated);
        }
        return;
      }
      case 'assistant':
        this.#assistant(message);
        return;
      case 'user':
        this.#toolResults(message);
        return;
      case 'rate_limit_event':
        this.#emit(claudeRateLimit(message['rate_limit_info']));
        return;
      case 'result':
        this.#result(message);
        return;
      default:
        return;
    }
  }

  #assistant(message: Json): void {
    if (this.#turn === undefined) return;
    const parent = text(message['parent_tool_use_id']);
    if (parent === '') {
      const error = text(message['error']);
      if (error !== '') this.#turn.failure ??= `Claude Code reported ${error}`;
    }
    const content = record(message['message'])['content'];
    for (const raw of Array.isArray(content) ? content : []) {
      const block = record(raw);
      switch (block['type']) {
        case 'thinking': {
          const value = text(block['thinking']);
          if (value) this.#step(parent, { kind: 'reasoning', text: value });
          break;
        }
        case 'text': {
          const value = text(block['text']);
          if (value) this.#step(parent, { kind: 'text', text: value });
          break;
        }
        case 'tool_use': {
          const callId = text(block['id']);
          const name = claudeToolName(text(block['name']));
          const input = record(block['input']);
          this.#step(parent, {
            kind: 'tool-call',
            callId,
            name,
            arguments: JSON.stringify(input),
          });
          if (SUBAGENT_TOOLS.has(name) && callId !== '') this.#subagentStarted(callId, input);
          break;
        }
        default:
          break;
      }
    }
  }

  #toolResults(message: Json): void {
    const parent = text(message['parent_tool_use_id']);
    const content = record(message['message'])['content'];
    for (const raw of Array.isArray(content) ? content : []) {
      const block = record(raw);
      if (block['type'] !== 'tool_result') continue;
      const callId = text(block['tool_use_id']);
      const result = resultText(block['content']);
      const isError = block['is_error'] === true;
      this.#step(parent, {
        kind: 'tool-result',
        callId,
        text: result,
        isError,
      });
      const subagent = this.#subagents.get(callId);
      if (subagent !== undefined && !isError && asyncLaunch(message, result))
        subagent.background = true;
      if (subagent !== undefined && (!subagent.background || isError))
        this.#subagentEnded(
          callId,
          isError ? { status: 'failed', message: result || 'The Subagent failed' } : undefined,
          result,
        );
    }
  }

  #step(parent: string, step: EngineSubagentStep): void {
    if (parent === '') this.#emit(step);
    else if (this.#retiredSubagents.has(parent)) return;
    else this.#emit({ kind: 'subagent-step', subagentId: parent, step });
  }

  #subagentStarted(callId: string, input: Json): void {
    if (this.#subagents.has(callId)) return;
    this.#subagents.set(callId, {
      background: input['run_in_background'] === true,
    });
    const prompt = text(input['prompt']);
    this.#emit({
      kind: 'subagent-start',
      subagentId: callId,
      title: text(input['description']) || text(input['subagent_type']) || 'Subagent',
      ...(prompt === '' ? {} : { prompt }),
    });
  }

  #subagentEnded(callId: string, failure: EngineTurnEnd | undefined, result?: string): void {
    if (!this.#subagents.delete(callId)) return;
    this.#retiredSubagents.add(callId);
    this.#emit({
      kind: 'subagent-end',
      subagentId: callId,
      end: failure ?? { status: 'completed' },
      ...(result === undefined || failure !== undefined ? {} : { result }),
    });
  }

  #taskSettled(message: Json): void {
    const callId = text(message['tool_use_id']);
    if (callId === '' || !this.#subagents.has(callId)) return;
    const status = message['status'];
    const summary = text(message['summary']);
    this.#subagentEnded(
      callId,
      status === 'failed'
        ? { status: 'failed', message: summary || 'The Subagent failed' }
        : status === 'stopped'
          ? { status: 'interrupted' }
          : undefined,
      summary,
    );
  }

  #result(message: Json): void {
    const turn = this.#turn;
    if (turn === undefined) return;
    for (const callId of this.#subagents.keys()) this.#retiredSubagents.add(callId);
    this.#subagents.clear();
    this.#turn = undefined;
    if (turn.failure !== undefined) {
      turn.resolve({ status: 'failed', message: turn.failure });
      return;
    }
    if (turn.stopping === true) {
      turn.resolve({ status: 'interrupted' });
      return;
    }
    if (message['subtype'] === 'success' && message['is_error'] !== true) {
      turn.resolve({ status: 'completed' });
      return;
    }
    const errors = Array.isArray(message['errors'])
      ? message['errors'].filter((entry) => typeof entry === 'string')
      : [];
    turn.resolve({
      status: 'failed',
      message:
        text(message['result']) ||
        errors.join('\n') ||
        `Claude Code turn ended with ${text(message['subtype']) || 'an error'}`,
    });
  }
}
