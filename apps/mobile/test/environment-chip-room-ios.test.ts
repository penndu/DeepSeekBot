import { expect, it, vi } from 'vitest';

const platform = vi.hoisted(() => ({ OS: 'ios', Version: '18.7.12' }));
vi.mock('react-native', () => ({
  Platform: platform,
  PlatformColor: () => ({}),
  StyleSheet: { hairlineWidth: 1 },
  Easing: { bezier: () => 0 },
}));

const { nativeChipRoom } = await import('../src/ui/shell/environment-chip-fit');

const sides = { left: 0, right: 0 };

it('gives the chip the room the attached bar leaves below iOS 26', () => {
  platform.Version = '18.7.12';
  expect(nativeChipRoom(375, sides)).toBe(231);
});

it('keeps the glass padding from iOS 26, so Search and Create never fold into a menu', () => {
  platform.Version = '26.0';
  expect(nativeChipRoom(375, sides)).toBe(195);
});
