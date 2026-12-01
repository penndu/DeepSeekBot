import { Host } from '@expo/ui';
import { Button, Image, ProgressView } from '@expo/ui/swift-ui';
import {
  accessibilityLabel,
  buttonBorderShape,
  disabled,
  frame,
  tint,
} from '@expo/ui/swift-ui/modifiers';
import { hostTheme } from '../design/material-tokens';
import { useDesignTheme } from '../design/theme';
import type { SheetSaveButtonProps } from './sheet-save-button';
import { useLiquidGlass } from '../surface/liquid-glass';
import { glassButton } from '../surface/glass-modifiers.ios';

export function SheetSaveButton(props: SheetSaveButtonProps) {
  const theme = useDesignTheme();
  const glass = useLiquidGlass();
  return (
    <Host matchContents {...hostTheme(theme)}>
      <Button
        testID={props.testID}
        onPress={props.onPress}
        modifiers={[
          glassButton(glass, 'prominent'),
          buttonBorderShape('circle'),
          tint(theme.color.accent),
          disabled(props.disabled || props.busy),
          accessibilityLabel(props.label),
          frame({ minWidth: theme.touch, minHeight: theme.touch }),
        ]}
      >
        {props.busy ? (
          <ProgressView />
        ) : (
          <Image systemName="checkmark" size={theme.type.title.line} />
        )}
      </Button>
    </Host>
  );
}
