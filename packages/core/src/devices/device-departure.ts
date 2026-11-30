import type { StreamEnd } from './pairing.js';

const UNPAIR_PATH = '/botharness-device/unpair';
const REPLY_DEADLINE = 2_000;

export function createDeparture(
  streams: Map<string, { terminate(): void }>,
  requests: Map<string, () => void>,
  close: () => void,
) {
  let reply: string | undefined;
  let left: (() => void) | undefined;
  return {
    requested(id: string, path: string): void {
      if (path === UNPAIR_PATH) reply = id;
    },
    leaving: () => left !== undefined,
    begin(end: StreamEnd): Promise<void> | undefined {
      if (end !== 'unpaired' || reply === undefined || !requests.has(reply)) return;
      for (const stream of streams.values()) stream.terminate();
      streams.clear();
      for (const [id, cancel] of requests) {
        if (id === reply) continue;
        requests.delete(id);
        cancel();
      }
      setTimeout(close, REPLY_DEADLINE).unref();
      return new Promise((resolve) => {
        left = resolve;
      });
    },
    ended(): void {
      left?.();
    },
  };
}
