import type { MuxClientFrame, MuxServerFrame } from '@botharness/host-protocol/wire';
import { id, record } from './client-wire';

const LIVE_IDLE_MS = 5_000;
const LIVE_PROBE_MS = 1_500;

type ProbeResult = 'healthy' | 'timeout' | 'dropped';

function openProbe(
  socket: { send(frame: MuxClientFrame): void },
  streams: Map<string, { item(value: unknown): void; end(frame: MuxServerFrame): void }>,
  timeoutMs: number,
  finished: (result: ProbeResult) => void,
): () => void {
  const streamId = id();
  let pending = true;
  const cancel = () => {
    if (!pending) return false;
    pending = false;
    streams.delete(streamId);
    clearTimeout(timer);
    try {
      socket.send({ type: 'cancel', streamId });
    } catch {}
    return true;
  };
  const complete = (result: ProbeResult) => {
    if (cancel()) finished(result);
  };
  const timer = setTimeout(() => complete('timeout'), timeoutMs);
  streams.set(streamId, {
    item: (value) => {
      if (record(value)['type'] === 'baseline') complete('healthy');
    },
    end: () => complete('dropped'),
  });
  try {
    socket.send({
      type: 'open',
      streamId,
      endpoint: 'botharness/followRoster',
      payload: { args: {} },
    });
  } catch {
    queueMicrotask(() => complete('dropped'));
  }
  return cancel;
}

export function watchLiveRoute(options: {
  socket: Parameters<typeof openProbe>[0];
  streams: Parameters<typeof openProbe>[1];
  timeoutMs: number;
  watchIdle: boolean;
  lost(reason: Exclude<ProbeResult, 'healthy'>): void;
}) {
  let lastFrameAt = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cancel: (() => void) | undefined;
  let afterCheck: (() => void) | undefined;
  const check = (healthy?: () => void): void => {
    afterCheck = healthy ?? afterCheck;
    if (cancel !== undefined) return;
    clearTimeout(timer);
    cancel = openProbe(
      options.socket,
      options.streams,
      Math.min(options.timeoutMs, LIVE_PROBE_MS),
      (result) => {
        cancel = undefined;
        const verified = afterCheck;
        afterCheck = undefined;
        if (result !== 'healthy') return options.lost(result);
        schedule();
        verified?.();
      },
    );
  };
  const schedule = (): void => {
    if (!options.watchIdle) return;
    timer = setTimeout(
      () => {
        if (Date.now() - lastFrameAt >= LIVE_IDLE_MS) check();
        else schedule();
      },
      Math.max(0, lastFrameAt + LIVE_IDLE_MS - Date.now()),
    );
  };
  schedule();
  return {
    check,
    received() {
      if (options.watchIdle) lastFrameAt = Date.now();
    },
    stop() {
      clearTimeout(timer);
      cancel?.();
    },
  };
}
