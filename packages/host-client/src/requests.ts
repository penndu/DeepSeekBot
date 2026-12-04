import {
  parseBrowserApproval,
  type BrowserApproval,
} from '@botharness/host-protocol/browser-approval';
import { parseConnectorRequestOrigin } from '@botharness/host-protocol/connector-request-origin';
import type { ConnectorRequestOrigin } from '@botharness/host-protocol/wire';
import {
  parseConnectorActionSummary,
  type ConnectorActionSummary,
} from '@botharness/host-protocol/connector-action';
import {
  parseConnectorRuleOff,
  parseConnectorRuleOffer,
  type ConnectorRuleOff,
  type ConnectorRuleOffer,
} from '@botharness/host-protocol/connector-rule';
import {
  answerUserQuestion,
  decideToolApproval,
  readToolApprovalStatus,
  readUserQuestionStatus,
} from './approval-readers';
import { parseToolEffects } from '../../core/src/kernel/tool-effects-contract';
import { approvalShellCommand } from './shared/approval-diff';
import { connectorWriteApps } from './shared/connector-action';
import {
  parseConnectorRequest,
  type ConnectorRequestChoice,
  type ConnectorRequestView,
} from './shared/connector-request';
import {
  approveWorkspaceRequest,
  listHostFolders,
  loadWorkspaceOptions,
  resolveWorkspaceFolder,
  type WorkspaceGrant,
} from './bot-settings';
import type { HostClient } from './client';
import { CredentialRefused, MethodRefused, Unreachable } from './client-errors';
import type { HostCall } from './host-answer';
import { decideConnectorRequestCall } from './connectors';
import { imConnectAccount } from './im-connect-account';
import { readChannelTimeline, wireTimelineMessage } from './channel-messages';
import { recordFeature } from './telemetry/features';
import type { FeatureEntry } from './telemetry/schema';
import type {
  HumanAttentionItem,
  QuestionAnswer,
  QuestionItem,
  ShellPrefixApproval,
  TimelineMessage,
  ToolApprovalOutcome,
  ToolApprovalRequestCard,
  UserQuestionStatus,
  WireShellApprovalSuggestions,
  WireToolApprovalExecution,
} from '@botharness/host-protocol/wire';

export type RequestStatus = 'pending' | 'decided' | 'expired';
export type ApprovalStatus = RequestStatus | 'stopped';

export interface RequestRef {
  channelId: string;
  messageId: string;
  botSlug: string;
}

export interface ApprovalRequest extends RequestRef {
  effects?: ToolApprovalRequestCard['effects'];
  toolName: string;
  role: 'orchestrator' | 'assignment';
  cwd: string;
  input: string;
  allowAlways: boolean;
  status: ApprovalStatus;
  outcome?: ToolApprovalOutcome;
  expiresAt?: string;
  execution?: ApprovalExecution;
  shellSuggestions?: WireShellApprovalSuggestions;
  canDecide?: boolean;
  connectorRequest?: ConnectorRequestView;
  connectorRequestOrigin?: ConnectorRequestOrigin;
  connectorAction?: ConnectorActionSummary;
  browserApproval?: BrowserApproval;
  connectorRule?: ConnectorRuleOffer;
  connectorRuleOff?: ConnectorRuleOff;
}

export type ApprovalContent = Pick<
  ApprovalRequest,
  | 'toolName'
  | 'role'
  | 'cwd'
  | 'input'
  | 'allowAlways'
  | 'effects'
  | 'connectorRequest'
  | 'connectorRequestOrigin'
  | 'connectorAction'
  | 'browserApproval'
  | 'connectorRule'
  | 'connectorRuleOff'
>;

