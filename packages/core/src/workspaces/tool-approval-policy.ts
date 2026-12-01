import { randomUUID } from 'node:crypto';
import type { ShellPrefixApproval } from '@botharness/host-protocol/wire';
import type { ChannelStore } from '../channels/store.js';
import type { HumanContext } from '../humans/context.js';
import type { ApprovalAuthority } from '../team/approval-contract.js';
import { requiresHumanDecision } from './approval-templates.js';
import { decideToolApproval } from './tool-effects.js';
import {
  checkShellPrefixPatterns,
  MAX_SHELL_PREFIX_PATTERNS,
  shellApprovalInput,
  shellPrefixScope,
} from './shell-approval-prefix.js';
import type { ToolApprovalRuleStore, ToolRuleKind } from './tool-approval-rules.js';
import type { Pending, ToolApprovalDecision, TrackedCall } from './tool-approval-types.js';

export type ToolApprovalPolicyOptions = {
  fullAccess?: boolean;
  standingRule?: 'none' | 'ordinary' | 'explicit' | 'connector';
  reviewer?: boolean;
  connectorRule?: boolean;
};

export function toolApprovalPolicy(
  tracked: TrackedCall,
  options: ToolApprovalPolicyOptions,
  templateInUse?: (name: string) => boolean,
) {
  return decideToolApproval(tracked.effects, {
    stage: 'request',
    legacyProtected: requiresHumanDecision(tracked.toolName + ' ' + tracked.input, templateInUse),
    explicitApproval: tracked.requireExplicitApproval === true,
    eachUse: tracked.externalDecision === 'each-use',
    device: tracked.device !== undefined,
    fullAccess: options.fullAccess === true,
    standingRule: options.standingRule ?? 'none',
    reviewer: options.reviewer === true,
    rememberable:
      tracked.connectorActions === undefined
        ? tracked.rememberable === true
        : options.connectorRule === true,
    connector: tracked.connectorActions !== undefined,
    delegated: tracked.delegated === true,
  });
}

export async function commitShellPrefixDecision({
  human,
  pending,
  tracked,
  action,
  rules,
  channels,
  approvals,
  stillPending,
}: {
  human: HumanContext;
  pending: Pending;
  tracked: TrackedCall;
  action: ShellPrefixApproval;
  rules: Pick<ToolApprovalRuleStore, 'preparePrefixes'>;
  channels: Pick<ChannelStore, 'appendMessageOnce'>;
  approvals: ApprovalAuthority | undefined;
  stillPending(): boolean;
}): Promise<boolean> {
  const { botSlug, channelId } = pending;
  const { messageId } = pending.notice;
  const args = shellApprovalInput(tracked.toolName, tracked.input);
  const scopeKey = shellPrefixScope(tracked.scopeKey, tracked.cwd, args);
  if (
    !args ||
    !scopeKey ||
    action.patterns.length < 1 ||
    action.patterns.length > MAX_SHELL_PREFIX_PATTERNS ||
    checkShellPrefixPatterns(args.command, action.patterns)
  )
    return false;
  const prepared = rules.preparePrefixes({
    botSlug,
    role: tracked.role,
    scopeKey,
    toolName: tracked.toolName,
    patterns: action.patterns,
  });
  const authorized = () => {
    try {
      approvals?.requireRequest(human, channelId, messageId);
      return true;
    } catch {
      return false;
    }
  };
  const result = await channels.appendMessageOnce(
    human,
    channelId,
    {
      id: randomUUID(),
      at: new Date().toISOString(),
      author: { kind: 'human' },
      body: '已保存 Shell 命令前缀规则并批准这一次调用',
      replyTo: messageId,
      toolApprovalDecision: {
        requestMessageId: messageId,
        decidedBy: approvals?.decider(human) ?? { humanId: human.humanId },
        outcome: 'allowed-always-prefix',
      },
    },
    undefined,
    undefined,
    (connection) => {
      if (
        !connection ||
        pending.signal?.aborted ||
        Date.parse(pending.notice.expiresAt) <= Date.now() ||
        !authorized() ||
        !stillPending()
      )
        return false;
      prepared.commit(connection);
      return true;
    },
  );
  if (result.status !== 'appended') return false;
  tracked.authorized = authorized;
  tracked.humanReviewed = true;
  pending.notice.savedPrefixRuleIds = prepared.rules.map((rule) => rule.id);
  return true;
}

type SavedOutcome = Exclude<ToolApprovalDecision['outcome'], 'allowed-always-prefix'>;

export function decidedRuleKind(
  outcome: SavedOutcome,
  eachUse: boolean,
  secretCli: boolean,
): Exclude<ToolRuleKind, 'prefix'> | undefined {
  if (eachUse) return undefined;
  if (outcome === 'allowed-always-tool') return secretCli ? 'secret-cli' : 'tool';
  if (outcome === 'allowed-always-exact') return secretCli ? 'secret-cli' : 'exact';
  return outcome === 'allowed-always-all' ? 'all-opaque' : undefined;
}

export function toolDecisionBody(
  outcome: SavedOutcome,
  kind: Exclude<ToolRuleKind, 'prefix'> | undefined,
  remember: boolean,
): string {
  if (outcome === 'rejected') return '已拒绝这一次工具调用';
  if (remember) return '已批准并记住这个服务';
  if (kind === undefined) return '已批准这一次工具调用';
  if (kind === 'tool') return '已始终允许此工具并批准这一次调用';
  return kind === 'secret-cli'
    ? '已总是允许此类命令并批准这一次调用'
    : '已保存自动批准规则并批准这一次调用';
}
