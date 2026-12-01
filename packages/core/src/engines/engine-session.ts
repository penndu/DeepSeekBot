import {
  engineEffortName,
  type EngineId,
  type EngineModelView,
  type EngineQuotaSnapshot,
  type EngineQuotaWindow,
  type RoutingGroupEngineMember,
} from '@botharness/host-protocol/subscription-engine';
import { prependShellPath } from '../kernel/shell-path.js';

export {
  ENGINE_DEFINITIONS,
  ENGINE_IDS,
  isEngineId,
  type EngineId,
} from '@botharness/host-protocol/subscription-engine';

export type EngineAccount =
  | { kind: 'subscription'; engine: EngineId; plan: string; email?: string }
  | { kind: 'metered'; engine: EngineId; detail: string }
  | { kind: 'signed-out'; engine: EngineId };

export interface EngineEffort {
  id: string;
  name: string;
}

export interface EngineModel extends EngineModelView {
  description?: string;
}

export function findEngineModel(models: readonly EngineModel[], id: string | undefined) {
  return id === undefined
    ? (models.find((entry) => entry.isDefault) ?? models[0])
    : (models.find((entry) => entry.id === id) ??
        models.find((entry) => entry.resolvedModel === id));
}

export interface EngineChoice {
  accountId?: string;
  model?: string;
  effort?: string;
}

export function routingGroupEngineChoice(
  target: RoutingGroupEngineMember,
  sharedEffort: string | undefined,
  models: readonly EngineModel[],
): EngineChoice {
  const offered = findEngineModel(models, target.model);
  const inherited = offered?.efforts.find((effort) => effort.id === sharedEffort)?.id;
  const effort = target.reasoningEffort ?? inherited;
  return {
    ...(target.accountId === undefined ? {} : { accountId: target.accountId }),
    ...(target.model === undefined ? {} : { model: target.model }),
    ...(effort === undefined ? {} : { effort }),
  };
}

export type EngineWorkspaceMode = 'read-only' | 'workspace-write' | 'danger-full-access';

export function requireOfferedEngineChoice(
  engine: EngineId,
  choice: EngineChoice,
  models: readonly EngineModel[],
): void {
  if (choice.model === undefined && choice.effort === undefined) return;
  const picked = findEngineModel(models, choice.model);
  if (picked === undefined)
    throw new EngineRefusal(
      'unknown-model',
      `${choice.model ?? 'The default model'} is not offered by this ${engine} subscription. List them with deepseekbot engine models ${engine}`,
    );
  if (choice.effort !== undefined && !picked.efforts.some((option) => option.id === choice.effort))
    throw new EngineRefusal(
      'unknown-effort',
      picked.efforts.length === 0
        ? `${picked.id} takes no effort level`
        : `${picked.id} takes effort ${picked.efforts.map((option) => option.id).join(', ')}`,
    );
}

export function engineEffort(id: string): EngineEffort {
  return { id, name: engineEffortName(id) };
}

export type EngineSubagentStep =
  | { kind: 'reasoning'; text: string }
  | { kind: 'text'; text: string }
  | { kind: 'tool-call'; callId: string; name: string; arguments: string }
  | { kind: 'tool-result'; callId: string; text: string; isError: boolean };

export type EngineEvent =
  | EngineSubagentStep
  | { kind: 'subagent-start'; subagentId: string; title: string; prompt?: string }
  | { kind: 'subagent-step'; subagentId: string; step: EngineSubagentStep }
  | {
      kind: 'subagent-end';
      subagentId: string;
      end: EngineTurnEnd;
      result?: string;
    }
  | {
      kind: 'approval';
      approvalId: string;
      callId?: string;
      tool: string;
      summary: string;
      input: Record<string, unknown>;
    }
  | {
      kind: 'rate-limit';
      windows?: EngineQuotaSnapshot['windows'];
      unclassified?: EngineQuotaWindow;
      limited: boolean;
      resetsAt?: string;
      retryMessage?: string;
    };

export type EngineGatewayCaller = 'main' | 'subagent' | 'unknown';

export const SUBAGENT_GATEWAY_REFUSAL =
  'refused: subagent-not-bot. Only the main agent acts as the Bot. Return your findings to it instead.';

export type EngineTurnEnd =
  | { status: 'completed' }
  | { status: 'interrupted' }
  | { status: 'failed'; message: string };

export type EngineApprovalDecision = 'accept' | 'decline';

export interface EngineGatewayEndpoint {
  url: string;
  token: string;
}

export interface EngineCliEnvironment {
  directory: string;
  broker?: { endpoint: string; token: string };
}

export interface EngineStartOptions {
  cwd: string;
  instructions: string;
  contextSeed?(): string | undefined;
  gateway: EngineGatewayEndpoint;
}

export interface EngineSendOptions {
  onEvent(event: EngineEvent): void;
  onInputAccepted?(): void;
  signal?: AbortSignal;
  verbatimInput?: boolean;
}

