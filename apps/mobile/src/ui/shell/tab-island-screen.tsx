import type { ReactNode } from 'react';

import { ChatIslandInset } from '../primitives/chat-keyboard';
import { TabBarSwipeBack } from './tab-bar-swipe-back';
import { useTabChrome } from './tab-chrome';
import { TabScreen } from './tab-island-screen-context';
import { useTabBarInScreen } from './use-chat-tab-bar';

export function TabIslandScreen({ children }: { children: ReactNode }) {
  const chrome = useTabChrome();
  return (
    <TabScreen value={chrome !== undefined}>
      <ChatIslandInset value={chrome?.islandTop ?? 0}>{children}</ChatIslandInset>
    </TabScreen>
  );
}

export function ChatIslandScreen({ children }: { children: ReactNode }) {
  const chrome = useTabChrome();
  const bar = useTabBarInScreen();
  return (
    <TabScreen value={chrome !== undefined}>
      <ChatIslandInset value={bar ? (chrome?.islandTop ?? 0) : 0}>{children}</ChatIslandInset>
      {bar ? null : <TabBarSwipeBack />}
    </TabScreen>
  );
}
