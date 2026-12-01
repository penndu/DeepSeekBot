import { useMemo, useRef, type ComponentProps } from 'react';
import type { FlatList, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import Animated from 'react-native-reanimated';

import { REVEAL_TOP, RevealContext, type RevealTarget } from './reveal-context';

export function RevealList<Item>(props: ComponentProps<typeof Animated.FlatList<Item>>) {
  const ref = useRef<FlatList<Item>>(null);
  const { rest, target } = useMemo(() => {
    let offset = 0;
    return {
      rest: ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
        offset = nativeEvent.contentOffset.y;
      },
      target: {
        top: REVEAL_TOP,
        reveal(delta) {
          offset = Math.max(0, offset + delta);
          ref.current?.scrollToOffset({ offset, animated: false });
        },
      } satisfies RevealTarget,
    };
  }, []);
  return (
    <RevealContext.Provider value={target}>
      <Animated.FlatList {...props} ref={ref} onScrollEndDrag={rest} onMomentumScrollEnd={rest} />
    </RevealContext.Provider>
  );
}
