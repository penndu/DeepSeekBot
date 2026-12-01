import type { HostCarrier } from '@botharness/host-protocol/carrier';
import type { HostClientOptions } from './client-contract';
import { encryptedCarrier } from './encrypted-carrier';

export function createHostTransport(options: HostClientOptions) {
  const open = () => ({
    carrier: encryptedCarrier({
      raw: options.carrier,
      ...(options.member ? { trustedHttpsOrigins: options.routes } : {}),
      hostId: options.hostId ?? '',
      credential: options.credential,
      ...(options.encryption === undefined ? {} : { encryption: options.encryption }),
    }),
    reads: new AbortController(),
    requests: 0,
  });
  let current = open();
  const carrier: HostCarrier = {
    request: (url, init) => current.carrier.request(url, init),
    openSocket: (url, events, headers) => current.carrier.openSocket(url, events, headers),
  };
  return {
    carrier,
    get current() {
      return current;
    },
    replace() {
      current.reads.abort();
      current = open();
    },
  };
}