export function approvalContent(value: unknown): ApprovalContent | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  if (!('toolName' in value) || typeof value.toolName !== 'string' || !value.toolName.trim())
    return undefined;
  if (!('role' in value) || (value.role !== 'orchestrator' && value.role !== 'assignment'))
    return undefined;
  if (!('cwd' in value) || typeof value.cwd !== 'string') return undefined;
  if (!('input' in value) || typeof value.input !== 'string') return undefined;
  if ('allowAlways' in value && typeof value.allowAlways !== 'boolean') return undefined;
  const effects = parseToolEffects('effects' in value ? value.effects : undefined);
  const connectorRequest =
    value.toolName === 'connector_request' && 'connectorRequest' in value
      ? parseConnectorRequest(value.connectorRequest)
      : undefined;
  const connectorRequestOrigin =
    value.toolName === 'connector_request' && 'connectorRequestOrigin' in value
      ? parseConnectorRequestOrigin(value.connectorRequestOrigin)
      : undefined;
  const connectorAction =
    'connectorAction' in value ? parseConnectorActionSummary(value.connectorAction) : undefined;
  const browserApproval =
    value.toolName.startsWith('browser_') && 'browserApproval' in value
      ? parseBrowserApproval(value.browserApproval)
      : undefined;
  const connectorRule =
    connectorAction !== undefined && 'connectorRule' in value
      ? parseConnectorRuleOffer(value.connectorRule)
      : undefined;
  const connectorRuleOff =
    connectorAction !== undefined && connectorRule === undefined && 'connectorRuleOff' in value
      ? parseConnectorRuleOff(value.connectorRuleOff)
      : undefined;
  return {
    ...(connectorRequest === undefined ? {} : { connectorRequest }),
    ...(connectorRequestOrigin === undefined ? {} : { connectorRequestOrigin }),
    ...(connectorAction === undefined ? {} : { connectorAction }),
    ...(browserApproval === undefined ? {} : { browserApproval }),
    ...(connectorRule === undefined ? {} : { connectorRule }),
    ...(connectorRuleOff === undefined ? {} : { connectorRuleOff }),
    toolName: value.toolName,
    ...(effects === undefined ? {} : { effects }),
    role: value.role,
    cwd: value.cwd,
    input: value.input,
    allowAlways:
      ('allowAlways' in value && value.allowAlways === true) || connectorRule !== undefined,
  };
}

export type ApprovalExecution = WireToolApprovalExecution;

export interface QuestionRequest extends RequestRef {
  questions: QuestionItem[];
  status: RequestStatus;
}

export type DecisionResult = 'accepted' | 'decided' | 'expired';

export type ApprovalChoice = ToolApprovalOutcome;

export function requestRef(item: HumanAttentionItem): RequestRef | undefined {
  if (item.channelId === undefined || item.messageId === undefined) return undefined;
  return {
    channelId: item.channelId,
    messageId: item.messageId,
    botSlug: item.botSlug,
  };
}

const CONTEXT_AFTER = 50;

async function readRequest(
  client: HostCall,
  ref: RequestRef,
): Promise<{ request: TimelineMessage; later: TimelineMessage[] }> {
  const { page } = await readChannelTimeline(
    client,
    ref.channelId,
    { direction: 'around', around: ref.messageId, olderLimit: 0, newerLimit: CONTEXT_AFTER },
    wireTimelineMessage,
  );
  const index = page.entries.findIndex((entry) => entry.id === ref.messageId);
  if (index < 0) throw new Error('The request is no longer in this conversation.');
  return {
    request: page.entries[index]!,
    later: page.entries.slice(index + 1),
  };
}

export async function loadApproval(client: HostCall, ref: RequestRef): Promise<ApprovalRequest> {
  const [{ request, later }, { status, expiresAt, execution, shellSuggestions, approval }] =
    await Promise.all([
      readRequest(client, ref),
      readToolApprovalStatus(client, ref.channelId, ref.messageId),
    ]);
  const card =
    request.contentPurge === undefined ? approvalContent(request.toolApprovalRequest) : undefined;
  if (card === undefined || approval?.masked === true)
    throw new Error('This message is not a visible Tool approval.');
  const decision = later.find(
    (entry) => entry.toolApprovalDecision?.requestMessageId === ref.messageId,
  )?.toolApprovalDecision;
  return {
    ...ref,
    toolName: card.toolName,
    ...(card.effects === undefined ? {} : { effects: card.effects }),
    role: card.role,
    cwd: card.cwd,
    input: card.input,
    allowAlways: card.allowAlways === true,
    ...(card.connectorRequest === undefined ? {} : { connectorRequest: card.connectorRequest }),
    ...(card.connectorRequestOrigin === undefined
      ? {}
      : { connectorRequestOrigin: card.connectorRequestOrigin }),
    ...(card.connectorAction === undefined ? {} : { connectorAction: card.connectorAction }),
    ...(card.browserApproval === undefined ? {} : { browserApproval: card.browserApproval }),
    ...(card.connectorRule === undefined ? {} : { connectorRule: card.connectorRule }),
    ...(card.connectorRuleOff === undefined ? {} : { connectorRuleOff: card.connectorRuleOff }),
    ...(approval?.masked === false && approval.canDecide === false ? { canDecide: false } : {}),
    status:
      decision !== undefined
        ? 'decided'
        : status === 'pending' || status === 'stopped'
          ? status
          : 'expired',
    ...(decision === undefined ? {} : { outcome: decision.outcome }),
    ...(decision === undefined && typeof expiresAt === 'string' ? { expiresAt } : {}),
    ...(execution === undefined ? {} : { execution }),
    ...(decision === undefined && shellSuggestions !== undefined ? { shellSuggestions } : {}),
  };
}

