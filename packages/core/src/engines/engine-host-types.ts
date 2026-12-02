import type { EngineDeviceLoginProgress } from '@botharness/host-protocol/engine-device-login';
import type { TurnTarget } from '@botharness/host-protocol/turn-target';
import type { RoutingGroupEngineMember } from '@botharness/host-protocol/subscription-engine';

import type { Session } from '@deepseek-ai/dsh-session';
import type { ApprovalOutcome } from '@deepseek-ai/dsh-user-approval';

import type { BrowserAccessFacts } from '../kernel/browser-access.js';
import type { ClaudeQueryFactory } from './claude-engine.js';
import type { CodexProcessOptions, CodexTransport } from './codex-engine.js';
import type {
  EngineSessionPersistence,
  EngineSessionStore,
  OpenedEngineDshSession,
} from './engine-dsh-session.js';
import type { EngineGateway, EngineGrant } from './engine-gateway.js';
import type { ClaudeStatus, startClaudeLogin } from './claude-status.js';
import type { CodexStatus } from './codex-status.js';
import type { EngineContextRecord } from './engine-context.js';
import type { EngineQuotaView } from './engine-quota.js';
import type {
  EngineChoice,
  EngineCliEnvironment,
  EngineId,
  EngineSession,
  EngineWorkspaceMode,
} from './engine-session.js';
import type { TurnScope } from './engine-turn-scope.js';
import type { EngineCliCall } from './engine-cli-scope.js';
import type { ModelPresetEngine } from '../models/presets.js';
import type { EngineRole } from './engine-store.js';

export const ENGINE_GATEWAY_TOOLS: ReadonlySet<string> = new Set([
  'bot_send_message',
  'channel_read',
  'inbox_resolve',
  'tool_search',
  'tool_call',
  'report_to_orchestrator',
]);

export interface EngineTool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface EngineHostOptions {
  root: string;
  local: boolean;
  codexCommand?: string;
  claudeCommand?: string;
  env?: Readonly<Record<string, string | undefined>>;
  gateway: EngineGateway;
  openCli?(options: {
    engine: EngineId;
    sessionId: string;
    role: EngineRole;
    mode: EngineWorkspaceMode;
    cwd: string;
    capture(callId: string): EngineCliCall | undefined;
  }): Promise<{ env: EngineCliEnvironment; close(): Promise<void> }>;
  memberEngineBlocked?(botSlug: string): boolean;
  requireAccountGrant?(botSlug: string, accountId: string): void;
  routingGroupEffort?(botSlug: string): string | undefined;
  inheritedChoice?(botSlug: string, role: EngineRole): ModelPresetEngine | undefined;
  sessions(): EngineSessionStore | undefined;
  persistence(): EngineSessionPersistence | undefined;
  sessionIdsForBot?(botSlug: string): readonly string[];
  observeTurnTarget?(sessionId: string, turn: number, target: TurnTarget): void;
  changed?(): void;
  accountsChanged?(): void;
  observeDeviceLogin?(event: {
    attemptId: string;
    phase: EngineDeviceLoginProgress['status'];
    durationMs: number;
  }): void;
  accountUses?(id: string): readonly string[];
  observe?(botSlug: string, sessionId: string, state: EngineSessionState, role: EngineRole): void;
  claimSubagent?(claim: { sessionId: string; parentSessionId: string }): void;
  warn?(message: string, error: unknown): void;
  approve?(request: EngineApprovalRequest): Promise<ApprovalOutcome>;
  idleMs?: number;
  releaseGraceMs?: number;
  now?: () => number;
  openCodex?(options: CodexProcessOptions): CodexTransport;
  detectCodex?(options: { command: string; home: string }): Promise<CodexStatus>;
  startCodexLogin?(options: {
    command: string;
    home: string;
    signal: AbortSignal;
    onExit(): void;
  }): Promise<{ url?: string }>;
  openClaude?: ClaudeQueryFactory;
  detectClaude?(options: { command: string; home: string }): Promise<ClaudeStatus>;
  startClaudeLogin?: typeof startClaudeLogin;
}

export interface LiveEngineSession {
  botSlug: string;
  configuration: string;
  choice: EngineChoice;
  workspaceMode: EngineWorkspaceMode;
  engine: EngineSession;
  account: string;
  accountId: string;
  grant: EngineGrant;
  cli?: Awaited<ReturnType<NonNullable<EngineHostOptions['openCli']>>>;
  dsh: OpenedEngineDshSession;
  nativeId: string;
  seed: string | undefined;
  rebuilt: boolean;
  turn: TurnScope | undefined;
  stop: AbortController | undefined;
  closing: boolean;
  policyRevoked?: true;
  approvals: number;
  recover: boolean;
  accountChecked: boolean;
  running: Promise<void>;
  idleTimer?: NodeJS.Timeout | undefined;
}

export interface EngineTurnRequest {
  botSlug: string;
  role?: EngineRole;
  target?: RoutingGroupEngineMember;
  groupEffort?: string | null;
  observeTurnTarget?(turn: number, step: number, target: TurnTarget): void;
  continuingFromNativeRoute?: true;
  cwd?: string;
  sessionCwd?: string;
  workspaceMode?(): EngineWorkspaceMode;
  releaseNativeSession?(): Promise<boolean>;
  sessionId: string;
  channelId: string | undefined;
  canUseChannel?(channelId: string): boolean;
  priorReplies?(): ReadonlySet<string>;
  input: string;
  instructions: string;
  readRecoveryContext?(): readonly EngineContextRecord[] | undefined;
  tools: readonly EngineTool[];
  execute(
    name: string,
    args: Record<string, unknown>,
    signal: AbortSignal,
    context: EngineToolContext,
  ): Promise<unknown>;
  signal: AbortSignal;
}

export interface EngineTurnOutcome {
  turn?: number;
  endSeq?: number;
  text?: string;
}

export interface EngineToolApproval {
  toolName: string;
  input: Record<string, unknown>;
  reason?: string;
  device?: {
    kind: 'computer' | 'browser';
    authorizationScope?: () => string;
    browserAccess?: BrowserAccessFacts | undefined;
  };
}

export interface EngineToolContext {
  session: Session;
  readonly assignmentInputRevision?: number | undefined;
  readonly priorReplies?: ReadonlySet<string> | undefined;
  ask(request: EngineToolApproval): Promise<ApprovalOutcome>;
}

export type EngineSessionState = 'starting' | 'running' | 'waiting-approval' | 'idle';

export interface EngineApprovalRequest {
  botSlug: string;
  sessionId: string;
  session: Session;
  callId: string;
  toolName: string;
  input: Record<string, unknown>;
  reason?: string;
  device?: EngineToolApproval['device'];
  signal: AbortSignal;
}

export interface EngineSessionDescription {
  engine: EngineId;
  account?: string;
  accountId?: string;
  state: EngineSessionState;
  quota?: EngineQuotaView;
}

export type { EngineQuotaView } from './engine-quota.js';

export interface EngineStatusReport {
  displayName: string;
  accountId?: string;
  accountName?: string;
  engine: EngineId;
  available: boolean;
  reason?: 'host-not-local' | 'not-installed' | 'signed-out' | 'not-subscription' | 'login-unknown';
  installed: boolean;
  version?: string;
  login: CodexStatus['login'] | ClaudeStatus['login'];
  quota?: EngineQuotaView;
}
