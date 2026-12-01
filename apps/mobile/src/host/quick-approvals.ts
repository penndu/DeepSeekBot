import type { QuickApproval } from '@botharness/host-client/requests';

const WAIT_MS = 1_000;
const CONCURRENT_READS = 4;

type ReadApproval = (signal: AbortSignal) => Promise<QuickApproval>;

interface Entry {
  value: QuickApproval | 'reading' | undefined;
}

export function createQuickApprovals(changed: () => void) {
  const hosts = new Map<string, Map<string, Entry>>();
  const waiting: Array<() => void> = [];
  let active = 0;
  const drain = () => {
    while (active < CONCURRENT_READS && waiting.length > 0) waiting.shift()!();
  };
  const start = (entry: Entry, read: ReadApproval) => {
    const controller = new AbortController();
    const until = Date.now() + WAIT_MS;
    let started = false;
    const settle = (value?: QuickApproval) => {
      if (entry.value !== 'reading') return;
      entry.value = value;
      clearTimeout(deadline);
      controller.abort();
      if (started) active--;
      else if (waiting.includes(run)) waiting.splice(waiting.indexOf(run), 1);
      drain();
      changed();
    };
    const run = () => {
      if (Date.now() >= until) return settle();
      started = true;
      active++;
      read(controller.signal).then(settle, () => settle());
    };
    const deadline = setTimeout(settle, WAIT_MS);
    waiting.push(run);
    drain();
  };
  return {
    get(hostId: string, itemId: string, read?: ReadApproval): Entry['value'] {
      const known = hosts.get(hostId) ?? new Map<string, Entry>();
      hosts.set(hostId, known);
      let entry = known.get(itemId);
      if (entry === undefined && read !== undefined) {
        entry = { value: 'reading' };
        known.set(itemId, entry);
        start(entry, read);
      }
      return entry?.value;
    },
    keep(hostId: string, itemIds: ReadonlySet<string>): void {
      const known = hosts.get(hostId);
      for (const id of known?.keys() ?? []) if (!itemIds.has(id)) known!.delete(id);
    },
    forget: (hostId: string) => void hosts.delete(hostId),
  };
}