const handled = new Set<string>();

function handledKey(ref: Pick<RequestRef, 'channelId' | 'messageId'>): string {
  return `${ref.channelId}\n${ref.messageId}`;
}

export function handledHere(ref: Pick<RequestRef, 'channelId' | 'messageId'>): boolean {
  return handled.has(handledKey(ref));
}

function markHandled(ref: RequestRef): void {
  handled.add(handledKey(ref));
}

const APPROVAL_DECISIONS: Readonly<
  Record<ApprovalChoice, 'allow_once' | 'allow_always' | 'reject'>
> = {
  'allowed-once': 'allow_once',
  'allowed-always-tool': 'allow_always',
  'allowed-always-exact': 'allow_always',
  'allowed-always-prefix': 'allow_always',
  'allowed-always-all': 'allow_always',
  rejected: 'reject',
};

export async function decideApproval(
  client: HostClient,
  ref: RequestRef,
  outcome: ApprovalChoice,
  entry: FeatureEntry = 'app',
  rule?: ShellPrefixApproval,
): Promise<DecisionResult> {
  try {
    await decideToolApproval(client, ref.channelId, ref.messageId, outcome, rule);
    markHandled(ref);
    recordFeature('activity:approval_submit', { decision: APPROVAL_DECISIONS[outcome], entry });
    return 'accepted';
  } catch (error) {
    if (!(error instanceof MethodRefused)) throw error;
    const now = await loadApproval(client, ref);
    if (now.status === 'pending') throw error;
    return now.status === 'stopped' ? 'expired' : now.status;
  }
}

export interface QuickApproval {
  allowed: boolean;
  connectorApps?: string[];
}

export async function readQuickApproval(client: HostCall, ref: RequestRef): Promise<QuickApproval> {
  const request = await loadApproval(client, ref);
  const connectorApps = connectorWriteApps(request);
  return connectorApps === undefined
    ? { allowed: request.canDecide !== false }
    : { allowed: false, connectorApps };
}

export type NotificationDecision = DecisionResult | 'review';

export async function decideFromNotification(
  client: HostClient,
  ref: RequestRef,
  outcome: ApprovalChoice,
): Promise<NotificationDecision> {
  if (outcome !== 'rejected') {
    try {
      const request = await loadApproval(client, ref);
      if (connectorWriteApps(request) !== undefined) {
        if (request.status === 'pending') return 'review';
        return request.status === 'stopped' ? 'expired' : request.status;
      }
    } catch (error) {
      if (
        error instanceof Unreachable ||
        error instanceof CredentialRefused ||
        error instanceof MethodRefused
      )
        throw error;
      return 'review';
    }
  }
  return decideApproval(client, ref, outcome, 'notification');
}

export async function decideConnectorRequest(
  client: HostClient,
  ref: RequestRef,
  choice: ConnectorRequestChoice,
  entry: FeatureEntry = 'app',
): Promise<DecisionResult> {
  try {
    await decideConnectorRequestCall(client, ref.channelId, ref.messageId, choice);
    markHandled(ref);
    recordFeature('activity:approval_submit', {
      decision: choice === 'deny' ? 'reject' : choice === 'once' ? 'allow_once' : 'allow_always',
      entry,
    });
    return 'accepted';
  } catch (error) {
    if (!(error instanceof MethodRefused)) throw error;
    const now = await loadApproval(client, ref);
    if (now.status === 'pending') throw error;
    return now.status === 'stopped' ? 'expired' : now.status;
  }
}

