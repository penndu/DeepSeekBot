// @vitest-environment jsdom
import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
vi.mock('react-native', async () => ({
  ...(await import('./react-native-shim')),
  Keyboard: { dismiss: vi.fn() },
}));
await vi.hoisted(async () => {
  const { createRequire, Module } = await import('node:module');
  const local = createRequire(import.meta.url);
  const path = local.resolve('../assets/header/add.xml');
  const asset = new Module(path);
  asset.exports = 'add.xml';
  local.cache[path] = asset;
});
vi.mock('../src/cloud/available', () => ({ cloudAvailable: true }));
vi.mock('../src/ui/shell/icons', async () => ({
  ...(await import('./shell-icons-shim')),
  PlusIcon: () => null,
}));
vi.mock('../src/ui/haptics', () => ({ haptic: vi.fn() }));
vi.mock('@expo/ui/jetpack-compose/modifiers', async () => ({
  ...(await import('./compose-menu-shim')).modifiers,
  semantics: ({ contentDescription }: { contentDescription: string }) => ({ contentDescription }),
  size: () => ({}),
  testID: () => ({}),
}));
vi.mock('@expo/ui/jetpack-compose', async () => {
  const nativeMenu = (await import('./compose-menu-shim')).components;
  const pass = ({ children }: { children?: ReactNode }) => children ?? null;
  const { createContext, useContext } = await import('react');
  const Expanded = createContext(false);
  const DropdownMenu = ({
    expanded,
    onDismissRequest,
    children,
  }: {
    expanded: boolean;
    onDismissRequest(): void;
    children: ReactNode;
  }) =>
    createElement(
      Expanded.Provider,
      { value: expanded },
      expanded
        ? createElement('button', { 'aria-label': 'dismiss', onClick: onDismissRequest })
        : null,
      children,
    );
  DropdownMenu.Trigger = pass;
  DropdownMenu.Items = ({ children }: { children?: ReactNode }) =>
    useContext(Expanded) ? createElement('section', null, children) : null;
  const FilledTonalIconButton = ({
    onClick,
    enabled,
    modifiers,
  }: {
    onClick(): void;
    enabled?: boolean;
    modifiers?: { contentDescription?: string }[];
  }) =>
    createElement('button', {
      onClick,
      disabled: enabled === false,
      'aria-label': modifiers?.find((entry) => entry.contentDescription)?.contentDescription,
    });
  const DropdownMenuItem = ({
    children,
    onClick,
    enabled,
  }: {
    children: ReactNode;
    onClick(): void;
    enabled?: boolean;
  }) =>
    createElement(
      'button',
      { onClick, disabled: enabled === false, 'data-menu-item': '' },
      children,
    );
  DropdownMenuItem.Text = pass;
  return {
    ...nativeMenu,
    Box: pass,
    Host: pass,
    Icon: () => null,
    Text: pass,
    DropdownMenu,
    DropdownMenuItem,
    FilledIconButton: pass,
    FilledTonalIconButton,
    IconButton: pass,
  };
});
import { PlusMenuButton } from '../src/ui/primitives/plus-menu-button.android';
import { haptic } from '../src/ui/haptics';
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root;
let host: HTMLElement;
const pick = vi.fn();
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  vi.clearAllMocks();
});
function render(disabled = false) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root.render(
      <PlusMenuButton
        label="Attach"
        testID="composer-attach"
        size={48}
        disabled={disabled}
        items={['Photos', 'Camera', 'Files'].map((label) => ({
          id: label,
          label,
          symbol: '',
          run: () => pick(label),
        }))}
      />,
    ),
  );
}
function click(label: string) {
  const button = [...host.querySelectorAll<HTMLElement>('button, [role=button]')].find(
    (b) => b.getAttribute('aria-label') === label || b.textContent === label,
  );
  expect(button).toBeDefined();
  act(() => button!.click());
}
it('opens a three-item M3 menu once and dismisses without picking or extra feedback', () => {
  render();
  click('Attach');
  click('Attach');
  expect(haptic).toHaveBeenCalledExactlyOnceWith('menu');
  expect([...host.querySelectorAll('[data-menu-item]')].map((e) => e.textContent)).toEqual([
    'Photos',
    'Camera',
    'Files',
  ]);
  click('dismiss');
  expect(pick).not.toHaveBeenCalled();
  expect(haptic).toHaveBeenCalledOnce();
  expect(host.querySelector('section')).toBeNull();
});
it('closes and dispatches each source without a second selection haptic', () => {
  render();
  for (const label of ['Photos', 'Camera', 'Files']) {
    click('Attach');
    click(label);
    expect(host.querySelector('section')).toBeNull();
  }
  expect(pick.mock.calls).toEqual([['Photos'], ['Camera'], ['Files']]);
  expect(haptic).toHaveBeenCalledTimes(3);
});
it('does not open, select or vibrate while attachment capacity is exhausted', () => {
  render(true);
  click('Attach');
  expect(host.querySelector('section')).toBeNull();
  expect(pick).not.toHaveBeenCalled();
  expect(haptic).not.toHaveBeenCalled();
});

vi.mock('expo-symbols', () => ({
  SymbolView: ({ name }: { name: { android: string } }) =>
    createElement('i', { 'data-symbol': name.android }),
}));
