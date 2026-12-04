import { Host } from '@expo/ui';
import { Button, HStack, Image, ProgressView, Text } from '@expo/ui/swift-ui';
import {
  accessibilityLabel,
  buttonBorderShape,
  controlSize,
  disabled,
  dynamicTypeSize,
  font,
  frame,
  imageScale,
  tint,
} from '@expo/ui/swift-ui/modifiers';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { accessibilityTextSize, capsuleBorderShape } from '../design/large-text-fallback';
import { hostTheme } from '../design/material-tokens';
import { useDesignTheme } from '../design/theme';
import { space, stepBar } from '../design/tokens';
import { useStrings } from '../strings';
import { Text as BodyText } from './text';
import { stepBarAccessibilityLabel, stepBarLabel, type StepBarProps } from './step-bar-contract';
import { useLiquidGlass } from '../surface/liquid-glass';
import { glassButton } from '../surface/glass-modifiers.ios';

export { stepBarLabel } from './step-bar-contract';
export type { StepBarAction, StepBarProps } from './step-bar-contract';

export function StepBar({ primary, back, step, note, error }: StepBarProps) {
  const t = useStrings();
  const theme = useDesignTheme();
  const accessibilityText = accessibilityTextSize(theme.fontScale);
  const glass = useLiquidGlass() && !accessibilityText;
  const border = capsuleBorderShape(theme.fontScale);
  const insets = useSafeAreaInsets();
  const label = Math.max(theme.touch, stepBar.height.ios) - space.x5;
  return (
    <View
      style={{
        gap: space.x3,
        paddingHorizontal: space.x5,
        paddingTop: space.x3,
        paddingBottom: insets.bottom + space.x3,
      }}
    >
      {error ? (
        <BodyText accessibilityRole="alert" tone="danger" selectable>
          {error}
        </BodyText>
      ) : null}
      {note ? (
        <BodyText variant="meta" tone="muted" accessibilityLiveRegion="polite">
          {note}
        </BodyText>
      ) : null}
      <Host matchContents={{ vertical: true }} {...hostTheme(theme)}>
        <HStack spacing={stepBar.gap}>
          {back ? (
            <Button
              testID={back.testID}
              onPress={back.onPress}
              modifiers={[
                glassButton(glass, 'regular'),
                buttonBorderShape('circle'),
                controlSize('large'),
                accessibilityLabel(back.label),
              ]}
            >
              <Image
                systemName="chevron.left"
                modifiers={[
                  font({ textStyle: 'largeTitle', weight: 'semibold' }),
                  dynamicTypeSize({ max: 'xxxLarge' }),
                  imageScale('medium'),
                  frame({ width: label, height: label }),
                ]}
              />
            </Button>
          ) : null}
          <Button
            testID={primary.testID}
            onPress={primary.onPress}
            modifiers={[
              glassButton(glass, 'prominent'),
              border.shape === 'capsule'
                ? buttonBorderShape(border.shape)
                : buttonBorderShape(border.shape, border.cornerRadius),
              controlSize('large'),
              tint(theme.color.accent),
              disabled(Boolean(primary.disabled || primary.busy)),
              accessibilityLabel(stepBarAccessibilityLabel(t, primary.label, step)),
            ]}
          >
            <HStack
              spacing={space.x3}
              modifiers={[frame({ maxWidth: Infinity, minHeight: label })]}
            >
              {primary.busy ? (
                <ProgressView />
              ) : (
                <Text modifiers={[font({ textStyle: 'body', weight: 'semibold' })]}>
                  {stepBarLabel(primary.label, accessibilityText ? undefined : step)}
                </Text>
              )}
            </HStack>
          </Button>
        </HStack>
      </Host>
    </View>
  );
}
