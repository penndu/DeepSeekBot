import { expect, it, vi } from 'vitest';

vi.mock('expo-router', () => ({ Stack: () => null }));
vi.mock('react-native', () => import('./react-native-shim'));

import { sessionRouteOptions, sessionsStackOptions } from '../src/ui/shell/tab-stack';

const chatHeader = { headerShown: false, headerTransparent: false } as const;
const platforms = ['android', 'ios'] as const;

it('swaps a Session in place with no transition on Android so no frame is blank', () => {
  const drawer = sessionsStackOptions('drawer', chatHeader, 'android');
  for (const options of [drawer.root, drawer.newSession, drawer.session]) {
    expect(options).toMatchObject({ animation: 'none' });
    expect(options).not.toHaveProperty('animationDuration');
  }
});

it('swaps a Session in place with a short cross-fade on iOS', () => {
  const drawer = sessionsStackOptions('drawer', chatHeader, 'ios');
  for (const options of [drawer.root, drawer.newSession, drawer.session]) {
    expect(options).toMatchObject({ animation: 'fade', animationDuration: 150 });
  }
});

it.each(platforms)('keeps the platform push animation in Stacked style on %s', (platform) => {
  const stacked = sessionsStackOptions('stacked', chatHeader, platform);
  for (const options of [stacked.root, stacked.newSession, stacked.session]) {
    expect(options).not.toHaveProperty('animation');
  }
  expect(stacked.session).toMatchObject(sessionRouteOptions);
});

it.each(
  (['drawer', 'stacked'] as const).flatMap((style) =>
    platforms.map((platform) => [style, platform] as const),
  ),
)('never shows the default route-name header on the first frame (%s, %s)', (style, platform) => {
  const options = sessionsStackOptions(style, chatHeader, platform);
  expect(options.root).toMatchObject({ headerShown: false, title: '' });
  expect(options.newSession).toMatchObject({ headerShown: false, title: '' });
  expect(options.session).toMatchObject({ ...chatHeader, title: '' });
});
