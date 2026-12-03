// @vitest-environment jsdom
import { act, useLayoutEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { HostClient } from '@botharness/host-client/client';
import { afterEach, expect, it, vi } from 'vitest';

const reads = vi.hoisted(() => ({
  transcript: vi.fn(),
  live: vi.fn(() => new Promise(() => undefined)),
}));

vi.mock('expo-router', () => ({
  useFocusEffect: (work: () => void | (() => void)) => useLayoutEffect(work, [work]),
}));
vi.mock('@botharness/host-client/session-detail', async (original) => ({
  ...(await original<typeof import('@botharness/host-client/session-detail')>()),
  sessionTranscript: reads.transcript,
  sessionLive: reads.live,
}));

import {
  prefetchSessionTranscript,
  seedCreatedSession,
  useSessionTranscript,
} from '../src/ui/chat/use-session-transcript';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root | undefined;
afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
});

const client = {} as HostClient;
const transcript = (text: string) => ({
  sessionId: 's1',
  seq: 1,
  running: false,
  items: [{ kind: 'user', id: 'u1', text }],
});

function Probe({ id }: { id: string }) {
  const view = useSessionTranscript(client, null, id, true);
  return (
    <p data-loaded={view.transcript !== undefined}>
      {view.items.map((item) => ('text' in item ? item.text : '')).join('|')}
    </p>
  );
}

async function mount(id: string) {
  const view = document.createElement('div');
  root = createRoot(view);
  await act(async () => root!.render(<Probe id={id} />));
  return view;
}

it('opens a Session it has read before with the last transcript while it reloads', async () => {
  reads.transcript.mockResolvedValueOnce(transcript('First visit'));
  const first = await mount('s1');
  expect(first.textContent).toBe('First visit');
  act(() => root?.unmount());

  let answer: (value: unknown) => void = () => undefined;
  reads.transcript.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        answer = resolve;
      }),
  );
  const again = await mount('s1');
  expect(again.querySelector('p')?.dataset['loaded']).toBe('true');
  expect(again.textContent).toBe('First visit');
  await act(async () => answer(transcript('Reloaded')));
  expect(again.textContent).toBe('Reloaded');

  act(() => root?.unmount());
  reads.transcript.mockImplementationOnce(() => new Promise(() => undefined));
  const other = await mount('s2');
  expect(other.querySelector('p')?.dataset['loaded']).toBe('false');
});

it('opens a just-created Session with its first message and keeps it until the Host records it', async () => {
  const answers: ((value: unknown) => void)[] = [];
  reads.transcript.mockImplementation(
    () =>
      new Promise((resolve) => {
        answers.push(resolve);
      }),
  );
  seedCreatedSession(client, 'created', { text: 'Map the repository', cwd: '/work/app' });
  const view = await mount('created');
  expect(view.querySelector('p')?.dataset['loaded']).toBe('true');
  expect(view.textContent).toBe('Map the repository');

  await act(async () =>
    answers[0]!({ role: 'native', seq: 0, running: true, omitted: 0, items: [] }),
  );
  expect(view.textContent).toBe('Map the repository');

  await act(async () => root!.render(<Probe id="created" key="again" />));
  expect(view.textContent).toBe('Map the repository');
  reads.transcript.mockReset();
});

it('drops the carried first message once the Host transcript has it', async () => {
  reads.transcript.mockResolvedValueOnce({
    role: 'native',
    seq: 1,
    running: true,
    omitted: 0,
    items: [
      { kind: 'input', source: 'user', text: 'Map the repository', at: 'now', turn: 1 },
      { kind: 'reply', text: 'Mapped', at: 'now' },
    ],
  });
  seedCreatedSession(client, 'recorded', { text: 'Map the repository', cwd: '/work/app' });
  const view = await mount('recorded');
  expect(view.textContent).toBe('Map the repository|Mapped');
});

it('opens a Session picked in the drawer with the transcript read while the drawer closed', async () => {
  reads.transcript.mockResolvedValueOnce(transcript('Read ahead'));
  await prefetchSessionTranscript(client, null, 'picked', new AbortController().signal);
  await prefetchSessionTranscript(client, null, 'picked', new AbortController().signal);
  expect(reads.transcript).toHaveBeenCalledTimes(1);
  reads.transcript.mockImplementationOnce(() => new Promise(() => undefined));
  const view = await mount('picked');
  expect(view.querySelector('p')?.dataset['loaded']).toBe('true');
  expect(view.textContent).toBe('Read ahead');
});
