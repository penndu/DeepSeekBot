import { MessagingError } from '../kernel/messaging-error.js';
import type { ToolApprovalOrigin, TrackedCall } from './tool-approval-types.js';

export function connectorCardFields(tracked: TrackedCall, origin: ToolApprovalOrigin | undefined) {
  return {
    ...(tracked.connectorRequest && { connectorRequest: tracked.connectorRequest }),
    ...(origin?.connectorRequestOrigin && {
      connectorRequestOrigin: origin.connectorRequestOrigin,
    }),
  };
}

const statusText = {
  sent: 'I sent the access request to the Owner.',
  denied: 'The Owner declined. I can’t access the account.',
};

export interface ConnectorRequestStatus {
  kind: keyof typeof statusText;
  delivery: 'queued' | 'delivered' | 'failed' | 'unconfirmed';
  earlier?: ConnectorRequestStatus;
}

export function connectorRequestStatusFeedback(status: ConnectorRequestStatus): string {
  const earlier =
    status.earlier?.delivery === 'failed'
      ? 'The Host could not notify the originating conversation about the access request. '
      : '';
  const subject = status.kind === 'denied' ? 'the refusal' : 'the access request';
  const report = {
    queued: `The Host queued a notice about ${subject} for the originating conversation.`,
    delivered: `The Host already notified the originating conversation about ${subject}.`,
    failed: `The Host could not notify the originating conversation about ${subject}.`,
    unconfirmed: `The Host attempted to notify the originating conversation about ${subject}. Delivery is unconfirmed.`,
  }[status.delivery];
  if (status.kind === 'denied' && status.delivery === 'queued')
    return (
      earlier +
      report +
      ' It is not delivered yet and may fail. If the conversation was not told, you can tell it.'
    );
  return (
    earlier +
    report +
    (status.delivery === 'failed' || (status.kind === 'denied' && status.delivery === 'unconfirmed')
      ? ' You can tell the originating conversation.'
      : ' Do not repeat that status.')
  );
}

function unconfirmed(error: unknown): boolean {
  return (
    error instanceof MessagingError &&
    ['pending', 'in-flight', 'unknown-outcome'].includes(error.code)
  );
}

export function connectorOriginStatus(
  tracked: Pick<TrackedCall, 'connectorStatus'>,
  origin: ToolApprovalOrigin | undefined,
  messageId: string,
  warn: ((message: string) => void) | undefined,
) {
  return (kind: ConnectorRequestStatus['kind']) => {
    try {
      const delivery = origin?.replyToOrigin?.(
        `connector-request-${messageId}-${kind}`,
        statusText[kind],
      );
      if (delivery === undefined) return;
      const status: ConnectorRequestStatus = {
        kind,
        delivery: 'queued',
        ...(tracked.connectorStatus && { earlier: tracked.connectorStatus }),
      };
      tracked.connectorStatus = status;
      void delivery.then(
        () => {
          status.delivery = 'delivered';
        },
        (error: unknown) => {
          status.delivery = unconfirmed(error) ? 'unconfirmed' : 'failed';
          warn?.('Connector request status could not be sent to the originating chat');
        },
      );
    } catch {
      warn?.('Connector request status could not be sent to the originating chat');
    }
  };
}
