// @vitest-environment jsdom
import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { createRequire, Module } = await import('node:module');
  const local = createRequire(import.meta.url);
  for (const name of ['copy', 'share', 'reply', 'feedback']) {
    const path = local.resolve(`../assets/row-icons/${name}.xml`);
    const asset = new Module(path);
    asset.exports = name;
    local.cache[path] = asset;
  }
});

vi.mock('react-native', async () => ({
  ...(await import('./react-native-shim')),
  View: ({ style, children }: { style: object; children: ReactNode }) =>
    createElement('div', { style }, children),
  Platform: { OS: 'android', select: (options: { android?: unknown }) => options.android },
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 24, left: 0 }),
}));
vi.mock('../src/ui/primitives/chat-keyboard', async () => ({
  ChatIslandInset: (await import('react')).createContext(88),
}));
vi.mock('@expo/ui/jetpack-compose', () => {
  const pass = ({ children }: { children?: ReactNode }) => children ?? null;
  return { Host: pass, Row: pass, HorizontalFloatingToolbar: pass };
});
vi.mock('@expo/ui/jetpack-compose/modifiers', () => ({ testID: (id: string) => ({ id }) }));
vi.mock('../src/ui/primitives/material-icon-button.android', () => ({
  MaterialIconButton: ({
    label,
    disabled,
    onPress,
  }: {
    label: string;
    disabled: boolean;
    onPress(): void;
  }) => createElement('button', { disabled, onClick: onPress }, label),
}));

import { SelectionToolbar } from '../src/ui/chat/selection-toolbar.android';
import { t } from '../src/ui/strings';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root | undefined;
afterEach(() => act(() => root?.unmount()));

function mount(props: Parameters<typeof SelectionToolbar>[0]) {
  const view = document.createElement('div');
  root = createRoot(view);
  act(() => root?.render(createElement(SelectionToolbar, props)));
  return [...view.querySelectorAll('button')];
}

it('holds every selection action with its label and disabled state', () => {
  const onCopy = vi.fn();
  const buttons = mount({
    count: 2,
    onCopy,
    onScreenshot: vi.fn(),
    reply: { onPress: undefined },
    feedback: { onPress: vi.fn() },
  });
  expect(buttons.map((button) => [button.textContent, button.disabled])).toEqual([
    [t.reply.action, true],
    [t.copy, false],
    [t.feedback.screenshot, false],
    [t.messageSelection.feedback, false],
  ]);
  act(() => buttons[1]!.click());
  expect(onCopy).toHaveBeenCalledOnce();
});

it('disables copy and screenshot with nothing selected and leaves out missing actions', () => {
  const buttons = mount({ count: 0, onCopy: vi.fn(), onScreenshot: vi.fn() });
  expect(buttons.map((button) => [button.textContent, button.disabled])).toEqual([
    [t.copy, true],
    [t.feedback.screenshot, true],
  ]);
});

it('stays inside its parent, because Compose gets no touches outside it', () => {
  const view = document.createElement('div');
  const other = createRoot(view);
  act(() =>
    other.render(
      createElement(SelectionToolbar, { count: 1, onCopy: vi.fn(), onScreenshot: vi.fn() }),
    ),
  );
  const { style } = view.firstElementChild as HTMLElement;
  expect([style.position, style.bottom, style.marginBottom]).toEqual(['absolute', '32px', '']);
  act(() => other.unmount());
});
