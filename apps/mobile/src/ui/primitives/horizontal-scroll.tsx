import { useContext, useState } from 'react';
import { Platform, ScrollView, View, type ScrollViewProps } from 'react-native';

import { ReplySwipeBlocker } from '../chat/reply-swipe-context';

export function overflowsHorizontally(content: number, viewport: number): boolean {
  return viewport > 0 && content > viewport + 0.5;
}

export function claimsResponder(platform: string, blocked: boolean, overflows: boolean): boolean {
  return platform === 'android' && !blocked && overflows;
}

export function HorizontalScroll({ children, ...props }: ScrollViewProps) {
  const Blocker = useContext(ReplySwipeBlocker);
  const [viewport, setViewport] = useState(0);
  const [content, setContent] = useState(0);
  const overflows = overflowsHorizontally(content, viewport);
  const claim = claimsResponder(Platform.OS, Blocker !== undefined, overflows);
  const view = (
    <ScrollView
      horizontal
      {...props}
      onLayout={(event) => {
        setViewport(event.nativeEvent.layout.width);
        props.onLayout?.(event);
      }}
      onContentSizeChange={(width, height) => {
        setContent(width);
        props.onContentSizeChange?.(width, height);
      }}
    >
      <View testID="horizontal-scroll-content" onStartShouldSetResponder={() => claim}>
        {children}
      </View>
    </ScrollView>
  );
  return Blocker === undefined ? view : <Blocker blocking={overflows}>{view}</Blocker>;
}
