import { decodePageCursor, encodePageCursor, takeWithinBytes } from '../../kernel/answer-budget.js';

export const OWNED_SESSION_PAGE_DEFAULT = 100;
export const OWNED_SESSION_PAGE_MAX = 200;
export const OWNED_SESSION_IDS_MAX = 200;

export interface OwnedSessionQuery {
  includeArchived: boolean;
  sessionIds?: ReadonlySet<string>;
  page?: { limit: number; after?: { createdAt: string; sessionId: string } };
}

interface Root {
  sessionId: string;
  createdAt: string;
}

export function readOwnedSessionQuery(source: Record<string, unknown>): OwnedSessionQuery | string {
  const { includeArchived, limit, cursor, sessionIds } = source;
  if (includeArchived !== undefined && typeof includeArchived !== 'boolean')
    return 'includeArchived must be a boolean';
  if (
    sessionIds !== undefined &&
    (!Array.isArray(sessionIds) ||
      sessionIds.length > OWNED_SESSION_IDS_MAX ||
      !sessionIds.every((id) => typeof id === 'string' && id.length > 0 && id.length <= 200))
  )
    return `sessionIds must be up to ${OWNED_SESSION_IDS_MAX} Session ids`;
  if (
    limit !== undefined &&
    (!Number.isSafeInteger(limit) ||
      (limit as number) < 1 ||
      (limit as number) > OWNED_SESSION_PAGE_MAX)
  )
    return `limit must be an integer from 1 to ${OWNED_SESSION_PAGE_MAX}`;
  if (cursor !== undefined && typeof cursor !== 'string') return 'cursor must be a string';
  const after = cursor === undefined ? undefined : decodePageCursor(cursor, 2);
  if (cursor !== undefined && after === undefined) return 'invalid Session list cursor';
  return {
    includeArchived: includeArchived === true,
    ...(sessionIds === undefined ? {} : { sessionIds: new Set(sessionIds as string[]) }),
    ...(limit === undefined && after === undefined
      ? {}
      : {
          page: {
            limit: (limit as number | undefined) ?? OWNED_SESSION_PAGE_DEFAULT,
            ...(after === undefined
              ? {}
              : { after: { createdAt: after[0]!, sessionId: after[1]! } }),
          },
        }),
  };
}

export function afterSessionCursor(root: Root, after: OwnedSessionQuery['page']): boolean {
  const cursor = after?.after;
  if (cursor === undefined) return true;
  return (
    root.createdAt < cursor.createdAt ||
    (root.createdAt === cursor.createdAt && root.sessionId > cursor.sessionId)
  );
}

export function ownedSessionCursor(root: Root): string {
  return encodePageCursor([root.createdAt, root.sessionId]);
}

const OWNED_SESSION_PAGE_BYTES = 224 * 1024;

export interface OwnedRootSelection<R extends Root> {
  matching: number;
  listed: number;
  roots: R[];
}

export function selectOwnedRoots<R extends Root>(
  roots: readonly R[],
  query: OwnedSessionQuery,
  archived: (sessionId: string) => boolean,
): OwnedRootSelection<R> {
  const matching = roots.filter((root) =>
    query.sessionIds === undefined
      ? query.includeArchived || !archived(root.sessionId)
      : query.sessionIds.has(root.sessionId),
  );
  const listed = matching.filter((root) => afterSessionCursor(root, query.page));
  return {
    matching: matching.length,
    listed: listed.length,
    roots: query.page === undefined ? listed : listed.slice(0, query.page.limit),
  };
}

export function cutOwnedSessionPage<S extends Root>(
  summaries: S[],
  selection: OwnedRootSelection<Root>,
  query: OwnedSessionQuery,
): { sessions: S[]; total?: number; nextCursor?: string } {
  if (query.page === undefined) return { sessions: summaries };
  const page = takeWithinBytes(summaries, query.page.limit, OWNED_SESSION_PAGE_BYTES);
  const last = page.rows.at(-1);
  return {
    sessions: page.rows,
    total: selection.matching,
    ...(last !== undefined && (page.more || selection.listed > selection.roots.length)
      ? { nextCursor: ownedSessionCursor(last) }
      : {}),
  };
}
