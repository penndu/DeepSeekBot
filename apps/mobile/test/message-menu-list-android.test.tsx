// @vitest-environment jsdom
import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';

type GroupProps = {
  items: readonly { emoji: string; label: string; checked: boolean }[];
  columns: number;
  onReaction(event: { nativeEvent: { emoji: string; checked: boolean } }): void;
};
const group = vi.hoisted(() => ({ props: undefined as GroupProps | undefined }));
vi.mock('react-native', async () => ({
  ...(await import('./react-native-shim')),
  Platform: { OS: 'android', select: (options: { android?: unknown }) => options.android },
}));
vi.mock('react-native-reanimated', () => import('./reanimated-shim'));
vi.mock('../src/ui/primitives/system-symbol', () => ({ SystemSymbol: () => null }));
vi.mock('../src/ui/chat/message-menu-icon', () => ({ MessageMenuIcon: () => null }));
vi.mock('../src/ui/primitives/expressive-view', () => ({
  expressiveView: (name: string) =>
    name === 'ExpressiveReactionGroupView'
      ? (props: GroupProps) => {
          group.props = props;
          return null;
        }
      : undefined,
}));
vi.mock('@expo/ui/jetpack-compose', async () => ({
  ...(await import('./compose-menu-shim')).components,
  Box: ({ children }: { children?: ReactNode }) => children ?? null,
}));
vi.mock(
  '@expo/ui/jetpack-compose/modifiers',
  async () => (await import('./compose-menu-shim')).modifiers,
);

import {
  MessageMenuList,
  inlineReactions,
  reactionMenuWidth,
} from '../src/ui/chat/message-menu-list.android';
import { resolveTheme } from '../src/ui/design/resolve-theme';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root | undefined;
afterEach(() => act(() => root?.unmount()));

const theme = resolveTheme('light', {}, 'android');

function mount(width: number) {
  const handlers = { onAction: vi.fn(), onReact: vi.fn() };
  const view = document.createElement('div');
  root = createRoot(view);
  act(() =>
    root?.render(
      createElement(MessageMenuList, {
        width,
        time: 'Today 9:30',
        header: undefined,
        actions: [{ key: 'copy', label: 'Copy' }],
        reactions: [{ emoji: '🔥', label: 'Remove your 🔥', checked: true }],
        ...handlers,
      }),
    ),
  );
  return { view, ...handlers };
}

it('draws the actions as native menu items under the time', () => {
  const { view, onAction } = mount(380);
  expect(view.textContent).toContain('Today 9:30');
  act(() => view.querySelector<HTMLElement>('[data-menu-item]')?.click());
  expect(onAction).toHaveBeenCalledWith({ key: 'copy', label: 'Copy' });
});

it('ends the menu with the reaction group and passes its choice on', () => {
  const { onReact } = mount(380);
  expect(inlineReactions()).toBe(true);
  expect(group.props?.items).toEqual([{ emoji: '🔥', label: 'Remove your 🔥', checked: true }]);
  group.props?.onReaction({ nativeEvent: { emoji: '🔥', checked: false } });
  expect(onReact).toHaveBeenCalledWith('🔥', false);
});

it('keeps every reaction at the touch size on a narrow screen', () => {
  for (const available of [300, 328, 380, 600]) {
    mount(available);
    const columns = group.props!.columns;
    expect(reactionMenuWidth(theme, available)).toBeLessThanOrEqual(available);
    expect(columns * theme.touch).toBeLessThan(reactionMenuWidth(theme, available));
    act(() => root?.unmount());
  }
  mount(380);
  expect(group.props?.columns).toBe(7);
  act(() => root?.unmount());
  mount(328);
  expect(group.props?.columns).toBe(5);
});
