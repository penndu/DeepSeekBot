export interface FocusedChannel {
  hostId: string;
  channelId: string;
}

export interface AttentionTarget {
  hostId?: unknown;
  channelId?: unknown;
  kind?: unknown;
}

const REPLY_KINDS = new Set(['channel-reply', 'channel-mention']);
const REQUEST_KINDS = new Set([
  'tool-approval',
  'user-question',
  'workspace-grant-request',
  'private-input',
  'native-session-input',
  'recovery-summary',
]);

export const dmChannel = (slug: string) => `dm-${slug}`;

export const isDmChannel = (channelId: string | undefined) => channelId?.startsWith('dm-') === true;

export function createAttentionFocus() {
  const held = new Map<symbol, FocusedChannel>();
  const requests = new Set<symbol>();
  const placed = new Map<string, ReadonlyMap<string, string>>();
  const listeners = new Set<() => void>();
  const publish = () => {
    for (const listener of listeners) listener();
  };
  const channels = (hostId: string): string[] => [
    ...new Set(
      [...held.values()].filter((entry) => entry.hostId === hostId).map((entry) => entry.channelId),
    ),
  ];
  const shows = (target: AttentionTarget | null | undefined): boolean => {
    if (typeof target !== 'object' || target === null) return false;
    const { hostId, channelId, kind } = target;
    if (requests.size > 0 && typeof kind === 'string' && REQUEST_KINDS.has(kind)) return true;
    if (typeof hostId !== 'string' || typeof channelId !== 'string') return false;
    return channels(hostId).includes(channelId);
  };
  return {
    hold(channel: FocusedChannel): () => void {
      const token = Symbol(channel.channelId);
      held.set(token, { ...channel });
      publish();
      return () => {
        if (held.delete(token)) publish();
      };
    },
    holdRequests(): () => void {
      const token = Symbol('requests');
      requests.add(token);
      publish();
      return () => {
        if (requests.delete(token)) publish();
      };
    },
    place(hostId: string, items: readonly { id: string; channelId?: string | undefined }[]): void {
      placed.set(
        hostId,
        new Map(
          items.flatMap((item) =>
            item.channelId === undefined ? [] : [[item.id, item.channelId]],
          ),
        ),
      );
    },
    showsAll(hostId: string, items: readonly string[] | undefined): boolean {
      if (items === undefined || items.length === 0) return false;
      if (requests.size > 0) return true;
      const open = channels(hostId);
      return items.every((item) => {
        const channelId = placed.get(hostId)?.get(item);
        return channelId !== undefined && open.includes(channelId);
      });
    },
    channels,
    covers(target: AttentionTarget | null | undefined): boolean {
      const kind = typeof target === 'object' && target !== null ? target.kind : undefined;
      return typeof kind === 'string' && REPLY_KINDS.has(kind) && shows(target);
    },
    shows,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type AttentionFocus = ReturnType<typeof createAttentionFocus>;

export const attentionFocus = createAttentionFocus();
