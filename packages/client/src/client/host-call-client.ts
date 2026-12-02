import type { HostClient } from '@botharness/host-client/client';

import type { BridgeCall } from './bridge-transport.js';

const clients = new WeakMap<BridgeCall, HostClient>();

export function bindHostCallClient(call: BridgeCall, client: HostClient): void {
  clients.set(call, client);
}

export function hostCallClient(call: BridgeCall): HostClient | undefined {
  return clients.get(call);
}
