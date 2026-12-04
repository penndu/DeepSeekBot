// @vitest-environment jsdom
import { act, useLayoutEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

type Route = { key: string; name: string };

const routing = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), dismissTo: vi.fn() }));
const stack = vi.hoisted(() => ({
  state: { index: 0, routes: [] as Route[] },
  setParams: vi.fn(),
  dispatch: vi.fn(),
}));
vi.mock('expo-router', () => ({
  router: routing,
  useNavigation: () => ({
    getState: () => stack.state,
    setParams: stack.setParams,
    dispatch: stack.dispatch,
  }),
  useFocusEffect: (effect: () => undefined | (() => void)) => useLayoutEffect(effect, [effect]),
}));
vi.mock('react-native', () => import('./react-native-shim'));
vi.mock('react-native-reanimated', () => import('./reanimated-shim'));
vi.mock('../src/features/sessions/last-session', () => ({ lastSession: () => undefined }));
vi.mock('../src/features/sessions/session-prefetch', () => ({
  prepareSession: () => Promise.resolve(),
}));

import {
  REVEAL_AFTER_MS,
  useDrawerRootScreen,
  useDrawerSessionScreen,
} from '../src/features/sessions/drawer-session-screen';
import {
  openDrawerSession,
  openNewSession,
  resetSessionsEntry,
} from '../src/features/sessions/session-drawer-navigation';
import { openSessionDrawer } from '../src/features/sessions/session-drawer-state';
import { interfacePreferences } from '../src/ui/interface-preferences';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

function DrawerSession({ active }: { active: boolean }) {
  useDrawerSessionScreen(active);
  return null;
}

function DrawerRoot() {
  useDrawerRootScreen(true);
  return null;
}

let root: Root | undefined;

function mount(element: React.ReactElement) {
  root = createRoot(document.createElement('div'));
  act(() => root?.render(element));
}

function unmount() {
  act(() => root?.unmount());
  root = undefined;
}

const nativeParams = {
  id: 'native-1',
  hostId: 'studio',
  source: 'native',
  slug: undefined,
  title: undefined,
  session: undefined,
  fresh: undefined,
};

beforeEach(() => {
  vi.useFakeTimers();
  stack.state = { index: 0, routes: [{ key: 'session-a', name: 'session/[id]' }] };
});

afterEach(() => {
  unmount();
  vi.useRealTimers();
  interfacePreferences.setSessionNavigation('drawer');
  resetSessionsEntry();
  vi.clearAllMocks();
});

it('switches the picked Session inside the mounted Session screen instead of replacing it', async () => {
  mount(<DrawerSession active />);
  openSessionDrawer();
  openDrawerSession('laptop', {
    sessionId: 'bot-1',
    source: { kind: 'bot', botSlug: 'helper' },
    title: 'Fix the build',
  });
  await vi.runAllTimersAsync();
  openSessionDrawer();
  openDrawerSession('studio', { sessionId: 'native-1', source: { kind: 'native' } });
  await vi.runAllTimersAsync();
  expect(routing.replace).not.toHaveBeenCalled();
  expect(stack.setParams.mock.calls).toEqual([
    [
      {
        id: 'bot-1',
        hostId: 'laptop',
        source: undefined,
        slug: 'helper',
        title: 'Fix the build',
        session: undefined,
        fresh: undefined,
      },
    ],
    [nativeParams],
  ]);
});

it('preloads the New Session root once so leaving the Session shows an already drawn screen', () => {
  mount(<DrawerSession active />);
  expect(stack.dispatch).not.toHaveBeenCalled();
  vi.runAllTimers();
  expect(stack.dispatch).toHaveBeenCalledWith({ type: 'PRELOAD', payload: { name: 'sessions' } });
  stack.state = {
    index: 0,
    routes: [
      { key: 'session-a', name: 'session/[id]' },
      { key: 'root', name: 'sessions' },
    ],
  };
  unmount();
  mount(<DrawerSession active />);
  vi.runAllTimers();
  expect(stack.dispatch).toHaveBeenCalledTimes(1);
  openNewSession();
  vi.runAllTimers();
  expect(stack.dispatch).toHaveBeenLastCalledWith({
    type: 'REPLACE',
    payload: { name: 'sessions' },
  });
  expect(routing.replace).not.toHaveBeenCalled();
});

it('fills a preloaded Session behind New Session and shows it only after it has rendered', async () => {
  stack.state = { index: 0, routes: [{ key: 'root', name: 'sessions' }] };
  mount(<DrawerRoot />);
  vi.runAllTimers();
  expect(stack.dispatch).toHaveBeenCalledWith({
    type: 'PRELOAD',
    payload: { name: 'session/[id]' },
  });
  stack.state = {
    index: 0,
    routes: [
      { key: 'root', name: 'sessions' },
      { key: 'hidden', name: 'session/[id]' },
    ],
  };
  stack.dispatch.mockClear();
  openSessionDrawer();
  openDrawerSession('studio', { sessionId: 'native-1', source: { kind: 'native' } });
  await vi.advanceTimersByTimeAsync(0);
  expect(stack.dispatch.mock.calls).toEqual([
    [{ type: 'SET_PARAMS', payload: { params: nativeParams }, source: 'hidden' }],
  ]);
  await vi.advanceTimersByTimeAsync(REVEAL_AFTER_MS);
  expect(stack.dispatch).toHaveBeenLastCalledWith({
    type: 'REPLACE',
    payload: { name: 'session/[id]', params: nativeParams },
  });
  expect(routing.replace).not.toHaveBeenCalled();
});

it('replaces New Session by route when no Session has been preloaded yet', async () => {
  stack.state = { index: 0, routes: [{ key: 'root', name: 'sessions' }] };
  mount(<DrawerRoot />);
  openSessionDrawer();
  openDrawerSession('studio', { sessionId: 'native-1', source: { kind: 'native' } });
  await vi.advanceTimersByTimeAsync(0);
  expect(routing.replace).toHaveBeenCalledWith({
    pathname: '/session/[id]',
    params: { id: 'native-1', hostId: 'studio', source: 'native' },
  });
});

it('navigates by route when no drawer-root screen is focused', async () => {
  mount(<DrawerSession active={false} />);
  vi.runAllTimers();
  expect(stack.dispatch).not.toHaveBeenCalled();
  openDrawerSession('studio', { sessionId: 'native-1', source: { kind: 'native' } });
  openNewSession();
  await vi.runAllTimersAsync();
  expect(stack.setParams).not.toHaveBeenCalled();
  expect(routing.replace).toHaveBeenCalledWith('/sessions');
});

it('stops routing picks to a Session screen after it loses focus', async () => {
  mount(<DrawerSession active />);
  unmount();
  vi.runAllTimers();
  expect(stack.dispatch).not.toHaveBeenCalled();
  openDrawerSession('studio', { sessionId: 'native-1', source: { kind: 'native' } });
  await vi.runAllTimersAsync();
  expect(stack.setParams).not.toHaveBeenCalled();
  expect(routing.replace).toHaveBeenCalledTimes(1);
});
