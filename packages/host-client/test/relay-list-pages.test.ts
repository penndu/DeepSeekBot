import { expect, it } from 'vitest';
import { readChannels } from '../src/channel-management';
import { MethodRefused } from '../src/client-errors';
import { readAllExternalContacts, readExternalContacts } from '../src/external-contacts';
import { createHumanAvatarCache, readHumanAvatars } from '../src/human-profile';
import { readImportableSessions } from '../src/session-bot';
import { ownedSessions } from '../src/session-model';

type Args = Record<string, unknown> | undefined;

function host(answer: (method: string, args: Args) => unknown) {
  const calls: { method: string; args: Args }[] = [];
  return {
    calls,
    call: async (method: string, args?: Record<string, unknown>) => {
      calls.push({ method, args });
      return answer(method, args);
    },
  };
}

class BridgeCallError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

const channel = {
  id: 'group-1',
  type: 'group',
  name: 'Plans',
  members: ['ada'],
  createdAt: '2026-11-20T00:00:00Z',
  updatedAt: '2026-11-20T00:00:00Z',
};

it('pages the Web chat list rows and falls back for a Web-wrapped refusal', async () => {
  const paged = host((_method, args) =>
    args?.['cursor'] === undefined
      ? { channels: [channel], nextCursor: 'c1' }
      : { channels: [{ ...channel, id: 'group-2' }] },
  );
  const partial: number[] = [];
  const rows = await readChannels(paged, {
    preview: true,
    onPage: (page) => partial.push(page.length),
  });
  expect(rows.map((row) => row.id)).toEqual(['group-1', 'group-2']);
  expect(partial).toEqual([1]);
  expect(paged.calls.map((call) => call.args)).toEqual([
    { preview: true, limit: 20 },
    { preview: true, limit: 200, cursor: 'c1' },
  ]);
  const older = host((_method, args) => {
    if (args?.['limit'] !== undefined) throw new BridgeCallError('gateway/arguments-invalid');
    return { channels: [channel] };
  });
  expect(await readChannels(older, { preview: true })).toHaveLength(1);
  expect(older.calls.map((call) => call.args)).toEqual([{ preview: true, limit: 20 }, {}]);
});

const session = (sessionId: string, extra: Record<string, unknown> = {}) => ({
  sessionId,
  role: 'assignment',
  createdAt: '2026-11-20T00:00:00Z',
  ...extra,
});

it('pages the per-Bot Session list and asks for archived roots only when wanted', async () => {
  const paged = host((_method, args) =>
    args?.['cursor'] === undefined
      ? { sessions: [session('s-2')], total: 2, nextCursor: 'c1' }
      : { sessions: [session('s-1', { assignmentArchived: true })], total: 2 },
  );
  const partial: number[] = [];
  const rows = await ownedSessions(paged, 'ada', undefined, {
    includeArchived: true,
    onPage: (page) => partial.push(page.length),
  });
  expect(rows.map((row) => row.sessionId)).toEqual(['s-2', 's-1']);
  expect(partial).toEqual([1]);
  expect(paged.calls.map((call) => call.args)).toEqual([
    { slug: 'ada', includeArchived: true, limit: 100 },
    { slug: 'ada', includeArchived: true, limit: 100, cursor: 'c1' },
  ]);
});

it('keeps an older Host working: one unpaged read, filtered on the client', async () => {
  const older = host((_method, args) => {
    if (args?.['limit'] !== undefined)
      throw new MethodRefused('gateway/arguments-invalid', 'unexpected "limit"');
    return {
      sessions: [session('s-2'), session('s-1', { assignmentArchived: true })],
    };
  });
  expect((await ownedSessions(older, 'ada', true)).map((row) => row.sessionId)).toEqual(['s-2']);
  expect(older.calls.at(-1)?.args).toEqual({ slug: 'ada', includeTitles: true });
  const linked = await ownedSessions(older, 'ada', undefined, { sessionIds: ['s-1'] });
  expect(linked.map((row) => row.sessionId)).toEqual(['s-1']);
});

it('filters on the client when a direct older Host ignores the paging arguments', async () => {
  const direct = host(() => ({
    sessions: [session('s-2'), session('s-1', { assignmentArchived: true })],
  }));
  expect((await ownedSessions(direct, 'ada')).map((row) => row.sessionId)).toEqual(['s-2']);
  expect(direct.calls).toHaveLength(1);
  const linked = await ownedSessions(direct, 'ada', undefined, { sessionIds: ['s-1'] });
  expect(linked.map((row) => row.sessionId)).toEqual(['s-1']);
});

