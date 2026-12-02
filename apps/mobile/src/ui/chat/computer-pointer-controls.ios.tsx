import { View } from 'react-native';
import { Host } from '@expo/ui';
import { Button, RNHostView } from '@expo/ui/swift-ui';
import {
  accessibilityLabel,
  buttonBorderShape,
  controlSize,
  disabled,
  dynamicTypeSize,
  frame,
  tint,
} from '@expo/ui/swift-ui/modifiers';
import { hostTheme } from '../design/material-tokens';
import { useDesignTheme } from '../design/theme';
import { space } from '../design/tokens';
import { ComputerScrollPad } from './computer-scroll-pad';
import { useStrings } from '../strings';
import { ComputerMouseIcon } from './computer-mouse-icon';
import { useLiquidGlass } from '../surface/liquid-glass';
import { glassButton } from '../surface/glass-modifiers.ios';

export function ComputerPointerControls({
  enabled,
  onClick,
  onScroll,
  onMotion,
}: {
  enabled: boolean;
  onClick(button: 'left' | 'right'): void;
  onScroll(axis: 'horizontal' | 'vertical', steps: number): Promise<boolean>;
  onMotion?: ((direction: { x: number; y: number }) => Promise<boolean>) | undefined;
}) {
  const t = useStrings();
  const theme = useDesignTheme();
  const glass = useLiquidGlass();
  const mouseButton = (side: 'left' | 'right') => {
    const label = side === 'left' ? t.computerLeftClick : t.computerRightClick;
    return (
      <Host
        matchContents={{ vertical: true }}
        style={{ width: theme.touch * 1.75 }}
        {...hostTheme(theme)}
      >
        <Button
          testID={`computer-video-${side}-click`}
          onPress={() => {
            if (enabled) onClick(side);
          }}
          modifiers={[
            glassButton(glass, 'regular'),
            buttonBorderShape('roundedRectangle'),
            controlSize('regular'),
            dynamicTypeSize('large'),
            tint(theme.color.fg),
            disabled(!enabled),
            accessibilityLabel(label),
            frame({ maxWidth: Infinity, minHeight: theme.touch * 1.5 }),
          ]}
        >
          <RNHostView matchContents>
            <View
              pointerEvents="none"
              accessible={false}
              style={{
                width: theme.touch + space.x3,
                height: theme.touch * 1.5 - space.x4,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <ComputerMouseIcon
                button={side}
                size={theme.type.title.line}
                color={enabled ? theme.color.fg : theme.color.muted}
              />
            </View>
          </RNHostView>
        </Button>
      </Host>
    );
  };
  return (
    <View
      testID="computer-video-pointer-controls"
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.x3 }}
    >
      {mouseButton('left')}
      <ComputerScrollPad
        enabled={enabled}
        compact={false}
        onScroll={onScroll}
        onMotion={onMotion}
      />
      {mouseButton('right')}
    </View>
  );
}
