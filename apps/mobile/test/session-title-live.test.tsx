// @vitest-environment jsdom
import { act, useLayoutEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryObserver } from '@tanstack/react-query';
import type { HostClient } from '@botharness/host-client/client';
import { openLocalStore, type LocalStore } from '@botharness/host-client/local-store';
import { afterEach, expect, it, vi } from 'vitest';
import { nodeSqlConnection } from './node-sql-connection';

const reads = vi.hoisted(() => ({ transcript: vi.fn(), live: vi.fn() }));

vi.mock('expo-router', () => ({
  useFocusEffect: (work: () => void | (() => void)) => useLayoutEffect(work, [work]),
}));
vi.mock('@botharness/host-client/session-detail', async (original) => ({
  ...(await original<typeof import('@botharness/host-client/session-detail')>()),
  sessionTranscript: reads.transcript,
  sessionLive: reads.live,
}));

import { installHostStoreOpener } from '../src/host/host-store';
import {
  localSessionKey,
  localSessionRows,
  readLocalSessionLists,
  type LocalSessionLists,
} from '../src/features/sessions/session-list-local';
import { sessionQueries } from '../src/features/sessions/session-list-query';
import { sessionHeaderTitle } from '../src/ui/chat/session-header-title';
import { useSessionTranscript } from '../src/ui/chat/use-session-transcript';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const prompt = 'please fix the login redirect loop on the site';
const generated = 'Login redirect fix';
const opened: LocalStore[] = [];
let root: Root | undefined;

afterEach(async () => {
  act(() => root?.unmount());
  root = undefined;
  sessionQueries.clear();
  installHostStoreOpener(undefined);
  for (const store of opened.splice(0)) await store.close();
  reads.transcript.mockReset();
  reads.live.mockReset();
});

const row = (title: string) => ({
  sessionId: 's1',
  title,
  source: { kind: 'native' },
  running: false,
  lastPromptAt: 1,
  updatedAt: 1,
});

it('shows the generated title in the drawer list when the Host pushes a Session change', async () => {
  installHostStoreOpener({
    async open() {
      const store = await openLocalStore(nodeSqlConnection());
      opened.push(store);
      return store;
    },
    async remove() {},
  });
  let title = prompt;
  let seq = 4;
  let listener: ((resource: string | undefined) => void) | undefined;
  const client = {
    call: vi.fn(async (method: string, args: Record<string, unknown>) => {
      if (method === 'sessionList')
        return { queryVersion: 1, sources: [{ kind: 'native' }], sessions: [row(title)] };
      if (method === 'sessionListChanges')
        return args['sinceSeq'] === undefined || args['sinceSeq'] === seq
          ? args['sinceSeq'] === undefined
            ? { reset: true, cursor: { epoch: 'e1', seq } }
            : {
                sessions: [],
                removed: [],
                sources: [{ kind: 'native' }],
                cursor: { epoch: 'e1', seq },
              }
          : {
              sessions: [row(title)],
              removed: [],
              sources: [{ kind: 'native' }],
              cursor: { epoch: 'e1', seq },
            };
      throw new Error(`unexpected ${method}`);
    }),
    onResource: (next: (resource: string | undefined) => void) => {
      listener = next;
      return () => undefined;
    },
  } as unknown as HostClient;
  const hosts = [{ hostId: 'studio', hostName: 'Studio', client }];
  const observer = new QueryObserver<LocalSessionLists>(sessionQueries, {
    queryKey: localSessionKey(['studio']),
    queryFn: ({ signal }) => readLocalSessionLists(hosts, signal),
  });
  const shown = () => localSessionRows(observer.getCurrentResult().data, hosts, 'all')?.[0]?.title;
  const stop = observer.subscribe(() => undefined);
  await vi.waitFor(() => expect(shown()).toBe(prompt));

  title = generated;
  seq = 5;
  listener?.('sessions');

  await vi.waitFor(() => expect(shown()).toBe(generated));
  expect(client.call).toHaveBeenLastCalledWith(
    'sessionListChanges',
    { sinceSeq: 4, epoch: 'e1' },
    expect.anything(),
  );
  stop();
});

const headerClient = {} as HostClient;

function Header() {
  const view = useSessionTranscript(headerClient, null, 's1', true);
  const header = sessionHeaderTitle({
    resolved: view.transcript?.displayTitle,
    placeholder: prompt,
    fresh: true,
    transcript: view.transcript,
    fallback: 'Session',
  });
  return <h1 data-pending={header.pending}>{header.text}</h1>;
}

it('swaps the Session header to the generated title when the live stream moves past it', async () => {
  const transcript = (displayTitle: string, seq: number, fallback: boolean) => ({
    sessionId: 's1',
    seq,
    running: false,
    displayTitle,
    ...(fallback ? { titleFallback: true } : {}),
    items: [
      { kind: 'user', id: 'u1', text: prompt },
      { kind: 'reply', id: 'r1', text: 'Fixed.' },
    ],
  });
  let titled = false;
  reads.transcript.mockImplementation(async () =>
    titled ? transcript(generated, 4, false) : transcript(prompt, 3, true),
  );
  let advance: (value: unknown) => void = () => undefined;
  let follows = 0;
  reads.live.mockImplementation(async () => {
    follows += 1;
    if (follows === 1) return { revision: 1, seq: 3, items: [] };
    if (follows === 2)
      return new Promise((resolve) => {
        advance = resolve;
      });
    return new Promise(() => undefined);
  });
  const view = document.createElement('div');
  root = createRoot(view);
  await act(async () => root!.render(<Header />));
  await vi.waitFor(() => expect(view.textContent).toBe(prompt));

  titled = true;
  await act(async () => advance({ revision: 2, seq: 4, items: [] }));

  await vi.waitFor(() => expect(view.textContent).toBe(generated));
  expect(view.querySelector('h1')?.dataset['pending']).toBe('false');
});
