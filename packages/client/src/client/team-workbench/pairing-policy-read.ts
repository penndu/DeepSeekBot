import type { MessagingConnection } from '@botharness/host-protocol/messaging-connections';
import { readMessagingConnections, readMessagingSnapshot } from '@botharness/host-client/messaging';
import { bridgeHost, type BridgeCall } from '../bridge.js';
import { connectedBots, type PairingPolicyState } from './overview-model.js';

export interface PairingPolicies {
  readonly connections: readonly MessagingConnection[];
  readonly policies: readonly PairingPolicyState[];
}

export async function readPairingPolicies(
  call: BridgeCall,
  signal?: AbortSignal,
): Promise<PairingPolicies> {
  const host = bridgeHost(call, signal);
  const saved = await readMessagingConnections(host, 'saved');
  const policies = await Promise.all(
    connectedBots({ connections: saved.bindings }).map(
      async (botSlug): Promise<PairingPolicyState> => {
        const policy = (await readMessagingSnapshot(host, botSlug, 'saved')).senderPolicy;
        return {
          botSlug,
          restricted: policy?.restricted === true,
          revision: policy?.revision ?? 0,
          defaultRoleId: policy?.defaultRoleId,
        };
      },
    ),
  );
  return { connections: saved.bindings, policies };
}
