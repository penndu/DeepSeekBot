import type { HostCarrier } from '@botharness/host-protocol/carrier';
import type { HostClientOptions } from './client-contract';
import { createDirectRetryHistory, createEncryptedTransport } from './encrypted-carrier';

interface HostTransportOwner extends ReturnType<typeof createEncryptedTransport> {
  reads: AbortController;
  requests: number;
}

export function createHostTransport(options: HostClientOptions) {
  const directRetryHistory = createDirectRetryHistory();
  const open = (live: boolean): HostTransportOwner => ({
    ...createEncryptedTransport({
      raw: options.carrier,
      direct: live && options.direct === true,
      directRetryHistory,
      canOpenDirect: () => draining.size === 0,
      ...(options.member ? { trustedHttpsOrigins: options.routes } : {}),
      hostId: options.hostId ?? '',
      credential: options.credential,
      ...(options.encryption === undefined ? {} : { encryption: options.encryption }),
    }),
    reads: new AbortController(),
    requests: 0,
  });
  const draining = new Set<HostTransportOwner>();
  let current = open(false);
  let stopped = false;
  const retire = (owner: HostTransportOwner) => {
    owner.reads.abort();
    owner.direct?.retire();
    if (owner.requests === 0) owner.carrier.close?.();
    else draining.add(owner);
  };
  const carrier: HostCarrier = {
    async request(url, init) {
      if (!stopped) return current.carrier.request(url, init);
      const owner = open(false);
      try {
        return await owner.carrier.request(url, init);
      } finally {
        owner.carrier.close?.();
      }
    },
    openSocket: (url, events, headers) => current.carrier.openSocket(url, events, headers),
  };
  return {
    carrier,
    get current() {
      return current;
    },
    start() {
      if (stopped || options.direct === true) {
        const previous = current;
        current = open(true);
        retire(previous);
      }
      stopped = false;
    },
    close() {
      stopped = true;
      current.reads.abort();
      current.carrier.close?.();
      for (const owner of draining) owner.carrier.close?.();
      draining.clear();
    },
    drained(owner: HostTransportOwner) {
      if (!draining.delete(owner)) return;
      owner.carrier.close?.();
      if (draining.size === 0 && !stopped) current.direct?.resume();
    },
    replace() {
      const previous = current;
      current = open(true);
      retire(previous);
    },
  };
}
