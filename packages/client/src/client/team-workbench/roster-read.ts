import { observeHumanAttention, subscribeMessagingDefaults } from '../messaging-defaults-live.js';

const ROSTER_DELAY_MS = 25;
const ATTENTION_DELAY_MS = 1_000;

export function followRosterRead(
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
  const stops = [subscribeMessagingDefaults(() => schedule(ROSTER_DELAY_MS))];
  if (options.pairing === true)
    stops.push(observeHumanAttention(() => schedule(ATTENTION_DELAY_MS)));
  return () => {
    clearTimeout(timer);
    controller.abort();
    for (const stop of stops) stop();
  };
}
