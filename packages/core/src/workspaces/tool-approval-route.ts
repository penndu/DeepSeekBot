import type { ChannelRecord } from '../channels/channel.js';
import { OWNER_HUMAN_CONTEXT, type HumanContext } from '../humans/context.js';
import { dmChannelId } from '../kernel/channel-ids.js';
import type {
  ApprovalChannels,
  Pending,
  ToolApprovalOrigin,
  ToolApprovalOriginQuery,
  TrackedCall,
} from './tool-approval-types.js';

export function approvalQuery(
  tracked: Pick<TrackedCall, 'callId' | 'sessionId' | 'toolName'>,
  hostOwner: () => HumanContext,
): ToolApprovalOriginQuery {
  return {
    sessionId: tracked.sessionId,
    callId: tracked.callId,
    ...(tracked.toolName === 'connector_request' && { connectorOwner: hostOwner() }),
  };
}

export function connectorOwnerChanged(
  pending: Pick<Pending, 'connectorOwnerId'>,
  hostOwner: () => HumanContext,
): boolean {
  return pending.connectorOwnerId !== undefined && pending.connectorOwnerId !== hostOwner().humanId;
}

export function approvalRoute(
  channels: Pick<ApprovalChannels, 'get' | 'getOrCreateDm'>,
  tracked: Pick<TrackedCall, 'botSlug' | 'origin' | 'role'>,
  directOrigin: ToolApprovalOrigin | undefined,
  lookup: ((query: ToolApprovalOriginQuery) => ToolApprovalOrigin | undefined) | undefined,
  query: ToolApprovalOriginQuery,
): { origin: ToolApprovalOrigin | undefined; channel: ChannelRecord } | undefined {
  const origin =
    directOrigin ??
    tracked.origin ??
    (tracked.role === 'orchestrator' ? lookup?.(query) : undefined);
  if (tracked.role === 'orchestrator' && lookup !== undefined && origin === undefined)
    return undefined;
  const source =
    origin === undefined
      ? (channels.get(dmChannelId(tracked.botSlug)) ??
        channels.getOrCreateDm(OWNER_HUMAN_CONTEXT, tracked.botSlug))
      : channels.get(origin.channelId);
  if (source === undefined) return undefined;
  if (
    source.type === 'group'
      ? !source.members.includes(tracked.botSlug)
      : source.botSlug !== tracked.botSlug
  )
    return undefined;
  const channel =
    query.connectorOwner === undefined
      ? source
      : channels.getOrCreateDm(query.connectorOwner, tracked.botSlug);
  return channel === undefined ? undefined : { origin, channel };
}
