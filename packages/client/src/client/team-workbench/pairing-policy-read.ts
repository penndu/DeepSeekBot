import type { MessagingConnection } from '@botharness/host-protocol/messaging-connections';
import { readMessagingConnections, readMessagingSnapshot } from '@botharness/host-client/messaging';
import { bridgeHost, type BridgeCall } from '../bridge.js';
import { connectedBots, type PairingPolicyState } from './overview-model.js';

export interface PairingPolicies {
  readonly connections: readonly MessagingConnection[];
  readonly policies: readonly PairingPolicyState[];
  readonly unread: readonly string[];
}

type SnapshotPolicy = PairingPolicyState | undefined;

export function keepKnownPolicies<Read extends PairingPolicies>(
  previous: PairingPolicies | undefined,
  next: Read,
): Read {
  const known = (previous?.policies ?? []).filter((policy) => next.unread.includes(policy.botSlug));
  return {
    ...next,
    policies: [...next.policies, ...known],
    unread: next.unread.filter((slug) => !known.some((policy) => policy.botSlug === slug)),
  };
}

export async function readPairingPolicies(
  call: BridgeCall,
  signal?: AbortSignal,
): Promise<PairingPolicies> {
  const host = bridgeHost(call, signal);
  const saved = await readMessagingConnections(host, 'saved');
  const slugs = connectedBots({ connections: saved.bindings });
  const reads = await Promise.all(
    slugs.map((botSlug) =>
      readMessagingSnapshot(host, botSlug, 'saved').then(
        ({ senderPolicy }): SnapshotPolicy => ({
          botSlug,
          restricted: senderPolicy?.restricted === true,
          revision: senderPolicy?.revision ?? 0,
          defaultRoleId: senderPolicy?.defaultRoleId,
        }),
        (): SnapshotPolicy => undefined,
      ),
    ),
  );
  return {
    connections: saved.bindings,
    policies: reads.filter((policy) => policy !== undefined),
    unread: slugs.filter((_slug, index) => reads[index] === undefined),
  };
}
