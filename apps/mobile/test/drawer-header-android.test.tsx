// @vitest-environment jsdom
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';

vi.mock('react-native', async () => {
  const shim = await import('./react-native-shim');
  return { ...shim, Platform: { ...shim.Platform, OS: 'android' } };
});
vi.mock('../src/ui/shell/icons', () => import('./shell-icons-shim'));
vi.mock('../src/ui/shell/back-icon', () => ({
  BackIcon: (): ReactNode => createElement('i', { 'data-icon': 'back' }),
}));

import { DrawerHeader } from '../src/ui/primitives/drawer-header.android';
import { t } from '../src/ui/strings';

const labels = (props: Partial<Parameters<typeof DrawerHeader>[0]>) => {
  const view = document.createElement('div');
  view.innerHTML = renderToStaticMarkup(<DrawerHeader title="Environment" {...props} />);
  return {
    html: view.innerHTML,
    order: [...view.querySelectorAll('[aria-label]')].map((node) =>
      node.getAttribute('aria-label'),
    ),
  };
};

it('leads with the title and puts the actions after it', () => {
  expect(labels({ onClose: () => {}, onConfirm: () => {} }).order).toEqual([
    'Environment',
    t.done,
    t.close,
  ]);
});

it('puts Back before the title on a nested sheet page', () => {
  expect(labels({ onBack: () => {} }).order).toEqual([t.back, 'Environment']);
});

it('never centres the title or the subtitle', () => {
  expect(labels({ subtitle: 'Studio' }).html).not.toContain('"textAlign":"center"');
});
