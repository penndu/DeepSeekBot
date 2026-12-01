import type { ChannelMessage } from '../channels/channel.js';
import { connectorCardFields } from './connector-request-status.js';
import type { ToolApprovalRule } from './tool-approval-rules.js';
import type {
  ToolApprovalDecision,
  ToolApprovalOrigin,
  ToolApprovalRequestCard,
  TrackedCall,
} from './tool-approval-types.js';

export function toolApprovalRequestMessage(
  id: string,
  at: string,
  tracked: TrackedCall,
  allowAlways: boolean,
  origin: ToolApprovalOrigin | undefined,
  connectorRule: Pick<ToolApprovalRequestCard, 'connectorRule' | 'connectorRuleOff'> = {},
): ChannelMessage & Required<Pick<ChannelMessage, 'toolApprovalRequest'>> {
  return {
    id,
    at,
    author: { kind: 'bot', slug: tracked.botSlug },
    body: '请求批准执行 ' + tracked.toolName,
    toolApprovalRequest: {
      sessionId: tracked.sessionId,
      callId: tracked.callId,
      toolName: tracked.toolName,
      role: tracked.role,
      cwd: tracked.cwd,
      input: tracked.input,
      ...(tracked.effects === undefined ? {} : { effects: tracked.effects }),
      ...(tracked.approvalReview === undefined ? {} : { approvalReview: tracked.approvalReview }),
      externalDecision: tracked.externalDecision ?? 'operation',
      allowAlways,
      ...(tracked.botCreatePreview && { botCreatePreview: tracked.botCreatePreview }),
      ...connectorCardFields(tracked, origin),
      ...(tracked.connectorAction && { connectorAction: tracked.connectorAction }),
      ...(tracked.browserApproval && { browserApproval: tracked.browserApproval }),
      ...connectorRule,
    },
  };
}

export function toolApprovalDecisionBody(
  outcome: ToolApprovalDecision['outcome'],
  remember: boolean,
  kind: ToolApprovalRule['kind'] | undefined,
): string {
  return outcome === 'rejected'
    ? '已拒绝这一次工具调用'
    : remember
      ? '已批准并记住这个服务'
      : kind === undefined
        ? '已批准这一次工具调用'
        : kind === 'tool'
          ? '已始终允许此工具并批准这一次调用'
          : kind === 'secret-cli'
            ? '已总是允许此类命令并批准这一次调用'
            : '已保存自动批准规则并批准这一次调用';
}
