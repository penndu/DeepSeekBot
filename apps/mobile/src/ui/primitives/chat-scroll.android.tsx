import { useAnimatedStyle } from 'react-native-reanimated';

import type { ChatKeyboardCoordination } from './chat-scroll';
import { useChatBottom } from './chat-keyboard';
import { useIslandKeyboardLift, useKeyboardChatScroll } from './keyboard-chat-scroll';

export function useChatScrollAdapter(keyboard: ChatKeyboardCoordination, held: boolean) {
  const { island } = useChatBottom();
  return useKeyboardChatScroll(keyboard, held, {
    inverted: true,
    offset: island,
    inset: 0,
    floor: island,
  });
}

export function useChatOverlayStyle() {
  const lift = useIslandKeyboardLift(useChatBottom().island);
  return useAnimatedStyle(() => ({ transform: [{ translateY: -lift.value }] }));
}

export function useTimelineIslandFloor(): number {
  return useChatBottom().island;
}
