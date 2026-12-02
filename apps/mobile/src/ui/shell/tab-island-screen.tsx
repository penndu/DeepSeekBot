import type { ReactNode } from 'react';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';

import { ChatIslandInset } from '../primitives/chat-keyboard';
import { TabBarSwipeBack } from './tab-bar-swipe-back';
import { useTabChrome } from './tab-chrome';
import { TabScreen } from './tab-island-screen-context';
import { useTabBarInScreen } from './use-chat-tab-bar';
import { useWindowInsets } from './window-insets';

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
  const insets = useSafeAreaInsets();
  const { bottom: windowBottom } = useWindowInsets();
  const bottom = bar ? insets.bottom : windowBottom;
  return (
    <TabScreen value={chrome !== undefined}>
      <SafeAreaInsetsContext value={{ ...insets, bottom }}>
        <ChatIslandInset value={bar ? (chrome?.islandTop ?? 0) : 0}>{children}</ChatIslandInset>
      </SafeAreaInsetsContext>
      {bar ? null : <TabBarSwipeBack />}
    </TabScreen>
  );
}
