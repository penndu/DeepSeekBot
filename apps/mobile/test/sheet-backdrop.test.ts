import { expect, it, vi } from 'vitest';

const platform = vi.hoisted(() => ({ OS: 'ios', Version: '26' as string | number }));

vi.mock('react-native', () => ({
  Platform: platform,
  PlatformColor: (...semantic: string[]) => ({ semantic }),
}));

const { sheetFill, systemSheetBackdrop } = await import('../src/ui/primitives/sheet-backdrop');

it.each([
  ['26', 'transparent'],
  ['26.1', 'transparent'],
  ['26.1.1', 'transparent'],
  ['27.2', 'transparent'],
  ['18.7', { semantic: ['systemBackground'] }],
])('leaves iOS %s on the system sheet background', (version, backdrop) => {
  platform.OS = 'ios';
  platform.Version = version;
  expect(systemSheetBackdrop()).toEqual(backdrop);
});

it('never paints a backdrop off iOS', () => {
  platform.OS = 'android';
  platform.Version = 36;
  expect(systemSheetBackdrop()).toBe('transparent');
});

const theme = { overlay: { fill: '#1f1f22' } } as Parameters<typeof sheetFill>[0];

it.each([
  ['ios', '18.7.12', '#1f1f22'],
  ['ios', '26.0', 'transparent'],
  ['ios', '27.2', 'transparent'],
  ['android', 36, '#1f1f22'],
])('gives a sheet on %s %s one fill', (os, version, fill) => {
  platform.OS = os;
  platform.Version = version;
  expect(sheetFill(theme)).toBe(fill);
});
