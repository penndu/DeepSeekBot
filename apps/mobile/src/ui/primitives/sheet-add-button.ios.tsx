import { Host } from '@expo/ui';
import { Button, Image, Menu } from '@expo/ui/swift-ui';
import {
  accessibilityIdentifier,
  accessibilityLabel,
  buttonBorderShape,
  foregroundStyle,
  frame,
  tint,
} from '@expo/ui/swift-ui/modifiers';
import { hostTheme } from '../design/material-tokens';
import { useDesignTheme } from '../design/theme';
import { controlCase } from '../platform-copy';
import { MENU_SYMBOL } from './menu-symbols';
import type { SheetAddButtonProps } from './sheet-add-button';
import { useLiquidGlass } from '../surface/liquid-glass';
import { glassButton } from '../surface/glass-modifiers.ios';

export function SheetAddButton({ label, actions, testID }: SheetAddButtonProps) {
  const theme = useDesignTheme();
  const glass = useLiquidGlass();
  const modifiers = [
    glassButton(glass, 'prominent'),
    buttonBorderShape('circle'),
    tint(theme.color.accent),
    accessibilityLabel(label),
    ...(testID === undefined ? [] : [accessibilityIdentifier(testID)]),
    frame({ minWidth: theme.touch, minHeight: theme.touch }),
  ];
  const plus = <Image systemName="plus" size={theme.type.title.line} />;
  return (
    <Host matchContents {...hostTheme(theme)}>
      {actions.length === 1 ? (
        <Button onPress={actions[0]!.run} modifiers={modifiers}>
          {plus}
        </Button>
      ) : (
        <Menu label={plus} modifiers={modifiers}>
          {actions.map((action) => (
            <Button
              key={action.label}
              label={controlCase(action.label)}
              systemImage={MENU_SYMBOL[action.icon]}
              modifiers={[
                foregroundStyle(theme.color.fg),
                ...(action.testID === undefined ? [] : [accessibilityIdentifier(action.testID)]),
              ]}
              onPress={action.run}
            />
          ))}
        </Menu>
      )}
    </Host>
  );
}
