import { expect, it, vi } from 'vitest';
import type { DesignTheme } from '../src/ui/design/theme';

const platform = vi.hoisted(() => ({ OS: 'ios', Version: '26' as string | number }));
vi.mock('react-native', () => ({
  Platform: platform,
  PlatformColor: (...semantic: string[]) => ({ semantic }),
  StyleSheet: { hairlineWidth: 1 },
  Easing: { bezier: () => 0 },
}));

const { attachedBars, floatingControl, sheetFill, systemGlass } =
  await import('../src/ui/surface/system-surface');

const theme = {
  overlay: { fill: '#1f1f22' },
  layer: { raised: { fill: '#2a2a2e', edge: '#3a3a3e' } },
} as Pick<DesignTheme, 'overlay' | 'layer'>;

it.each([
  ['ios', '16.4', false, true],
  ['ios', '18.7.12', false, true],
  ['ios', '', false, true],
  ['ios', '26', true, false],
  ['ios', '26.1.1', true, false],
  ['ios', '27.2', true, false],
  ['android', 36, false, false],
  ['web', '', false, false],
])('answers the bar question once on %s %s', (os, version, glass, attached) => {
  platform.OS = os;
  platform.Version = version;
  expect(systemGlass()).toBe(glass);
  expect(attachedBars()).toBe(attached);
});

it.each([
  ['ios', '18.7.12', '#1f1f22', { semantic: ['systemBackground'] }, '#2a2a2e'],
  ['ios', '26.0', 'transparent', 'transparent', undefined],
  ['ios', '27.2', 'transparent', 'transparent', undefined],
  ['android', 36, '#1f1f22', 'transparent', '#2a2a2e'],
])('fills every surface on %s %s', (os, version, sheet, modal, control) => {
  platform.OS = os;
  platform.Version = version;
  expect(sheetFill('sheet', theme)).toBe(sheet);
  expect(sheetFill('sheetModal')).toEqual(modal);
  expect(floatingControl(theme).backgroundColor).toBe(control);
});
