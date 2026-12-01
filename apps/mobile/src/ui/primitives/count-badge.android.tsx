import { Badge, Host, Text } from '@expo/ui/jetpack-compose';
import { View } from 'react-native';

import { hostTheme } from '../design/material-tokens';
import { useDesignTheme } from '../design/theme';
import { cornerBadge } from '../design/tokens';
import { badgeCount } from './badge-count';
import type { CountBadgeTone } from './count-badge';

export type { CountBadgeTone } from './count-badge';

function useBadgeColors(tone: CountBadgeTone) {
  const theme = useDesignTheme();
  return tone === 'needs-you'
    ? {
        containerColor: theme.color.warning,
        contentColor: theme.color.onWarning,
      }
    : tone === 'unread'
      ? { containerColor: theme.color.accent, contentColor: theme.color.onAccent }
      : { containerColor: theme.color.field, contentColor: theme.color.muted };
}

export function MaterialCountBadge({
  count,
  tone,
  fontSize,
}: {
  count: number;
  tone: CountBadgeTone;
  fontSize?: number;
}) {
  return (
    <Badge {...useBadgeColors(tone)}>
      <Text {...(fontSize === undefined ? {} : { style: { fontSize } })}>{badgeCount(count)}</Text>
    </Badge>
  );
}

export function MaterialDotBadge({ tone }: { tone: CountBadgeTone }) {
  return <Badge {...useBadgeColors(tone)} />;
}

export function CountBadge({
  count,
  tone,
  compact = false,
}: {
  count: number;
  tone: CountBadgeTone;
  label?: string;
  compact?: boolean;
  maxFontSizeMultiplier?: number | undefined;
}) {
  const theme = useDesignTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
    >
      <Host matchContents {...hostTheme(theme)}>
        <MaterialCountBadge
          count={count}
          tone={tone}
          {...(compact
            ? {
                fontSize:
                  (cornerBadge.materialLabel *
                    Math.min(theme.fontScale, cornerBadge.maxTextScale)) /
                  theme.fontScale,
              }
            : {})}
        />
      </Host>
    </View>
  );
}
