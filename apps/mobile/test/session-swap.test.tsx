// @vitest-environment jsdom
import { act, Profiler, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('react-native', () => import('./react-native-shim'));

import {
  SESSION_SWAP_CAP_MS,
  SessionSwap,
  useReportSessionReady,
  useSessionLayerShown,
} from '../src/features/sessions/session-swap';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const loads = new Map<string, () => void>();
const frames: string[] = [];

function FakeSession({ id, cached }: { id: string; cached: boolean }) {
  const [ready, setReady] = useState(cached);
  loads.set(id, () => setReady(true));
  useReportSessionReady(ready);
  const shown = useSessionLayerShown();
  return (
    <>
      <span data-part="header">{shown ? `header ${id}` : ''}</span>
      <span data-part="body">{ready ? `rows ${id}` : ''}</span>
    </>
  );
}

let root: Root | undefined;
let host: HTMLDivElement;

function shownFrame(): string {
  const shown = host.querySelector('[data-testid="session-layer-shown"]');
  const header = shown?.querySelector('[data-part="header"]')?.textContent ?? '';
  const body = shown?.querySelector('[data-part="body"]')?.textContent ?? '';
  return `${header} / ${body}`;
}

function render(id: string, cached = false) {
  act(() =>
    root!.render(
      <Profiler id="swap" onRender={() => frames.push(shownFrame())}>
        <SessionSwap layer={{ key: id, node: <FakeSession key={id} id={id} cached={cached} /> }} />
      </Profiler>,
    ),
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  host = document.createElement('div');
  root = createRoot(host);
  frames.length = 0;
  loads.clear();
});

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  vi.useRealTimers();
});

it('keeps the old Session drawn until the picked one is ready, then swaps header and body together', () => {
  render('a', true);
  render('b');
  expect(shownFrame()).toBe('header a / rows a');
  expect(host.querySelector('[data-testid="session-layer-hidden"]')).not.toBeNull();
  act(() => {
    vi.advanceTimersByTime(SESSION_SWAP_CAP_MS - 1);
  });
  expect(shownFrame()).toBe('header a / rows a');
  act(() => loads.get('b')!());
  expect(shownFrame()).toBe('header b / rows b');
  expect(host.querySelector('[data-testid="session-layer-hidden"]')?.textContent).toBe('rows a');
  act(() => {
    vi.advanceTimersByTime(16);
  });
  expect(host.querySelector('[data-testid="session-layer-hidden"]')).toBeNull();
  expect(
    frames.filter((frame) => frame.startsWith('header b') && !frame.endsWith('rows b')),
  ).toEqual([]);
});

it('swaps on the first frame when the picked Session is already cached', () => {
  render('a', true);
  render('b', true);
  expect(shownFrame()).toBe('header b / rows b');
  expect(frames).not.toContain('header b / ');
});

it('shows the loading Session only after the cap', () => {
  render('a', true);
  render('b');
  act(() => {
    vi.advanceTimersByTime(SESSION_SWAP_CAP_MS);
  });
  expect(shownFrame()).toBe('header b / ');
});

it('keeps only the last pick and drops a pick that returns to the shown Session', () => {
  render('a', true);
  render('b');
  render('c');
  expect(host.querySelectorAll('[data-testid="session-layer-hidden"]')).toHaveLength(1);
  act(() => loads.get('b')!());
  expect(shownFrame()).toBe('header a / rows a');
  render('a', true);
  expect(host.querySelector('[data-testid="session-layer-hidden"]')).toBeNull();
  act(() => {
    vi.advanceTimersByTime(SESSION_SWAP_CAP_MS);
  });
  expect(shownFrame()).toBe('header a / rows a');
});
