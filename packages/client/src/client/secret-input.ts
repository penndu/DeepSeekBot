import { MethodRefused, type HostClient } from '@botharness/host-client/client';
import { isConnectRoute } from '@botharness/host-protocol/route';
import { BridgeCallError } from './bridge-transport.js';

export function secretInputBlocked(
  client: Pick<HostClient, 'secretInputAllowed' | 'resource'>,
): boolean {
  return client.secretInputAllowed === undefined
    ? isConnectRoute(client.resource('/').uri)
    : !client.secretInputAllowed();
}

export function secretRouteRefused(error: unknown): error is BridgeCallError | MethodRefused {
  return (
    (error instanceof BridgeCallError || error instanceof MethodRefused) &&
    error.code === 'secret-route-refused'
  );
}
