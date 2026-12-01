import { useRootNavigationState } from 'expo-router';
import { useNavigationState, useRoute } from 'expo-router/react-navigation';

import { useChatTabBar } from '../interface-preferences';
import { chatHidesTabBar, pushedOverRoot, type NavState } from './chat-tab-bar';

export function useChatHidesTabBar(): boolean {
  const shown = useChatTabBar();
  return chatHidesTabBar(useRootNavigationState() as NavState | undefined, shown);
}

export function useTabBarInScreen(): boolean {
  const shown = useChatTabBar();
  const { key } = useRoute();
  const pushed = useNavigationState((state) => pushedOverRoot(state as NavState, key));
  return shown || !pushed;
}
