import { Host, LoadingIndicator as ComposeLoadingIndicator } from '@expo/ui/jetpack-compose';
import { fillMaxSize } from '@expo/ui/jetpack-compose/modifiers';
import { ActivityIndicator, View, type ColorValue } from 'react-native';

import { hostTheme } from '../design/material-tokens';
import { useDesignTheme } from '../design/theme';
import { loadingIndicator } from '../design/tokens';
import { useStrings } from '../strings';
import { useComposeTree } from './compose-tree';
import { InlineLoadingIndicator } from './inline-loading-indicator.android';
import type { LoadingIndicatorSize } from './loading-indicator';

export function LoadingIndicator({
  color,
  accessibilityLabel,
  size = 'page',
  presenting = false,
}: {
  color?: ColorValue;
  accessibilityLabel?: string;
  size?: LoadingIndicatorSize;
  presenting?: boolean;
}) {
  const t = useStrings();
  const theme = useDesignTheme();
  const box = loadingIndicator[size];
  const tint = color ?? theme.color.accentText;
  const tree = useComposeTree();
  if (presenting)
    return (
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={accessibilityLabel ?? t.loading}
        style={{ width: box, height: box, alignSelf: 'center', justifyContent: 'center' }}
      >
        <ActivityIndicator color={tint} size={size === 'page' ? 'large' : 'small'} />
      </View>
    );
  if (tree !== undefined)
    return (
      <InlineLoadingIndicator size={size} color={tint} accessibilityLabel={accessibilityLabel} />
    );
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel ?? t.loading}
      style={{ width: box, height: box, alignSelf: 'center' }}
    >
      <View importantForAccessibility="no-hide-descendants" pointerEvents="none">
        <Host {...hostTheme(theme)} style={{ width: box, height: box }}>
          <ComposeLoadingIndicator color={tint} modifiers={[fillMaxSize()]} />
        </Host>
      </View>
    </View>
  );
}
