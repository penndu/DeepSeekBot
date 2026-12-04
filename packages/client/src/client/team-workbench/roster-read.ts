import type { HostClient } from '@botharness/host-client/client';

import type { BridgeCall } from '../bridge.js';
import { hostCallClient } from '../host-call-client.js';
import { observeHumanAttention, subscribeMessagingDefaults } from '../messaging-defaults-live.js';
import { visibleInterval } from '../visible-interval.js';

const ROSTER_DELAY_MS = 25;
const ATTENTION_DELAY_MS = 1_000;
const REMOTE_SAFETY_MS = 15_000;

function followRemoteHost(client: HostClient, changed: () => void): () => void {
  let last = client.getSnapshot();
  const stops = [
    client.subscribe(() => {
      const next = client.getSnapshot();
      const reconnected =
        next.connection.status === 'connected' && last.connection.status !== 'connected';
      const moved = next.roster !== last.roster;
      last = next;
      if (reconnected || moved) changed();
    }),
    client.onResource?.(() => changed()),
    visibleInterval(changed, REMOTE_SAFETY_MS),
  ];
  return () => {
    for (const stop of stops) stop?.();
  };
}

export function followAttention(call: BridgeCall, changed: () => void): () => void {
  const client = hostCallClient(call);
  return client === undefined ? observeHumanAttention(changed) : followRemoteHost(client, changed);
}

export function followRosterRead(
  call: BridgeCall,
  read: (signal: AbortSignal) => void,
  options: { readonly pairing?: boolean } = {},
): () => void {
  let controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let due = Number.POSITIVE_INFINITY;
  const schedule = (delay: number): void => {
    const at = Date.now() + delay;
    if (at >= due) return;
    due = at;
    clearTimeout(timer);
    timer = setTimeout(() => {
      due = Number.POSITIVE_INFINITY;
      controller.abort();
      controller = new AbortController();
      read(controller.signal);
    }, delay);
  };
  read(controller.signal);
  const client = hostCallClient(call);
  const stops =
    client === undefined
      ? [subscribeMessagingDefaults(() => schedule(ROSTER_DELAY_MS))]
      : [followRemoteHost(client, () => schedule(ROSTER_DELAY_MS))];
  if (client === undefined && options.pairing === true)
    stops.push(observeHumanAttention(() => schedule(ATTENTION_DELAY_MS)));
  return () => {
    clearTimeout(timer);
    controller.abort();
    for (const stop of stops) stop();
  };
}
