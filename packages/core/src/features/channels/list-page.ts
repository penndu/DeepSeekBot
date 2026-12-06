export const CHANNEL_LIST_PAGE_DEFAULT = 100;
export const CHANNEL_LIST_PAGE_MAX = 200;

export interface ChannelListPageQuery {
  limit: number;
  cursor?: { at: string; id: string };
}

interface ListedChannel {
  id: string;
  createdAt?: string;
  updatedAt?: string;
  latestMessage?: { at: string };
}

export function channelRecency(channel: ListedChannel): string {
  return channel.latestMessage?.at ?? channel.updatedAt ?? channel.createdAt ?? '';
}

function decodeCursor(cursor: string): ChannelListPageQuery['cursor'] | undefined {
  try {
    const value: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (
      Array.isArray(value) &&
      value.length === 2 &&
      typeof value[0] === 'string' &&
      typeof value[1] === 'string'
    )
      return { at: value[0], id: value[1] };
  } catch {
    return undefined;
  }
  return undefined;
}

export function readChannelListPage(
  source: Record<string, unknown>,
): ChannelListPageQuery | undefined | string {
  const { limit, cursor } = source;
  if (limit === undefined && cursor === undefined) return undefined;
  if (
    limit !== undefined &&
    (!Number.isSafeInteger(limit) ||
      (limit as number) < 1 ||
      (limit as number) > CHANNEL_LIST_PAGE_MAX)
  )
    return `limit must be an integer from 1 to ${CHANNEL_LIST_PAGE_MAX}`;
  if (cursor !== undefined && typeof cursor !== 'string') return 'cursor must be a string';
  const after = cursor === undefined ? undefined : decodeCursor(cursor);
  if (cursor !== undefined && after === undefined) return 'invalid Channel list cursor';
  return {
    limit: (limit as number | undefined) ?? CHANNEL_LIST_PAGE_DEFAULT,
    ...(after === undefined ? {} : { cursor: after }),
  };
}

function newerFirst(left: ListedChannel, right: ListedChannel): number {
  const a = channelRecency(left);
  const b = channelRecency(right);
  if (a !== b) return a < b ? 1 : -1;
  return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
}

export function channelListPage<T extends ListedChannel>(
  channels: readonly T[],
  query: ChannelListPageQuery,
): { channels: T[]; nextCursor?: string } {
  const after = query.cursor;
  const ordered = channels
    .filter(
      (channel) =>
        after === undefined ||
        newerFirst(channel, { id: after.id, latestMessage: { at: after.at } }) > 0,
    )
    .sort(newerFirst);
  const page = ordered.slice(0, query.limit);
  const last = page.at(-1);
  return {
    channels: page,
    ...(ordered.length > query.limit && last !== undefined
      ? {
          nextCursor: Buffer.from(JSON.stringify([channelRecency(last), last.id])).toString(
            'base64url',
          ),
        }
      : {}),
  };
}
