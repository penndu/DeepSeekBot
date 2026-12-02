import type { HostClient } from '@botharness/host-client/client';
import {
  imConnectAccount,
  reconnectImConnectAccount,
} from '@botharness/host-client/im-connect-account';
import {
  connectImAccount,
  decideApproval,
  decideConnectorRequest,
  loadApproval,
  type DecisionResult,
  type RequestRef,
} from '@botharness/host-client/requests';
import type { ApprovalCardPort } from './approval-card';

export function approvalCardPort(
  client: HostClient,
  ref: RequestRef,
  { before, after }: { before?(): void; after?(): void } = {},
): ApprovalCardPort {
  const send = async (work: () => Promise<DecisionResult>) => {
    before?.();
    const result = await work();
    after?.();
    return result;
  };
  return {
    load: () => loadApproval(client, ref),
    decide: (outcome, rule) => send(() => decideApproval(client, ref, outcome, 'app', rule)),
    decideConnector: (choice) => send(() => decideConnectorRequest(client, ref, choice)),
    imConnect: {
      accounts: async () => {
        before?.();
        const result = await imConnectAccount(client, ref.channelId, ref.messageId);
        if (result.kind !== 'accounts') throw new Error('im-connect-accounts-unavailable');
        return result;
      },
      use: (id, confirmMove) => send(() => connectImAccount(client, ref, id, confirmMove)),
      reconnect: (id) => {
        before?.();
        return reconnectImConnectAccount(client, ref.channelId, ref.messageId, id);
      },
    },
  };
}
