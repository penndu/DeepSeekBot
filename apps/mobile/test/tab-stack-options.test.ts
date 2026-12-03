import { expect, it, vi } from 'vitest';

vi.mock('expo-router', () => ({ Stack: () => null }));
vi.mock('react-native', () => import('./react-native-shim'));

import { sessionRouteOptions, sessionsStackOptions } from '../src/ui/shell/tab-stack';

const chatHeader = { headerShown: false, headerTransparent: false } as const;

it('swaps a Session in place with a short cross-fade in Drawer style', () => {
  const drawer = sessionsStackOptions('drawer', chatHeader);
  for (const options of [drawer.root, drawer.newSession, drawer.session]) {
    expect(options).toMatchObject({ animation: 'fade', animationDuration: 150 });
  }
});

it('keeps the platform push animation in Stacked style', () => {
  const stacked = sessionsStackOptions('stacked', chatHeader);
  for (const options of [stacked.root, stacked.newSession, stacked.session]) {
    expect(options).not.toHaveProperty('animation');
  }
  expect(stacked.session).toMatchObject(sessionRouteOptions);
});

it.each(['drawer', 'stacked'] as const)(
  'never shows the default route-name header on the first frame in %s style',
  (style) => {
    const options = sessionsStackOptions(style, chatHeader);
    expect(options.root).toMatchObject({ headerShown: false, title: '' });
    expect(options.newSession).toMatchObject({ headerShown: false, title: '' });
    expect(options.session).toMatchObject({ ...chatHeader, title: '' });
  },
);
