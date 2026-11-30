import { expect, it } from 'vitest';
import { MessagingError } from '../src/kernel/messaging-error.js';
import {
  connectorOriginStatus,
  connectorRequestStatusFeedback,
} from '../src/workspaces/connector-request-status.js';
import type { TrackedCall } from '../src/workspaces/tool-approval-types.js';

it.each([
  { kind: 'sent', code: 'failed', expected: 'could not notify' },
  { kind: 'denied', code: 'unknown-outcome', expected: 'Delivery is unconfirmed' },
] as const)(
  'allows the Bot to report $kind when delivery is $code',
  async ({ kind, code, expected }) => {
    const tracked: Pick<TrackedCall, 'connectorStatus'> = {};
    const delivery = Promise.reject(new MessagingError(code));
    connectorOriginStatus(
      tracked,
      {
        kind: 'turn',
        channelId: 'fixture',
        replyToOrigin: () => delivery,
      },
      'card',
      undefined,
    )(kind);
    await delivery.catch(() => {});
    const status = tracked.connectorStatus;
    if (status === undefined) throw new Error('Missing connector status');
    const feedback = connectorRequestStatusFeedback(status);
    expect(feedback).toContain(expected);
    expect(feedback).toContain('You can tell the originating conversation.');
    expect(feedback).not.toContain('Do not repeat');
  },
);
