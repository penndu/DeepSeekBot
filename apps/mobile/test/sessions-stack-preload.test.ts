import { expect, it, vi } from 'vitest';

vi.mock('expo-router', () => ({ Stack: () => null }));
vi.mock('react-native', () => import('./react-native-shim'));

import { StackRouter } from 'expo-router/build/react-navigation/routers/StackRouter';
import { sessionsStackOptions } from '../src/ui/shell/tab-stack';

const SESSION = 'session/[id]';
const routeNames = ['sessions', 'new-session', SESSION];

function router(style: 'drawer' | 'stacked') {
  const singular = sessionsStackOptions(style, {}, 'android').sessionSingular;
  const routeGetIdList =
    singular === undefined
      ? {}
      : {
          [SESSION]: ({ params }: { params?: object }) =>
            singular(SESSION, (params ?? {}) as Record<string, string>),
        };
  const stack = StackRouter({});
  const options = { routeNames, routeParamList: {}, routeGetIdList };
  return { stack, options };
}

function withHiddenSession(params?: object) {
  return {
    stale: false as const,
    type: 'stack' as const,
    key: 'sessions-stack',
    index: 0,
    routeNames,
    preloadedRoutes: [],
    routes: [
      { key: 'root', name: 'sessions' },
      { key: 'hidden', name: SESSION, ...(params === undefined ? {} : { params }) },
    ],
  };
}

function focused(result: unknown) {
  const next = (result as { state: { index: number; routes: { key: string; params?: object }[] } })
    .state;
  return next.routes[next.index];
}

const created = { id: 'created-1', hostId: 'studio', source: 'native', fresh: '1' };

it('opens a just-sent Session with its own id even while a Session is preloaded behind New Session', () => {
  const { stack, options } = router('drawer');
  const next = stack.getStateForAction(
    withHiddenSession() as never,
    { type: 'REPLACE', payload: { name: SESSION, params: created }, source: 'root' } as never,
    options as never,
  );
  expect(focused(next)?.params).toEqual(created);
  expect(focused(next)?.key).not.toBe('hidden');
});

it('reveals the preloaded Session only once it holds the picked Session id', () => {
  const { stack, options } = router('drawer');
  const picked = { id: 'picked-1', hostId: 'studio', source: 'native' };
  const next = stack.getStateForAction(
    withHiddenSession(picked) as never,
    { type: 'REPLACE', payload: { name: SESSION, params: picked }, source: 'root' } as never,
    options as never,
  );
  expect(focused(next)).toMatchObject({ key: 'hidden', params: picked });
});

it('leaves Stacked style matching screens by name', () => {
  expect(sessionsStackOptions('stacked', {}, 'ios').sessionSingular).toBeUndefined();
});
