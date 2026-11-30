import { expect, it, vi } from 'vitest';

const platform = vi.hoisted(() => ({ OS: 'ios', Version: '18.7.12' }));
vi.mock('react-native', async () => ({
  ...(await import('./react-native-shim')),
  Platform: platform,
}));

const { navigationSurface } = await import('../src/ui/shell/navigation-surface');
const theme = { layer: { raised: { fill: '#26262a', edge: '#333' } } } as Parameters<
  typeof navigationSurface
>[0];

it('gives a floating navigation control an opaque fill below iOS 26', () => {
  expect(navigationSurface(theme)).toMatchObject({
    backgroundColor: '#26262a',
    borderColor: '#333',
  });
});

it('leaves the control to Liquid Glass on iOS 26 and later', () => {
  platform.Version = '27.2';
  expect(navigationSurface(theme)).toEqual({});
});
