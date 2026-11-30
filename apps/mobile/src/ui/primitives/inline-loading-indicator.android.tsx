import { LoadingIndicator } from '@expo/ui/jetpack-compose';
import { semantics, size as boxSize } from '@expo/ui/jetpack-compose/modifiers';
import type { ColorValue } from 'react-native';

import { useDesignTheme } from '../design/theme';
import { loadingIndicator } from '../design/tokens';
import { useStrings } from '../strings';
import type { LoadingIndicatorSize } from './loading-indicator';

export function InlineLoadingIndicator({
  color,
  accessibilityLabel,
  size = 'control',
}: {
  color?: ColorValue | undefined;
  accessibilityLabel?: string | undefined;
  size?: LoadingIndicatorSize | 'label';
}) {
  const t = useStrings();
  const theme = useDesignTheme();
  const box = loadingIndicator[size];
  return (
    <LoadingIndicator
      color={color ?? theme.color.accentText}
      modifiers={[
        boxSize(box, box),
        semantics({ contentDescription: accessibilityLabel ?? t.loading }),
      ]}
    />
  );
}
