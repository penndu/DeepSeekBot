import { expect, it, vi } from 'vitest';

vi.mock('expo-router', () => ({ Stack: () => null }));
vi.mock('react-native', () => import('./react-native-shim'));

import { sessionRouteOptions, sessionsStackOptions } from '../src/ui/shell/tab-stack';

it('replaces a Session in place without a slide in Drawer style', () => {
  const drawer = sessionsStackOptions('drawer');
  expect(drawer.root).toEqual({ animation: 'none' });
  expect(drawer.session).toEqual({ ...sessionRouteOptions, animation: 'none' });
});

it('keeps the platform push animation in Stacked style', () => {
  const stacked = sessionsStackOptions('stacked');
  expect(stacked.root).toEqual({});
  expect(stacked.session).toEqual(sessionRouteOptions);
});
