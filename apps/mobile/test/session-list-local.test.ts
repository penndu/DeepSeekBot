import { expect, it, vi } from 'vitest';

vi.mock('../src/host/host-store', () => ({
  hostStore: vi.fn(),
  hostStoreAvailable: () => false,
}));

import { MethodRefused, type HostClient } from '@botharness/host-client/client';
import type { HostSessionRow } from '@botharness/host-protocol/host-sessions';
import { SessionHostsFailed } from '../src/features/sessions/session-host-failure';
import {
  localSessionRows,
  readLocalSessionLists,
  localTitleMatches,
  mergeSearchRows,
  type LocalSessionLists,
} from '../src/features/sessions/session-list-local';

const row = (sessionId: string, extra: Partial<HostSessionRow> = {}): HostSessionRow => ({
  sessionId,
  title: sessionId,
  source: { kind: 'native' },
  running: false,
  lastPromptAt: null,
  updatedAt: 1,
  ...extra,
});

const bot = (slug: string, displayName: string) =>
  ({ kind: 'bot', botSlug: slug, displayName }) as const;

const hosts = [{ hostId: 'studio', hostName: 'Studio' }];

function lists(
  sessions: HostSessionRow[],
  sources: LocalSessionLists['reads'][0]['list']['sources'],
) {
  return { reads: [{ hostId: 'studio', list: { sessions, sources } }], failures: [] };
}

it('sorts the stored rows by last Human turn, creation or last activity without asking the Host', () => {
  const stored = lists(
    [
      row('old-prompt', { lastPromptAt: 10, createdAt: 1, updatedAt: 50 }),
      row('new-prompt', { lastPromptAt: 30, createdAt: 2, updatedAt: 20 }),
      row('newest', { lastPromptAt: 20, createdAt: 9, updatedAt: 5 }),
    ],
    [{ kind: 'native' }],
  );
  const order = (sort: 'last-human-turn' | 'created' | 'last-activity') =>
    localSessionRows(stored, hosts, 'all', sort)?.map((r) => [r.sessionId, r.sortedAt]);
  expect(order('last-human-turn')).toEqual([
    ['new-prompt', 30],
    ['newest', 20],
    ['old-prompt', 10],
  ]);
  expect(order('created')).toEqual([
    ['newest', 9],
    ['new-prompt', 2],
    ['old-prompt', 1],
  ]);
  expect(order('last-activity')).toEqual([
    ['old-prompt', 50],
    ['new-prompt', 20],
    ['newest', 5],
  ]);
});

it('shows a Bot by its current name from the latest sources and hides Bots that are no longer listed', () => {
  const stored = lists(
    [
      row('ada-1', { source: bot('ada', 'Old Ada') }),
      row('gone-1', { source: bot('gone', 'Gone') }),
      row('native-1'),
      row('archived', { archived: true }),
    ],
    [{ kind: 'native' }, bot('ada', 'Ada Lovelace')],
  );
  const rows = localSessionRows(stored, hosts, 'all');
  expect(
    rows?.map((r) => [r.sessionId, r.source.kind === 'bot' ? r.source.displayName : 'native']),
  ).toEqual([
    ['ada-1', 'Ada Lovelace'],
    ['native-1', 'native'],
  ]);
  expect(localSessionRows(stored, hosts, 'bot:ada')?.map((r) => r.sessionId)).toEqual(['ada-1']);
  expect(localSessionRows(stored, hosts, 'native')?.map((r) => r.sessionId)).toEqual(['native-1']);
});

it('matches titles locally while the Host adds message matches, without duplicates', () => {
  const stored = localSessionRows(
    lists(
      [
        row('a', { title: 'Deploy  checklist', lastPromptAt: 3 }),
        row('b', { title: 'Lunch', lastPromptAt: 2 }),
      ],
      [{ kind: 'native' }],
    ),
    hosts,
    'all',
  );
  const local = localTitleMatches(stored, ' deploy checklist ');
  expect(local?.map((r) => r.sessionId)).toEqual(['a']);
  const fromHost = [
    { ...row('a', { lastPromptAt: 3, sortedAt: 3 }), hostId: 'studio', hostName: 'Studio' },
    { ...row('c', { lastPromptAt: 9, sortedAt: 9 }), hostId: 'studio', hostName: 'Studio' },
  ];
  expect(mergeSearchRows(local, fromHost)?.map((r) => r.sessionId)).toEqual(['c', 'a']);
  expect(mergeSearchRows(undefined, undefined)).toBeUndefined();
});

function sessionHost(hostId: string, hostVersion: string, answer: (method: string) => unknown) {
  const client = {
    call: vi.fn(async (method: string) => answer(method)),
    getSnapshot: () => ({ connection: { status: 'connected' }, compatibility: { hostVersion } }),
  } as unknown as HostClient;
  return { hostId, hostName: hostId, client };
}

it('keeps every other environment when one Host predates the Session list (#6239)', async () => {
  const unknown = (method: string) => {
    throw new MethodRefused('gateway/method-not-found', `Unknown method botharness/${method}`);
  };
  const current = sessionHost('Studio', '1.8.0', (method) =>
    method === 'sessionList'
      ? {
          queryVersion: 1,
          includeArchived: true,
          sources: [{ kind: 'native' }],
          sessions: [row('s1')],
        }
      : unknown(method),
  );
  const older = sessionHost('VPS-2c4g', '1.7.0', unknown);
  const signal = new AbortController().signal;
  const read = await readLocalSessionLists([current, older], signal);
  expect(read.reads.map((entry) => [entry.hostId, entry.list.sessions.length])).toEqual([
    ['Studio', 1],
  ]);
  expect(read.failures).toEqual([
    {
      hostId: 'VPS-2c4g',
      hostName: 'VPS-2c4g',
      outdated: true,
      hostVersion: '1.7.0',
      message: 'gateway/method-not-found: Unknown method botharness/sessionList',
    },
  ]);
  const alone = readLocalSessionLists([older], signal);
  await expect(alone).rejects.toBeInstanceOf(SessionHostsFailed);
  await expect(alone).rejects.toMatchObject({ failures: [{ hostId: 'VPS-2c4g', outdated: true }] });
});