export async function connectImAccount(
  client: HostClient,
  ref: RequestRef,
  id: string,
  confirmMove?: true,
  entry: FeatureEntry = 'app',
): Promise<DecisionResult> {
  try {
    await imConnectAccount(
      client,
      ref.channelId,
      ref.messageId,
      confirmMove ? { id, confirmMove } : { id },
    );
    markHandled(ref);
    recordFeature('activity:approval_submit', { decision: 'allow_once', entry });
    return 'accepted';
  } catch (error) {
    if (!(error instanceof MethodRefused)) throw error;
    const now = await loadApproval(client, ref);
    if (now.status === 'pending') throw error;
    return now.status === 'stopped' ? 'expired' : now.status;
  }
}

export interface GrantRequest extends RequestRef {
  reason: string;
  status: 'pending' | 'decided';
}

export async function loadGrantRequest(client: HostClient, ref: RequestRef): Promise<GrantRequest> {
  const { request, later } = await readRequest(client, ref);
  if (
    request.grantRequest !== true ||
    (request.author !== undefined &&
      (request.author.kind !== 'bot' || request.author.slug !== ref.botSlug))
  )
    throw new Error('This message is not a folder request.');
  const decided =
    request.grantRequestResolved === true ||
    later.some((entry) => entry.grantRequestResolution?.requestMessageId === ref.messageId);
  return { ...ref, reason: request.body, status: decided ? 'decided' : 'pending' };
}

export async function decideGrantRequest(
  client: HostClient,
  ref: RequestRef,
  workspaceId: string,
): Promise<{ result: DecisionResult; grant?: WorkspaceGrant }> {
  try {
    const grant = await approveWorkspaceRequest(
      client,
      ref.botSlug,
      ref.channelId,
      ref.messageId,
      workspaceId,
    );
    markHandled(ref);
    recordFeature('activity:grant_request_submit', {});
    return { result: 'accepted', grant };
  } catch (error) {
    if (!(error instanceof MethodRefused)) throw error;
    const now = await loadGrantRequest(client, ref).catch(() => undefined);
    if (now?.status !== 'decided') throw error;
    return { result: 'decided' };
  }
}

export function grantRequestPort(client: HostClient, ref: RequestRef, after?: () => void) {
  return {
    load: () => loadGrantRequest(client, ref),
    approve: async (workspaceId: string) => {
      const { result } = await decideGrantRequest(client, ref, workspaceId);
      after?.();
      return result;
    },
    listFolders: (path?: string) => listHostFolders(client, path),
    loadWorkspaceOptions: () => loadWorkspaceOptions(client),
    resolveFolder: (path: string) => resolveWorkspaceFolder(client, path),
  };
}

function questionStatus(status: UserQuestionStatus, resolved: boolean): RequestStatus {
  if (resolved || status === 'answered' || status === 'submitted') return 'decided';
  return status === 'pending' ? 'pending' : 'expired';
}

export async function loadQuestion(client: HostClient, ref: RequestRef): Promise<QuestionRequest> {
  const [{ request, later }, { status }] = await Promise.all([
    readRequest(client, ref),
    readUserQuestionStatus(client, ref.channelId, ref.messageId),
  ]);
  const card = request.userQuestionRequest;
  if (card === undefined) throw new Error('This message is not a Human question.');
  const resolution = later.find(
    (entry) => entry.userQuestionResolution?.requestMessageId === ref.messageId,
  )?.userQuestionResolution;
  return {
    ...ref,
    questions: card.questions,
    status:
      resolution?.state === 'cancelled'
        ? 'expired'
        : questionStatus(status, resolution !== undefined),
  };
}

export async function answerQuestion(
  client: HostClient,
  ref: RequestRef,
  answer: QuestionAnswer,
  entry: 'app' | 'chat' = 'app',
): Promise<DecisionResult> {
  try {
    await answerUserQuestion(client, ref.channelId, ref.messageId, answer);
    markHandled(ref);
    recordFeature('activity:question_submit', { entry });
    return 'accepted';
  } catch (error) {
    if (!(error instanceof MethodRefused)) throw error;
    const now = await loadQuestion(client, ref);
    if (now.status === 'pending') throw error;
    return now.status;
  }
}

