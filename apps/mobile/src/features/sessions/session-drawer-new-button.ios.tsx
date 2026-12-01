import { Button, Host, Label } from '@expo/ui/swift-ui';
import {
  accessibilityLabel,
  buttonBorderShape,
  dynamicTypeSize,
  font,
  foregroundStyle,
  frame,
  lineLimit,
  tint,
} from '@expo/ui/swift-ui/modifiers';
import { hostTheme } from '../../ui/design/material-tokens';
import { useDesignTheme } from '../../ui/design/theme';
import { space } from '../../ui/design/tokens';
import { useLiquidGlass } from '../../ui/surface/liquid-glass';
import { glassButton } from '../../ui/surface/glass-modifiers.ios';

export function SessionDrawerNewButton({ label, onPress }: { label: string; onPress(): void }) {
  const theme = useDesignTheme();
  const glass = useLiquidGlass();
  return (
    <Host key={theme.scheme} style={{ flex: 1, height: theme.touch }} {...hostTheme(theme)}>
      <Button
        onPress={onPress}
        modifiers={[
          glassButton(glass, 'prominent'),
          buttonBorderShape('roundedRectangle', theme.touch / 2),
          tint(theme.color.accent),
          dynamicTypeSize({ max: 'xxxLarge' }),
          accessibilityLabel(label),
        ]}
      >
        <Label
          title={label}
          systemImage="plus"
          modifiers={[
            font({ textStyle: 'body', weight: 'semibold' }),
            lineLimit(1),
            foregroundStyle(theme.color.onAccent),
            frame({ height: theme.touch - space.x5 }),
            frame({ maxWidth: Infinity }),
          ]}
        />
      </Button>
    </Host>
  );
}
