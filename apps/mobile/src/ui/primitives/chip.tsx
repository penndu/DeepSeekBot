import { Platform } from 'react-native';
import { Pressable } from './press';
import { capsuleRadius } from '../design/large-text-fallback';
import { useDesignTheme } from '../design/theme';
import { surfaceEdge } from '../design/surface-edge';
import { space } from '../design/tokens';
import { Text } from './text';
import { useStrings } from '../strings';

export interface ChipProps {
  label: string;
  testID?: string | undefined;
  count?: number | undefined;
  selected: boolean;
  onPress(): void;
  disabled?: boolean | undefined;
}

export function Chip({ label, testID, count, selected, onPress, disabled = false }: ChipProps) {
  const t = useStrings();
  const theme = useDesignTheme();
  const android = Platform.OS === 'android';
  const height = theme.type.body.line + space.x3 * 2;
  const slop = Math.max(0, (theme.touch - height) / 2);
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      accessibilityLabel={count === undefined ? label : t.filterChip(label, count)}
      hitSlop={{ top: slop, bottom: slop }}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: height,
        paddingVertical: space.x3,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.x2,
        paddingHorizontal: space.x4,
        borderRadius: capsuleRadius(theme.fontScale),
        ...surfaceEdge(selected ? theme.color.accent : theme.layer.canvas.edge),
        backgroundColor: selected
          ? android
            ? theme.tone.selected.fill
            : theme.layer.canvas.chosen
          : pressed
            ? theme.layer.canvas.pressed
            : android
              ? theme.tone.chrome.fill
              : theme.layer.canvas.fill,
      })}
    >
      <Text variant="label" strong={selected} style={{ flexShrink: 1 }}>
        {label}
      </Text>
      {count === undefined ? null : (
        <Text variant="meta" tone="muted">
          {String(count)}
        </Text>
      )}
    </Pressable>
  );
}