export async function answerInChat(
  client: HostClient,
  ref: RequestRef,
  text: string,
): Promise<boolean> {
  const request = await loadQuestion(client, ref);
  const only = request.questions.length === 1 ? request.questions[0] : undefined;
  if (request.status !== 'pending' || only === undefined) return false;
  const answer = { answers: [{ id: only.id, selected: [], custom: text }] };
  return (await answerQuestion(client, ref, answer, 'chat')) === 'accepted';
}

export interface QuestionDraft {
  selected: string[];
  custom: string;
}

export function emptyDraft(): QuestionDraft {
  return { selected: [], custom: '' };
}

export function toggleOption(
  question: QuestionItem,
  draft: QuestionDraft,
  label: string,
): QuestionDraft {
  if (question.multiSelect === true)
    return {
      ...draft,
      selected: draft.selected.includes(label)
        ? draft.selected.filter((entry) => entry !== label)
        : [...draft.selected, label],
    };
  return { selected: draft.selected[0] === label ? [] : [label], custom: '' };
}

export function typeCustom(
  question: QuestionItem,
  draft: QuestionDraft,
  text: string,
): QuestionDraft {
  return question.multiSelect === true || text.length === 0
    ? { ...draft, custom: text }
    : { selected: [], custom: text };
}

export function buildAnswer(
  questions: readonly QuestionItem[],
  drafts: Readonly<Record<string, QuestionDraft>>,
): QuestionAnswer | undefined {
  const answers = [];
  for (const question of questions) {
    const draft = drafts[question.id] ?? emptyDraft();
    const custom = draft.custom.trim();
    const offered = new Set(question.options?.map((option) => option.label) ?? []);
    const selected = draft.selected.filter((label) => offered.has(label));
    if (question.multiSelect !== true && selected.length > 0)
      answers.push({ id: question.id, selected: selected.slice(0, 1) });
    else if (selected.length === 0 && custom.length === 0) return undefined;
    else
      answers.push({
        id: question.id,
        selected,
        ...(custom.length > 0 ? { custom } : {}),
      });
  }
  return { answers };
}

const HOST_APPROVAL_SUMMARY = '请求批准执行 ';

export function approvalSummaryTool(summary: string): string | undefined {
  if (!summary.startsWith(HOST_APPROVAL_SUMMARY)) return undefined;
  const tool = summary.slice(HOST_APPROVAL_SUMMARY.length).trim();
  return tool === '' ? undefined : tool;
}

function shellWord(word: string): string {
  return /^[\w@%+=:,./-]+$/u.test(word) ? word : `'${word.replaceAll("'", `'\\''`)}'`;
}

export function secretCommand(toolName: string, input: string): string | undefined {
  if (toolName !== 'secret_cli') return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(input);
  } catch {
    return undefined;
  }
  if (typeof parsed !== 'object' || parsed === null) return undefined;
  const { program, args } = parsed as { program?: unknown; args?: unknown };
  if (typeof program !== 'string' || program.trim() === '') return undefined;
  const words = Array.isArray(args)
    ? args.filter((arg): arg is string => typeof arg === 'string')
    : [];
  return [program, ...words].map(shellWord).join(' ');
}

export function approvalCommand(toolName: string, input: string): string | undefined {
  return approvalShellCommand(toolName, input)?.command ?? secretCommand(toolName, input);
}

const PREVIEW_FIELDS = ['command', 'cmd', 'script', 'code', 'url', 'path', 'file_path'];

export function previewInput(input: string): { label: string; value: string } | undefined {
  const rows = readableInput(input);
  return (
    PREVIEW_FIELDS.map((field) => rows.find((row) => row.label === field)).find(
      (row) => row !== undefined,
    ) ?? rows[0]
  );
}

export function readableInput(input: string): { label: string; value: string }[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(input);
  } catch {
    return [{ label: '', value: input }];
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))
    return [{ label: '', value: typeof parsed === 'string' ? parsed : input }];
  return Object.entries(parsed).map(([label, value]) => ({
    label,
    value: typeof value === 'string' ? value : JSON.stringify(value, null, 2),
  }));
}
