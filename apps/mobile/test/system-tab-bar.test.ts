import { expect, it, vi } from 'vitest';

const platform = vi.hoisted(() => ({ OS: 'ios', Version: '18.7' }));
vi.mock('react-native', () => ({
  Platform: platform,
  PlatformColor: () => ({}),
  StyleSheet: {},
  Easing: { bezier: () => 0 },
}));

const { systemTabBarTop, tabIconDrop } = await import('../src/ui/shell/system-tab-bar');

it.each([
  ['18.7.12', 34, 83],
  ['18.7.12', 0, 49],
  ['26.0', 34, 98],
  ['27.2', 34, 98],
  ['27.2', 0, 76],
])('iOS %s reserves the real bar above a %s home indicator', (version, safe, top) => {
  platform.Version = version;
  expect(systemTabBarTop(safe)).toBe(top);
});

it.each([
  ['ios', '18.7.12', 5.5],
  ['ios', '26.0', 0],
  ['ios', '27.2', 0],
  ['android', '36', 0],
])('centres the tab icons on %s %s with a drop of %s pt', (os, version, drop) => {
  platform.OS = os;
  platform.Version = version;
  expect(tabIconDrop()).toBe(drop);
});
