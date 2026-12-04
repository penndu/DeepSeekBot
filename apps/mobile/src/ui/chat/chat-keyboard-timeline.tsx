import type { ReactElement, ReactNode, Ref } from 'react';
import {
  Platform,
  type LayoutChangeEvent,
  type ScrollViewProps,
  type ViewInstance,
} from 'react-native';
import Animated from 'react-native-reanimated';

import { space } from '../design/tokens';

import { useTimelineIslandFloor } from '../primitives/chat-scroll';
import type { useChannelViewport } from './channel-viewport';
import {
  ChatTimelineLoading,
  ChatTimelineOverlays,
  chatTimelineListLayout,
} from './chat-timeline-chrome';
import { usePullToCompose, type PullToCompose } from './pull-to-compose';
import { PullToComposeHint } from './pull-to-compose-hint';

type ChatViewport = ReturnType<typeof useChannelViewport>;

export type ChatKeyboardChrome = {
  headerOverlap: number;
  headerPadding: number;
  nativeSpacer: boolean;
};

export type ChatKeyboardListLayout = ReturnType<typeof chatTimelineListLayout> & {
  renderScrollComponent: ((props: ScrollViewProps) => ReactElement) | undefined;
};

export const timelineRowGap = space.x3;

export function timelineRowSpacing() {
  return { paddingTop: timelineRowGap } as const;
}

export type ChatKeyboardCompose = { enabled: boolean; hint?: boolean; onCompose(): void };

const noCompose: ChatKeyboardCompose = { enabled: false, onCompose: () => {} };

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
  compose = noCompose,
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
  compose?: ChatKeyboardCompose;
  list(layout: ChatKeyboardListLayout, pull: PullToCompose): ReactNode;
}) {
  const islandFloor = useTimelineIslandFloor();
  const android = Platform.OS === 'android';
  const pull = usePullToCompose({
    enabled: compose.enabled,
    inverted: android,
    onCompose: compose.onCompose,
  });
  const { headerOverlap, headerPadding, nativeSpacer } = chrome;
  return (
    <Animated.View style={{ flex: 1 }} onLayout={latest.onViewportLayout}>
      {list(
        {
          renderScrollComponent: latest.renderScrollComponent,
          ...chatTimelineListLayout({
            ...chrome,
            viewportHeight,
            composerHeight,
            islandFloor,
            ready,
          }),
        },
        pull,
      )}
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
          {!android && (compose.hint ?? compose.enabled) ? (
            <PullToComposeHint
              progress={pull.progress}
              ready={pull.ready}
              bottom={composerHeight + space.x3}
            />
          ) : null}
          {overlayChildren}
        </ChatTimelineOverlays>
      </Animated.View>
    </Animated.View>
  );
}
