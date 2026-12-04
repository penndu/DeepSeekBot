import { useCallback, useRef, useState } from 'react';
import { Platform, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useSharedValue, withSpring, type SharedValue } from 'react-native-reanimated';

import { spring } from '../design/motion';
import { pullToCompose } from '../design/tokens';
import { haptic } from '../haptics';
import { atLatest, distanceFromLatest } from './follow-latest';

type ScrollEvent = NativeSyntheticEvent<NativeScrollEvent>;

export function pulledPast(offset: number, from: number): number {
  return Math.max(0, offset - from);
}

function measure(event: ScrollEvent, inverted: boolean) {
  const native = event.nativeEvent;
  return {
    offset: inverted ? -native.contentOffset.y : native.contentOffset.y,
    distance: distanceFromLatest(
      {
        content: native.contentSize?.height ?? 0,
        layout: native.layoutMeasurement?.height ?? 0,
        offset: native.contentOffset.y,
      },
      inverted,
    ),
  };
}

export type PullToCompose = {
  progress: SharedValue<number>;
  ready: boolean;
  onScrollBeginDrag(event: ScrollEvent): void;
  onScroll(event: ScrollEvent): void;
  onScrollEndDrag(event: ScrollEvent): void;
};

export function usePullToCompose({
  enabled,
  inverted = false,
  onCompose,
}: {
  enabled: boolean;
  inverted?: boolean;
  onCompose(): void;
}): PullToCompose {
  const threshold = Platform.OS === 'android' ? pullToCompose.stretch : pullToCompose.threshold;
  const from = useRef<number | undefined>(undefined);
  const past = useRef(false);
  const [ready, setReady] = useState(false);
  const progress = useSharedValue(0);

  const reach = useCallback((next: boolean) => {
    if (next === past.current) return;
    past.current = next;
    setReady(next);
    if (next) haptic('pull');
  }, []);

  const onScrollBeginDrag = useCallback(
    (event: ScrollEvent) => {
      const { offset, distance } = measure(event, inverted);
      from.current = enabled && atLatest(distance) ? offset : undefined;
    },
    [enabled, inverted],
  );

  const onScroll = useCallback(
    (event: ScrollEvent) => {
      if (from.current === undefined) return;
      const pulled = pulledPast(measure(event, inverted).offset, from.current);
      progress.value = Math.min(1, pulled / threshold);
      reach(pulled >= threshold);
    },
    [inverted, progress, threshold, reach],
  );

  const onScrollEndDrag = useCallback(
    (event: ScrollEvent) => {
      if (from.current === undefined) return;
      const composes = pulledPast(measure(event, inverted).offset, from.current) >= threshold;
      from.current = undefined;
      progress.value = withSpring(0, spring.release);
      reach(false);
      if (enabled && composes) onCompose();
    },
    [enabled, inverted, threshold, onCompose, progress, reach],
  );

  return { progress, ready, onScrollBeginDrag, onScroll, onScrollEndDrag };
}