export interface EngineSession {
  readonly engine: EngineId;
  readonly ended: boolean;
  readonly model?: string | undefined;
  readonly reasoningEffort?: string | undefined;
  account(): Promise<EngineAccount>;
  start(resume?: string): Promise<string>;
  gatewayCaller?(
    name: string,
    args: Record<string, unknown>,
    signal: AbortSignal,
  ): Promise<EngineGatewayCaller>;
  send(input: string, options: EngineSendOptions): Promise<EngineTurnEnd>;
  steer?(input: string): Promise<boolean>;
  answer(approvalId: string, decision: EngineApprovalDecision): void;
  models(): Promise<EngineModel[]>;
  close(): Promise<void>;
}

export interface EngineQuota extends EngineQuotaSnapshot {
  unclassified?: EngineQuotaWindow;
  email?: string;
}

export class EngineLimitError extends Error {
  readonly code = 'ENGINE_LIMIT';
  constructor(
    readonly engine: EngineId,
    readonly account: string,
    readonly until: string,
    readonly inputRecorded = false,
  ) {
    super(`ENGINE_LIMIT: the ${engine} subscription (${account}) is used up until ${until}`);
    this.name = 'EngineLimitError';
  }

  get rests(): Array<{ provider: string; model: string; until: string; reason: 'quota' }> {
    return [{ provider: this.engine, model: this.account, until: this.until, reason: 'quota' }];
  }
}

export class EngineRefusal extends Error {
  constructor(
    readonly code:
      | 'engine-account-not-found'
      | 'engine-account-conflict'
      | 'engine-account-in-use'
      | 'engine-account-busy'
      | 'engine-login-not-pending'
      | 'engine-code-not-requested'
      | 'engine-code-delivery-failed'
      | 'invalid-input'
      | 'engine-unavailable'
      | 'engine-not-installed'
      | 'engine-signed-out'
      | 'engine-not-subscription'
      | 'engine-thread-gone'
      | 'engine-member-unisolated'
      | 'engine-recovery-unavailable'
      | 'engine-failed'
      | 'unknown-engine'
      | 'engine-account-write-failed'
      | 'unknown-model'
      | 'unknown-effort',
    message: string,
    readonly references?: readonly string[],
  ) {
    super(message);
    this.name = 'EngineRefusal';
  }
}

export class MemberEnginePolicyRefusal extends EngineRefusal {
  constructor(readonly interrupted = false) {
    super(
      'engine-member-unisolated',
      'The Host Owner must enable Allow member Bots on subscription engines (unisolated).',
    );
  }
}

export function unavailableRoutingEngine(error: unknown): boolean {
  if (error instanceof MemberEnginePolicyRefusal) return !error.interrupted;
  return (
    error instanceof EngineRefusal &&
    [
      'engine-not-installed',
      'engine-account-not-found',
      'engine-signed-out',
      'engine-not-subscription',
      'unknown-model',
      'unknown-effort',
    ].includes(error.code)
  );
}

const PASSED_VARIABLES = new Set([
  'path',
  'pathext',
  'home',
  'user',
  'username',
  'logname',
  'shell',
  'lang',
  'language',
  'term',
  'tz',
  'tmpdir',
  'temp',
  'tmp',
  'systemroot',
  'systemdrive',
  'windir',
  'comspec',
  'userprofile',
  'appdata',
  'localappdata',
  'programdata',
  'programfiles',
  'programfiles(x86)',
  'homedrive',
  'homepath',
  'http_proxy',
  'https_proxy',
  'all_proxy',
  'no_proxy',
  'ssl_cert_file',
  'ssl_cert_dir',
  'node_extra_ca_certs',
  '__cf_user_text_encoding',
]);

function passes(key: string): boolean {
  const name = key.toLowerCase();
  return PASSED_VARIABLES.has(name) || name.startsWith('lc_') || name.startsWith('xdg_');
}

export function engineEnvironment(
  env: Readonly<Record<string, string | undefined>>,
  extra: Readonly<Record<string, string>>,
  cli?: EngineCliEnvironment,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(env))
    if (value !== undefined && passes(key)) out[key] = value;
  if (cli !== undefined) {
    const windows = process.platform === 'win32';
    const pathKeys = Object.keys(out)
      .filter((key) => (windows ? key.toLowerCase() === 'path' : key === 'PATH'))
      .sort();
    const inherited = out[pathKeys[0] ?? 'PATH'];
    for (const key of pathKeys) delete out[key];
    out['PATH'] = prependShellPath(cli.directory, inherited || undefined);
    if (cli.broker !== undefined) {
      out['DEEPSEEKBOT_AGENT_ENDPOINT'] = cli.broker.endpoint;
      out['DEEPSEEKBOT_AGENT_LEASE'] = cli.broker.token;
    }
  }
  return { ...out, ...extra };
}
