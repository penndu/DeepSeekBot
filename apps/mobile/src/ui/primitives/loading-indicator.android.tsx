import {
  CircularProgressIndicator,
  Host,
  LoadingIndicator as ComposeLoadingIndicator,
} from '@expo/ui/jetpack-compose';
import { fillMaxSize, semantics, size as boxSize } from '@expo/ui/jetpack-compose/modifiers';
import { View, type ColorValue } from 'react-native';

import { hostTheme } from '../design/material-tokens';
import { useDesignTheme } from '../design/theme';
import { loadingIndicator } from '../design/tokens';
import { useStrings } from '../strings';
import { useComposeTree } from './compose-tree';
import type { LoadingIndicatorSize } from './loading-indicator';

export function LoadingIndicator({
  color,
  accessibilityLabel,
  size = 'page',
}: {
  color?: ColorValue;
  accessibilityLabel?: string;
  size?: LoadingIndicatorSize;
}) {
  const t = useStrings();
  const theme = useDesignTheme();
  const box = size === 'page' ? loadingIndicator.size : loadingIndicator.control;
  const tint = color ?? theme.color.accent;
  const tree = useComposeTree();
  if (tree !== undefined) {
    const modifiers = [
      boxSize(box, box),
      semantics({ contentDescription: accessibilityLabel ?? t.loading }),
    ];
    return size === 'page' ? (
      <ComposeLoadingIndicator color={tint} modifiers={modifiers} />
    ) : (
      <CircularProgressIndicator
        color={tint}
        strokeWidth={loadingIndicator.controlStroke}
        strokeCap="round"
        modifiers={modifiers}
      />
    );
  }
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel ?? t.loading}
      style={{ width: box, height: box, alignSelf: 'center' }}
    >
      <View importantForAccessibility="no-hide-descendants" pointerEvents="none">
        <Host {...hostTheme(theme)} style={{ width: box, height: box }}>
          {size === 'page' ? (
            <ComposeLoadingIndicator color={tint} />
          ) : (
            <CircularProgressIndicator
              color={tint}
              strokeWidth={loadingIndicator.controlStroke}
              strokeCap="round"
              modifiers={[fillMaxSize()]}
            />
          )}
        </Host>
      </View>
    </View>
  );
}
