import { use } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { useDesignTheme } from '../design/theme';
import { edgeFadeShape, radius } from '../design/tokens';
import { EdgeFade } from './header-chrome';
import { HistoryChromeContext } from './history-chrome-context';

const CORNER = radius.xl;

function Corner({ side, color }: { side: 'left' | 'right'; color: string }) {
  return (
    <View style={{ position: 'absolute', bottom: -CORNER, [side]: 0 }}>
      <Svg width={CORNER} height={CORNER}>
        <Path
          d={
            side === 'left'
              ? `M0 0H${CORNER}A${CORNER} ${CORNER} 0 0 0 0 ${CORNER}Z`
              : `M${CORNER} 0H0A${CORNER} ${CORNER} 0 0 1 ${CORNER} ${CORNER}Z`
          }
          fill={color}
        />
      </Svg>
    </View>
  );
}

export function ChatHeaderSurface({ height, solid }: { height: number; solid: number }) {
  const theme = useDesignTheme();
  const history = use(HistoryChromeContext);
  const lift = history?.reduced ? 0 : height + CORNER;
  const band = useAnimatedStyle(() => {
    const hidden = history?.hidden.value ?? 0;
    return { opacity: 1 - hidden, transform: [{ translateY: -hidden * lift }] };
  });
  const chrome = theme.tone.chrome.fill;
  return (
    <View
      pointerEvents="none"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{ position: 'absolute', top: 0, left: 0, right: 0, height }}
    >
      <EdgeFade
        edge="top"
        height={height}
        cover={solid}
        solid={0}
        color={theme.color.base}
        shape={edgeFadeShape}
      />
      <Animated.View
        style={[
          { position: 'absolute', top: 0, left: 0, right: 0, height, backgroundColor: chrome },
          band,
        ]}
      >
        <Corner side="left" color={chrome} />
        <Corner side="right" color={chrome} />
      </Animated.View>
    </View>
  );
}
