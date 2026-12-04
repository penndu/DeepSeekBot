import { Platform, StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { scrollEdgeReveal } from '../chat/edge-fade';
import { EdgeFade } from '../chat/header-chrome';
import { useDesignTheme } from '../design/theme';
import { space } from '../design/tokens';
import { useTabChrome } from './tab-chrome';
import { systemGlass } from '../surface/system-surface';

export function ListEdgeFades({ scrollOffset }: { scrollOffset: SharedValue<number> }) {
  const theme = useDesignTheme();
  const chrome = useTabChrome();
  const floats = Platform.OS === 'ios' ? systemGlass() : Platform.OS !== 'android';
  const band = floats ? (chrome?.islandTop ?? 0) : 0;
  const bottom = useAnimatedStyle(() => ({ opacity: 1 - (chrome?.hidden.value ?? 0) }));
  const top = useAnimatedStyle(() => ({ opacity: scrollEdgeReveal(scrollOffset.value, space.x6) }));
  return (
    <>
      <Animated.View
        testID="list-top-fade"
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, top]}
      >
        <EdgeFade edge="top" height={space.x6} color={theme.color.base} />
      </Animated.View>
      {band > 0 ? (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, bottom]}>
          <EdgeFade
            edge="bottom"
            height={band + space.x6}
            cover={band}
            solid={0}
            color={theme.color.base}
          />
        </Animated.View>
      ) : null}
    </>
  );
}
