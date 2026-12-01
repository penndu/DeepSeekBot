// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

vi.mock('react-native', async () => ({
  ...(await import('./react-native-shim')),
  Platform: { OS: 'android', select: (options: { android?: unknown }) => options.android },
}));

import { useDesignTheme } from '../src/ui/design/theme';
import { interfacePreferences } from '../src/ui/interface-preferences';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

it('repaints the selected tab when the accent depth changes', async () => {
  const Probe = () => <span>{useDesignTheme().tone.emphasis.fill}</span>;
  const view = document.createElement('div');
  const root = createRoot(view);
  await act(async () => root.render(<Probe />));
  const medium = view.textContent;
  await act(async () => interfacePreferences.setAccentDepth('deep'));
  expect(view.textContent).not.toBe(medium);
  await act(async () => interfacePreferences.setAccentDepth('medium'));
  expect(view.textContent).toBe(medium);
  act(() => root.unmount());
});
