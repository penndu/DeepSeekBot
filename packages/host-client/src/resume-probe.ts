import type { MuxClientFrame, MuxServerFrame } from '@botharness/host-protocol/wire';
import { id, record } from './client-wire';

export function openResumeProbe(
  socket: { send(frame: MuxClientFrame): void },
  streams: Map<string, { item(value: unknown): void; end(frame: MuxServerFrame): void }>,
  timeoutMs: number,
  finished: (healthy: boolean) => void,
): () => void {
  const streamId = id();
  const complete = (healthy: boolean) => {
    if (!streams.delete(streamId)) return;
    clearTimeout(timer);
    try {
      socket.send({ type: 'cancel', streamId });
    } catch {}
    finished(healthy);
  };
  const cancel = () => complete(false);
  const timer = setTimeout(cancel, timeoutMs);
  streams.set(streamId, {
    item: (value) => {
      if (record(value)['type'] === 'baseline') complete(true);
    },
    end: () => complete(false),
  });
  try {
    socket.send({
      type: 'open',
      streamId,
      endpoint: 'botharness/followRoster',
      payload: { args: {} },
    });
  } catch {
    queueMicrotask(cancel);
  }
  return cancel;
}
