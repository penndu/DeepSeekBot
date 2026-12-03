// @vitest-environment jsdom
import { act, useLayoutEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const routing = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), dismissTo: vi.fn() }));
const stack = vi.hoisted(() => ({
  state: { index: 0, routes: [{ name: 'session/[id]' }] as { name: string }[] },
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

import { useDrawerSessionScreen } from '../src/features/sessions/drawer-session-screen';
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

let root: Root | undefined;

function mount(active = true) {
  root = createRoot(document.createElement('div'));
  act(() => root?.render(<DrawerSession active={active} />));
}

beforeEach(() => {
  vi.useFakeTimers();
  stack.state = { index: 0, routes: [{ name: 'session/[id]' }] };
});

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  vi.useRealTimers();
  interfacePreferences.setSessionNavigation('drawer');
  resetSessionsEntry();
  vi.clearAllMocks();
});

it('switches the picked Session inside the mounted Session screen instead of replacing it', () => {
  mount();
  openSessionDrawer();
  openDrawerSession('laptop', {
    sessionId: 'bot-1',
    source: { kind: 'bot', botSlug: 'helper' },
    title: 'Fix the build',
  });
  vi.runAllTimers();
  openDrawerSession('studio', { sessionId: 'native-1', source: { kind: 'native' } });
  vi.runAllTimers();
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
    [
      {
        id: 'native-1',
        hostId: 'studio',
        source: 'native',
        slug: undefined,
        title: undefined,
        session: undefined,
        fresh: undefined,
      },
    ],
  ]);
});

it('preloads the New Session root once so leaving the Session shows an already drawn screen', () => {
  mount();
  expect(stack.dispatch).not.toHaveBeenCalled();
  vi.runAllTimers();
  expect(stack.dispatch).toHaveBeenCalledWith({ type: 'PRELOAD', payload: { name: 'sessions' } });
  stack.state = { index: 0, routes: [{ name: 'session/[id]' }, { name: 'sessions' }] };
  act(() => root?.unmount());
  mount();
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

it('navigates by route when no drawer-root Session is focused', () => {
  mount(false);
  vi.runAllTimers();
  expect(stack.dispatch).not.toHaveBeenCalled();
  openDrawerSession('studio', { sessionId: 'native-1', source: { kind: 'native' } });
  openNewSession();
  vi.runAllTimers();
  expect(stack.setParams).not.toHaveBeenCalled();
  expect(routing.replace).toHaveBeenCalledWith('/sessions');
});

it('stops routing picks to a Session screen after it loses focus', () => {
  mount();
  act(() => root?.unmount());
  root = undefined;
  vi.runAllTimers();
  expect(stack.dispatch).not.toHaveBeenCalled();
  openDrawerSession('studio', { sessionId: 'native-1', source: { kind: 'native' } });
  vi.runAllTimers();
  expect(stack.setParams).not.toHaveBeenCalled();
  expect(routing.replace).toHaveBeenCalledTimes(1);
});
