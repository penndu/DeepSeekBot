// @vitest-environment jsdom
import { DEFAULT_HOST_LOOK, type HostLook } from '@botharness/host-client/ui/design/host-look';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

const looks: Record<string, HostLook> = {
  here: { ...DEFAULT_HOST_LOOK, name: 'Main computer' },
  studio: { ...DEFAULT_HOST_LOOK },
};
vi.mock('../src/client/host-looks.js', () => ({
  useHostLook: (hostId: string) => looks[hostId] ?? DEFAULT_HOST_LOOK,
}));
vi.mock('../src/client/host-look-settings.js', () => ({
  HostLookSettings: ({ hostId, title }: { hostId: string; title?: string }) =>
    createElement('h3', { 'data-look': hostId }, title),
}));
vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => ({
  ...(await import('./primitive-mocks.js')).shellPrimitives(),
}));
import { HostLooksSection } from '../src/client/settings-environment.js';
import { zhTranslate } from '../src/client/locale.js';

it('heads each Host look with the name this device shows for that Host', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const render = (hereId: string | undefined) =>
    root.render(
      createElement(HostLooksSection, {
        here: { hostId: hereId, name: 'system-name' },
        remotes: [{ hostId: 'studio', name: 'Studio' }],
        t: zhTranslate,
      }),
    );
  await act(async () => render('here'));
  expect([...container.querySelectorAll('[data-look]')].map((node) => node.textContent)).toEqual([
    'Main computer',
    'Studio',
  ]);
  await act(async () => render(undefined));
  expect(container.querySelectorAll('[data-look]')).toHaveLength(1);
  expect(container.textContent).toContain(zhTranslate('environment.settings.loadingIdentity'));
  await act(async () => root.unmount());
  container.remove();
});
