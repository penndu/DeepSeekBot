import { attentionFocus } from './attention-focus';
import type { LocalApprovalAlert } from './device-alerts';

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

export function alertFromPush(
  title: string | null | undefined,
  body: string | null | undefined,
  input: unknown,
): LocalApprovalAlert | undefined {
  if (typeof input !== 'object' || input === null) return undefined;
  const data = input as Record<string, unknown>;
  const hostId = text(data['hostId']);
  const itemId = text(data['itemId']);
  const kind = text(data['kind']);
  if (data['v'] !== 1 || hostId === '' || itemId === '' || kind === '') return undefined;
  const sender = text(data['sender']);
  const sessionId = text(data['sessionId']);
  const shownBody = body || text(data['message']) || text(data['text']);
  return {
    title: title || text(data['title']) || sender,
    body: shownBody,
    data: {
      v: 1,
      hostId,
      itemId,
      kind,
      botSlug: text(data['botSlug']),
      channelId: text(data['channelId']),
      messageId: text(data['messageId']),
      sender,
      text: text(data['text']) || shownBody,
      ...(sessionId === '' ? {} : { sessionId }),
    },
  };
}

const SEEN_LIMIT = 200;

export interface SeenBannerStore {
  read(): unknown;
  write(keys: readonly string[]): void;
}

export function createAlertBanners(hidden: (alert: LocalApprovalAlert) => boolean = () => false) {
  let queue: LocalApprovalAlert[] = [];
  let enabled = true;
  const dismissed = new Set<string>();
  let earlier = new Set<string>();
  let seen: string[] = [];
  let store: SeenBannerStore | undefined;
  const key = (alert: LocalApprovalAlert) => JSON.stringify([alert.data.hostId, alert.data.itemId]);
  const note = (alert: LocalApprovalAlert) => {
    const ids = [
      key(alert),
      ...(alert.members ?? []).map((item) => JSON.stringify([alert.data.hostId, item])),
    ].filter((id) => !seen.includes(id));
    if (ids.length === 0) return;
    seen = [...seen, ...ids].slice(-SEEN_LIMIT);
    try {
      store?.write(seen);
    } catch {}
  };
  const seenBefore = (alert: LocalApprovalAlert) =>
    earlier.has(key(alert)) ||
    (alert.members !== undefined &&
      alert.members.length > 0 &&
      alert.members.every((item) => earlier.has(JSON.stringify([alert.data.hostId, item]))));
  const blocked = (alert: LocalApprovalAlert) => {
    if (dismissed.has(key(alert)) || seenBefore(alert)) return true;
    if (!hidden(alert)) return false;
    note(alert);
    return true;
  };
  const retire = (alert: LocalApprovalAlert | undefined) => {
    if (alert?.members) dismissed.add(key(alert));
  };
  const listeners = new Set<() => void>();
  const taps = new Set<(data: unknown) => void>();
  const publish = () => {
    if (queue[0] !== undefined) note(queue[0]);
    for (const listener of listeners) listener();
  };
  return {
    remember(next: SeenBannerStore) {
      store = next;
      let stored: unknown;
      try {
        stored = next.read();
      } catch {}
      const keys = Array.isArray(stored)
        ? stored.filter((value): value is string => typeof value === 'string')
        : [];
      earlier = new Set(keys);
      seen = [...new Set([...keys, ...seen])].slice(-SEEN_LIMIT);
    },
    setEnabled(next: boolean) {
      if (enabled === next) return;
      enabled = next;
      if (!enabled) {
        queue.forEach(retire);
        queue = [];
      }
      publish();
    },
    getSnapshot: () => queue[0],
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    reconcile(host: string, pending: readonly string[], added: LocalApprovalAlert[]) {
      if (!enabled) {
        added.forEach(retire);
        return;
      }
      queue = queue.filter(
        (alert) =>
          alert.data.hostId !== host ||
          (alert.members
            ? alert.members.some((item) => pending.includes(item))
            : pending.includes(alert.data.itemId)),
      );
      for (const alert of added) {
        const index = queue.findIndex(
          (entry) => entry.data.hostId === host && entry.data.itemId === alert.data.itemId,
        );
        if (index >= 0) queue[index] = alert;
        else if (!blocked(alert)) queue.push(alert);
      }
      queue = queue.slice(-20);
      publish();
    },
    present(alert: LocalApprovalAlert): void {
      if (!enabled) return;
      const index = queue.findIndex(
        (entry) =>
          entry.data.hostId === alert.data.hostId && entry.data.itemId === alert.data.itemId,
      );
      if (index >= 0) queue[index] = alert;
      else if (blocked(alert)) return;
      else queue.push(alert);
      queue = queue.slice(-20);
      publish();
    },
    clear() {
      queue.forEach(retire);
      queue = [];
      publish();
    },
    discard(drop: (alert: LocalApprovalAlert) => boolean) {
      const kept = queue.filter((alert) => !drop(alert));
      if (kept.length === queue.length) return;
      queue.filter(drop).forEach(retire);
      queue = kept;
      publish();
    },
    dismiss() {
      retire(queue.shift());
      publish();
    },
    open() {
      const alert = queue.shift();
      retire(alert);
      publish();
      if (alert) for (const tap of taps) tap(alert.data);
    },
    onOpen(listener: (data: unknown) => void) {
      taps.add(listener);
      return () => {
        taps.delete(listener);
      };
    },
  };
}

export const focusedAlert = (alert: LocalApprovalAlert): boolean =>
  attentionFocus.shows(alert.data) || attentionFocus.showsAll(alert.data.hostId, alert.members);

export const alertBanners = createAlertBanners(focusedAlert);
