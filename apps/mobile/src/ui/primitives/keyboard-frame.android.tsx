import type { ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { KeyboardProvider } from 'react-native-keyboard-controller';

import { useChatBottom } from './chat-keyboard';
import { useIslandKeyboardLift } from './keyboard-chat-scroll';
import type { KeyboardChatFrameProps } from './keyboard-frame';

export function useListBottomSafeArea(): number {
  return 0;
}

export function KeyboardRoot({ children }: { children: ReactNode }) {
  return (
    <KeyboardProvider statusBarTranslucent navigationBarTranslucent>
      {children}
    </KeyboardProvider>
  );
}

export function KeyboardChatFrame({
  children,
  composer,
  background,
  backgroundColor,
  onMount,
  onComposerLayout,
}: KeyboardChatFrameProps) {
  const lift = useIslandKeyboardLift(useChatBottom().island);
  const follow = useAnimatedStyle(() => ({ transform: [{ translateY: -lift.value }] }));
  return (
    <View ref={onMount} style={{ flex: 1, backgroundColor }}>
      {background}
      <View style={{ flex: 1 }}>{children}</View>
      <Animated.View
        onLayout={onComposerLayout}
        style={[{ position: 'absolute', left: 0, right: 0, bottom: 0 }, follow]}
      >
        {composer}
      </Animated.View>
    </View>
  );
}
