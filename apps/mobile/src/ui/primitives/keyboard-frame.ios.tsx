import type { ReactNode } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import {
  KeyboardAvoidingView,
  KeyboardProvider,
  KeyboardStickyView,
  useKeyboardState,
} from 'react-native-keyboard-controller';

import {
  chatKeyboardOffset,
  composerKeyboardGap,
  nativeChatKeyboard,
  useChatBottom,
} from './chat-keyboard';
import { useComposerDrop } from './composer-drop';
import type { KeyboardChatFrameProps } from './keyboard-frame';

function usePaddedListBottomSafeArea(): number {
  const bottom = useChatBottom().safe;
  const open = useKeyboardState((state) => state.isVisible);
  return open ? 0 : bottom;
}

function useStickyListBottomSafeArea(): number {
  return useChatBottom().safe;
}

export const useListBottomSafeArea = nativeChatKeyboard
  ? useStickyListBottomSafeArea
  : usePaddedListBottomSafeArea;

export function KeyboardRoot({ children }: { children: ReactNode }) {
  return <KeyboardProvider>{children}</KeyboardProvider>;
}

function StickyChatFrame({
  children,
  composer,
  background,
  backgroundColor,
  onMount,
  onComposerLayout,
}: KeyboardChatFrameProps) {
  const bottom = useChatBottom();
  const lowered = useComposerDrop(bottom.island);
  return (
    <View ref={onMount} style={{ flex: 1, backgroundColor }}>
      {background}
      <View style={{ flex: 1, marginBottom: bottom.island - lowered.settled }}>
        <View style={{ flex: 1 }}>{children}</View>
        <KeyboardStickyView
          offset={{ closed: 0, opened: chatKeyboardOffset(bottom) - lowered.settled }}
          onLayout={onComposerLayout}
          style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}
        >
          <Animated.View style={lowered.style}>{composer}</Animated.View>
        </KeyboardStickyView>
      </View>
    </View>
  );
}

function PaddedChatFrame({
  children,
  composer,
  background,
  backgroundColor,
  onMount,
  onComposerLayout,
}: KeyboardChatFrameProps) {
  const bottom = useChatBottom();
  const lowered = useComposerDrop(bottom.island);
  return (
    <View ref={onMount} style={{ flex: 1, backgroundColor }}>
      {background}
      <KeyboardAvoidingView
        style={{ flex: 1, marginBottom: bottom.island - lowered.settled }}
        behavior="padding"
        keyboardVerticalOffset={-composerKeyboardGap(bottom.safe)}
      >
        <View style={{ flex: 1 }}>
          {children}
          <Animated.View
            onLayout={onComposerLayout}
            style={[{ position: 'absolute', left: 0, right: 0, bottom: 0 }, lowered.style]}
          >
            {composer}
          </Animated.View>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

export const KeyboardChatFrame = nativeChatKeyboard ? StickyChatFrame : PaddedChatFrame;
