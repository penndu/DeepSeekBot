// @vitest-environment jsdom
import { act, createElement, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

const fixture = vi.hoisted(() => ({ bar: true }));

vi.mock('react-native-safe-area-context', async () => {
  const { createContext, useContext } = await import('react');
  const inTabs = { top: 59, right: 0, bottom: 83, left: 0 };
  const SafeAreaInsetsContext = createContext(inTabs);
  return { SafeAreaInsetsContext, useSafeAreaInsets: () => useContext(SafeAreaInsetsContext) };
});
vi.mock('../src/ui/shell/window-insets', () => ({
  useWindowInsets: () => ({ top: 59, right: 0, bottom: 34, left: 0 }),
}));
vi.mock('../src/ui/shell/tab-chrome', () => ({
  useTabChrome: () => ({ hidden: { value: 0 }, islandTop: 83 }),
}));
vi.mock('../src/ui/shell/use-chat-tab-bar', () => ({ useTabBarInScreen: () => fixture.bar }));
vi.mock('../src/ui/shell/tab-bar-swipe-back', () => ({
  TabBarSwipeBack: () => createElement('i', { 'data-testid': 'swipe-back' }),
}));

import { useChatBottom } from '../src/ui/primitives/chat-keyboard';
import { ChatIslandScreen } from '../src/ui/shell/tab-island-screen';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

function Bottom() {
  const { safe, island } = useChatBottom();
  return <output>{`${safe}/${island}`}</output>;
}

async function first(node: ReactNode): Promise<HTMLElement> {
  const host = document.createElement('div');
  await act(async () => createRoot(host).render(node));
  return host;
}

it('rests the composer above the shown tab bar', async () => {
  fixture.bar = true;
  const host = await first(<ChatIslandScreen>{<Bottom />}</ChatIslandScreen>);
  expect(host.querySelector('output')?.textContent).toBe('0/83');
  expect(host.querySelector('[data-testid="swipe-back"]')).toBeNull();
});

it('gives the hidden bar space to the chat while the tab inset still holds the bar', async () => {
  fixture.bar = false;
  const host = await first(<ChatIslandScreen>{<Bottom />}</ChatIslandScreen>);
  expect(host.querySelector('output')?.textContent).toBe('34/0');
  expect(host.querySelector('[data-testid="swipe-back"]')).not.toBeNull();
});
