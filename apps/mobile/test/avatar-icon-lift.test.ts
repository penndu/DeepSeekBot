import { expect, it, vi } from 'vitest';

const platform = vi.hoisted(() => ({ OS: 'ios', Version: '18.7' as string | number }));
vi.mock('react-native', () => ({
  Platform: platform,
  StyleSheet: {},
  Easing: { bezier: () => 0 },
}));

const { avatarIconLift } = await import('../src/features/pinned-tab/avatar-icon-lift');

it.each([
  ['ios', '18.7.12', 12],
  ['ios', '26.0', 0],
  ['ios', '27.2', 0],
  ['android', 36, 0],
])('lifts the tab avatar bitmap on %s %s by %s pt', (os, version, lift) => {
  platform.OS = os;
  platform.Version = version;
  expect(avatarIconLift()).toBe(lift);
});
