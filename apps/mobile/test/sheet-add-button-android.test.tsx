// @vitest-environment jsdom
import { act, createElement, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('react-native', async () => import('./react-native-shim'));
vi.mock('../src/ui/design/theme', () => ({
  useDesignTheme: () => ({
    touch: 48,
    color: { accent: 'blue', onAccent: 'white', fg: 'ink' },
    type: { title: { line: 24 } },
  }),
}));
vi.mock('../src/ui/design/material-tokens', () => ({ hostTheme: () => ({}) }));
vi.mock('../src/ui/primitives/menu-icon', () => ({ MenuIcon: () => null }));
vi.mock('../src/ui/primitives/material-menu.android', () => ({
  MaterialMenu: ({ children }: { children: ReactNode }) => createElement('menu', null, children),
  MaterialMenuGroup: () => null,
}));
vi.mock('@expo/ui/jetpack-compose/modifiers', () => ({
  defaultMinSize: () => ({}),
  fillMaxSize: () => ({}),
  semantics: () => ({}),
  testID: () => ({}),
  width: () => ({}),
}));
vi.mock('@expo/ui/jetpack-compose', () => ({
  Box: () => null,
  Column: ({ children }: { children?: ReactNode }) => createElement('div', null, children),
  Host: ({ children }: { children?: ReactNode }) =>
    createElement('div', { 'data-host': 'compose' }, children),
  FilledIconButton: () => createElement('button', { 'data-filled-icon-button': 'true' }),
  Icon: () => null,
}));

const { SheetAddButton } = await import('../src/ui/primitives/sheet-add-button.android');
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const container = document.createElement('div');
const root = createRoot(container);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
});
afterEach(() => {
  act(() => root.render(null));
  vi.useRealTimers();
});
const frame = () => act(() => void vi.advanceTimersToNextFrame());

it('creates the Compose add button two frames after the sheet mounts, off the tap path and the list frame', () => {
  act(() =>
    root.render(
      <SheetAddButton
        label="Add"
        testID="environment-add"
        actions={[
          { label: 'Pair', icon: 'computer', run: () => {} },
          { label: 'Join', icon: 'join', run: () => {} },
        ]}
      />,
    ),
  );
  expect(container.querySelector('[data-host]')).toBeNull();
  frame();
  expect(container.querySelector('[data-filled-icon-button]')).toBeNull();
  frame();
  expect(container.querySelectorAll('[data-host]')).toHaveLength(1);
  expect(container.querySelector('[data-filled-icon-button]')).not.toBeNull();
  expect(container.querySelector('menu')).toBeNull();
});
