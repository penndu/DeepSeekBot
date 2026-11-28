import { subscribeMessagingDefaults } from '../messaging-defaults-live.js';

export function followRosterRead(read: (signal: AbortSignal) => void): () => void {
  let controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  read(controller.signal);
  const stop = subscribeMessagingDefaults(() => {
    timer ??= setTimeout(() => {
      timer = undefined;
      controller.abort();
      controller = new AbortController();
      read(controller.signal);
    }, 25);
  });
  return () => {
    clearTimeout(timer);
    controller.abort();
    stop();
  };
}
