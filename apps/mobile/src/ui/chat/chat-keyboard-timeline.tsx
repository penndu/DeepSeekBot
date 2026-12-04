import type { ReactElement, ReactNode, Ref } from 'react';
import type { LayoutChangeEvent, ScrollViewProps, ViewInstance } from 'react-native';
import Animated from 'react-native-reanimated';

import { useTimelineIslandFloor } from '../primitives/chat-scroll';
import type { useChannelViewport } from './channel-viewport';
import {
  ChatTimelineLoading,
  ChatTimelineOverlays,
  chatTimelineListLayout,
} from './chat-timeline-chrome';

type ChatViewport = ReturnType<typeof useChannelViewport>;

export type ChatKeyboardChrome = {
  headerOverlap: number;
  headerPadding: number;
  listSafeArea: number;
  nativeSpacer: boolean;
};

export type ChatKeyboardListLayout = ReturnType<typeof chatTimelineListLayout> & {
  renderScrollComponent: ((props: ScrollViewProps) => ReactElement) | undefined;
};

export function ChatKeyboardTimeline({
  latest,
  chrome,
  composerHeight,
  viewportHeight,
  ready,
  loading,
  fadeColor,
  overlayRef,
  overlayNativeID,
  onOverlayLayout,
  overlayChildren,
  list,
}: {
  latest: Pick<
    ChatViewport,
    | 'onViewportLayout'
    | 'overlayStyle'
    | 'renderScrollComponent'
    | 'pill'
    | 'away'
    | 'unseen'
    | 'jumpToLatest'
    | 'canRetry'
    | 'retry'
  >;
  chrome: ChatKeyboardChrome;
  composerHeight: number;
  viewportHeight: number;
  ready: boolean;
  loading: boolean;
  fadeColor: string;
  overlayRef?: Ref<ViewInstance>;
  overlayNativeID?: string;
  onOverlayLayout?: (event: LayoutChangeEvent) => void;
  overlayChildren?: ReactNode;
  list(layout: ChatKeyboardListLayout): ReactNode;
}) {
  const islandFloor = useTimelineIslandFloor();
  const { headerOverlap, headerPadding, nativeSpacer } = chrome;
  return (
    <Animated.View style={{ flex: 1 }} onLayout={latest.onViewportLayout}>
      {list({
        renderScrollComponent: latest.renderScrollComponent,
        ...chatTimelineListLayout({
          ...chrome,
          viewportHeight,
          composerHeight,
          islandFloor,
          ready,
        }),
      })}
      <Animated.View
        ref={overlayRef}
        nativeID={overlayNativeID}
        collapsable={false}
        pointerEvents="box-none"
        style={[
          { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
          latest.overlayStyle,
        ]}
        onLayout={onOverlayLayout}
      >
        {loading ? (
          <ChatTimelineLoading
            latest={latest}
            headerPadding={headerPadding}
            composerHeight={composerHeight}
          />
        ) : null}
        <ChatTimelineOverlays
          color={fadeColor}
          headerOverlap={headerOverlap}
          headerPadding={headerPadding}
          nativeSpacer={nativeSpacer}
          latest={latest}
          composerHeight={composerHeight}
          islandFloor={islandFloor}
        >
          {overlayChildren}
        </ChatTimelineOverlays>
      </Animated.View>
    </Animated.View>
  );
}
