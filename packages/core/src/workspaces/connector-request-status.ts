import type { ToolApprovalOrigin, TrackedCall } from './tool-approval-types.js';

export type ConnectorRequestStatus = 'sent' | 'denied';

const statusText = {
  sent: 'I sent the access request to the Owner.',
  denied: 'The Owner declined. I can’t access the account.',
} satisfies Record<ConnectorRequestStatus, string>;

export function connectorRequestOriginStatus(
  tracked: Pick<TrackedCall, 'connectorStatus'>,
  origin: ToolApprovalOrigin | undefined,
  messageId: string,
  warn: ((message: string) => void) | undefined,
) {
  return async (status: ConnectorRequestStatus) => {
    try {
      const delivery = origin?.replyToOrigin?.(
        `connector-request-${messageId}-${status}`,
        statusText[status],
      );
      if (delivery === undefined) return;
      await delivery;
      tracked.connectorStatus = status;
    } catch {
      warn?.('Connector request status could not be sent to the originating chat');
    }
  };
}
