import { View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { Pressable } from './press';
import { useDesignTheme } from '../design/theme';
import { spring, springy } from '../design/motion';
import { floatingFill, surfaceEdge } from '../design/surface-edge';
import { radius, rowFill, space } from '../design/tokens';
import { Text } from './text';

export type UndoNotice = {
  id: number;
  message: string;
  undoLabel?: string;
  undo?(): void;
};

export function UndoBar({
  notice,
  bottom,
  onDone,
}: {
  notice: UndoNotice | undefined;
  bottom: number;
  onDone(id: number): void;
}) {
  const theme = useDesignTheme();
  if (notice === undefined) return null;
  return (
    <Animated.View
      key={notice.id}
      entering={springy(FadeIn.springify(), spring.effects.fast)}
      exiting={springy(FadeOut.springify(), spring.effects.fast)}
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        left: space.x5,
        right: space.x5,
        bottom: bottom + space.x3,
      }}
    >
      <View
        testID="undo-bar"
        accessibilityLiveRegion="polite"
        style={{
          minHeight: theme.touch,
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.x3,
          paddingLeft: space.x5,
          paddingRight: space.x2,
          paddingVertical: space.x2,
          borderRadius: radius.lg,
          ...surfaceEdge(theme.layer.raised.edge),
          backgroundColor: floatingFill(theme, theme.layer.raised.fill),
        }}
      >
        <Text style={rowFill}>{notice.message}</Text>
        {notice.undo === undefined ? null : (
          <Pressable
            testID="undo-bar-undo"
            accessibilityRole="button"
            accessibilityLabel={notice.undoLabel}
            onPress={() => {
              notice.undo?.();
              onDone(notice.id);
            }}
            style={({ pressed }) => ({
              minHeight: theme.touch,
              justifyContent: 'center',
              paddingHorizontal: space.x3,
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <Text variant="label" tone="accent" strong>
              {notice.undoLabel}
            </Text>
          </Pressable>
        )}
      </View>
    </Animated.View>
  );
}