it('reads linked Sessions by id in chunks the Host accepts', async () => {
  const ids = Array.from({ length: 450 }, (_, index) => `s-${index}`);
  const reader = host((_method, args) => {
    const sessions = ((args?.['sessionIds'] ?? []) as string[]).map((id) => session(id));
    return { sessions, total: sessions.length };
  });
  expect(await ownedSessions(reader, 'ada', undefined, { sessionIds: ids })).toHaveLength(450);
  expect(
    reader.calls.map((call) => ((call.args?.['sessionIds'] ?? []) as string[]).length),
  ).toEqual([200, 200, 50]);
});

const contact = (actorId: string, name: string) => ({
  id: actorId.padStart(64, 'a'),
  platform: 'discord',
  workspaceId: null,
  actorId,
  name,
  bots: [],
  accessibleBotSlugs: [],
});

it('pages external contacts and searches locally on a Host that predates paging', async () => {
  const paged = host((_method, args) => {
    const query = (args?.['query'] ?? {}) as Record<string, unknown>;
    return query['cursor'] === undefined
      ? { contacts: [contact('1', 'Ann')], total: 2, nextCursor: 'c1' }
      : { contacts: [contact('2', 'Bob')], total: 2 };
  });
  expect((await readAllExternalContacts(paged, { status: 'all' })).map((row) => row.name)).toEqual([
    'Ann',
    'Bob',
  ]);
  const older = host((_method, args) => {
    const query = (args?.['query'] ?? {}) as Record<string, unknown>;
    if (query['limit'] !== undefined) throw new BridgeCallError('invalid-input');
    return { contacts: [contact('1', 'Ann'), contact('2', 'Bob')] };
  });
  const page = await readExternalContacts(older, { search: 'bo', limit: 100 });
  expect(page).toEqual({ contacts: [contact('2', 'Bob')], total: 1 });
  expect(older.calls.at(-1)?.args).toEqual({ query: {} });
  const refused = host(() => {
    throw new BridgeCallError('invalid-input');
  });
  await expect(readExternalContacts(refused, { limit: 10, cursor: 'c' })).rejects.toThrow();
});

const avatar = (humanId: string) => ({
  humanId,
  version: '0123456789abcdef',
  avatar: 'data:image/png;base64,AAAA',
});

it('asks again for avatars the Host left pending and publishes each answer', async () => {
  const reader = host((_method, args) => {
    const [first, ...rest] = (args?.['humanIds'] ?? []) as string[];
    return { avatars: [avatar(first!)], ...(rest.length > 0 ? { pending: rest } : {}) };
  });
  const seen: number[] = [];
  const images = await readHumanAvatars(reader, ['a', 'b', 'c'], (page) => seen.push(page.length));
  expect(images.map((image) => image.humanId)).toEqual(['a', 'b', 'c']);
  expect(seen).toEqual([1, 1, 1]);
  const older = host(() => ({ avatars: [avatar('a')] }));
  expect(await readHumanAvatars(older, ['a', 'b'])).toHaveLength(1);
  expect(older.calls).toHaveLength(1);
});

it('shows the first avatars before the whole batch arrives', async () => {
  let finish: (() => void) | undefined;
  const cache = createHumanAvatarCache(
    (ids, received) =>
      new Promise((resolve) => {
        received([avatar(ids[0]!)]);
        finish = () => resolve([avatar(ids[0]!), avatar(ids[1]!)]);
      }),
    (run) => run(),
  );
  cache.want('a', '0123456789abcdef');
  cache.want('b', '0123456789abcdef');
  await Promise.resolve();
  expect(cache.get('a', '0123456789abcdef')).toBeDefined();
  finish?.();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(cache.get('b', '0123456789abcdef')).toBeDefined();
});

it('pages native Sessions for the Bot-from-Sessions picker and shows the first page early', async () => {
  const row = (index: number) => ({
    sessionId: `n-${index}`,
    source: { kind: 'native' },
    cwd: 'D:/code/project',
    running: false,
    lastPromptAt: 1000 - index,
    updatedAt: 1000 - index,
  });
  const reader = host((method, args) => {
    if (method === 'workspaceOptions')
      return { workspaces: [{ id: 'w', path: 'D:/code/project', title: 'project' }] };
    if (method === 'externalSessions') return { sessions: [] };
    const start = args?.['cursor'] === undefined ? 0 : 50;
    return {
      sessions: Array.from({ length: start === 0 ? 50 : 5 }, (_, index) => row(start + index)),
      queryVersion: 1,
      sources: [],
      ...(start === 0 ? { nextCursor: 'c1' } : {}),
    };
  });
  const partial: number[] = [];
  const rows = await readImportableSessions(reader, (shown) => partial.push(shown.length));
  expect(rows).toHaveLength(55);
  expect(partial.length).toBeGreaterThan(0);
  expect(new Set(partial)).toEqual(new Set([50]));
  expect(
    reader.calls.filter((call) => call.method === 'sessionList').map((call) => call.args),
  ).toEqual([
    { source: 'native', limit: 50, queryVersion: 1 },
    { source: 'native', limit: 200, cursor: 'c1', queryVersion: 1 },
  ]);
});
