import { Host, Row, ToggleButton, Text as ComposeText } from '@expo/ui/jetpack-compose';
import {
  defaultMinSize,
  fillMaxWidth,
  selectableGroup,
  testID,
  weight,
} from '@expo/ui/jetpack-compose/modifiers';
import { View, useWindowDimensions } from 'react-native';

import { Pressable } from './press';
import { hostTheme } from '../design/material-tokens';
import { pressTint, useDesignTheme } from '../design/theme';
import { androidSettings, rowFill, space } from '../design/tokens';
import { RadioMark } from './radio-mark';
import { segmentCorners } from '../design/segment-corners';
import { segmentTestID } from './segment-test-id';
import type { SegmentedProps } from './segmented';
import { Text } from './text';
import { useSelectionFeedback } from '../selection-feedback';

const LABEL_SIZE = 14;
const BUTTON_PADDING = 32;

function labelWidth(text: string, fontScale: number): number {
  let ems = 0;
  for (const char of text) ems += (char.codePointAt(0) ?? 0) >= 0x2e80 ? 1 : 0.5;
  return ems * LABEL_SIZE * fontScale;
}

export function segmentsFit(labels: readonly string[], width: number, fontScale: number): boolean {
  const widest = Math.max(0, ...labels.map((text) => labelWidth(text, fontScale)));
  return (
    labels.length * (widest + BUTTON_PADDING) + Math.max(0, labels.length - 1) * space.x4 <=
    width - space.x5 * 2
  );
}

export function Segmented<T extends string>({
  label,
  options,
  value,
  on = 'canvas',
  onChange,
  disabled = false,
  testID: prefix,
}: SegmentedProps<T>) {
  const theme = useDesignTheme();
  const layer = theme.layer[on];
  const select = useSelectionFeedback(value, onChange);
  const { width, fontScale } = useWindowDimensions();
  if (
    !segmentsFit(
      options.map((option) => option.label),
      width,
      fontScale,
    )
  )
    return (
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
        style={{ gap: androidSettings.segmentGap }}
      >
        {options.map((option, index) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={option.value}
              testID={segmentTestID(prefix, option.value) ?? `button-group-${option.value}`}
              accessibilityRole="radio"
              accessibilityLabel={option.label}
              accessibilityState={{ checked: selected, disabled }}
              disabled={disabled}
              onPress={() => select(option.value)}
              android_ripple={{ color: pressTint(theme.color.fg) }}
              style={{
                minHeight: theme.touch,
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.x4,
                paddingHorizontal: space.x5,
                paddingVertical: space.x3,
                overflow: 'hidden',
                ...segmentCorners(index === 0, index === options.length - 1),
                backgroundColor: selected ? layer.chosen : layer.fill,
              }}
            >
              <RadioMark selected={selected} />
              <Text style={rowFill}>{option.label}</Text>
            </Pressable>
          );
        })}
      </View>
    );
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Host {...hostTheme(theme)} matchContents={{ vertical: true }} style={{ width: '100%' }}>
        <Row
          horizontalArrangement={{ spacedBy: space.x4 }}
          verticalAlignment="center"
          modifiers={[fillMaxWidth(), selectableGroup()]}
        >
          {options.map((option) => (
            <ToggleButton
              enabled={!disabled}
              key={option.value}
              checked={option.value === value}
              onCheckedChange={(checked) => {
                if (checked) select(option.value);
              }}
              modifiers={[
                weight(1),
                defaultMinSize({ minHeight: theme.touch }),
                testID(segmentTestID(prefix, option.value) ?? `button-group-${option.value}`),
              ]}
              colors={{
                checkedContainerColor: layer.chosen,
                checkedContentColor: theme.color.fg,
                containerColor: layer.inset,
                contentColor: theme.color.fg,
              }}
            >
              <ComposeText maxLines={1} softWrap={false}>
                {option.label}
              </ComposeText>
            </ToggleButton>
          ))}
        </Row>
      </Host>
    </View>
  );
}
