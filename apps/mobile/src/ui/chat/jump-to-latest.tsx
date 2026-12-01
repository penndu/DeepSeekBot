import { Platform, View } from 'react-native';

import { Pressable } from '../primitives/press';
import { useDesignTheme } from '../design/theme';
import { radius, space } from '../design/tokens';
import { badgeCount } from '../primitives/badge-count';
import { Text } from '../primitives/text';
import { ChevronDownIcon } from '../shell/icons';
import { useLiquidGlass } from '../primitives/drawer-material';
import { ComposerCircleButton, composerBar } from './composer-chrome';
import { useStrings } from '../strings';

export function JumpToLatest({ unseen, onPress }: { unseen: number; onPress(): void }) {
  const t = useStrings();
  const theme = useDesignTheme();
  const badge = theme.type.meta.line;
  const glass = useLiquidGlass();
  const label = unseen > 0 ? t.unseenLatest(unseen) : t.jumpToLatest;
  const count =
    unseen > 0 ? (
      <View
        style={{
          position: 'absolute',
          top: -space.x2,
          right: -space.x2,
          minWidth: badge,
          height: badge,
          borderRadius: radius.round,
          paddingHorizontal: space.x2,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.color.accent,
        }}
      >
        <Text variant="meta" tone="onAccent" strong>
          {badgeCount(unseen)}
        </Text>
      </View>
    ) : null;
  if (Platform.OS === 'ios' || glass)
    return (
      <View>
        <ComposerCircleButton
          symbol="chevron.down"
          testID="jump-to-latest"
          label={label}
          size={Math.max(theme.touch, composerBar(theme) - space.x2)}
          onPress={onPress}
        >
          <ChevronDownIcon color={theme.color.fg} size={theme.type.body.line} />
        </ComposerCircleButton>
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{ position: 'absolute', top: 0, right: 0 }}
        >
          {count}
        </View>
      </View>
    );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={space.x2}
      style={({ pressed }) => ({
        width: theme.touch,
        height: theme.touch,
        borderRadius: radius.round,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? theme.layer.raised.pressed : theme.tone.field.fill,
      })}
    >
      <ChevronDownIcon color={theme.color.fg} size={theme.type.body.line} />
      {count}
    </Pressable>
  );
}
