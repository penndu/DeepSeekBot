import { Button, Host, Image } from '@expo/ui/swift-ui';
import {
  accessibilityLabel,
  buttonBorderShape,
  contentShape,
  dynamicTypeSize,
  font,
  foregroundStyle,
  disabled as disabledModifier,
  frame,
  shapes,
} from '@expo/ui/swift-ui/modifiers';
import { space } from '../design/tokens';
import { useDesignTheme } from '../design/theme';
import {
  NavigationActionPressable,
  type NavigationActionProps,
} from './navigation-action-pressable';
import { floatingControl, systemGlass } from '../surface/system-surface';
import { glassButton } from '../surface/glass-modifiers.ios';

export function NavigationAction(props: NavigationActionProps) {
  return props.close || props.search ? (
    <NavigationGlassAction {...props} />
  ) : (
    <NavigationActionPressable {...props} />
  );
}

function NavigationGlassAction({ size, label, search, disabled, onPress }: NavigationActionProps) {
  const theme = useDesignTheme();
  const glass = systemGlass();
  return (
    <Host
      key={theme.scheme}
      style={{
        width: size,
        height: size,
        ...floatingControl(theme),
      }}
      colorScheme={theme.scheme}
    >
      <Button
        onPress={onPress}
        modifiers={[
          ...(disabled ? [disabledModifier(true)] : []),
          glassButton(glass, 'plain'),
          buttonBorderShape('circle'),
          accessibilityLabel(label),
          foregroundStyle(theme.color.fg),
        ]}
      >
        <Image
          systemName={search ? 'magnifyingglass' : 'xmark'}
          modifiers={[
            font({ textStyle: 'title2' }),
            dynamicTypeSize({ max: 'xxxLarge' }),
            frame({
              width: glass ? size - space.x5 : size,
              height: glass ? size - space.x5 : size,
              alignment: 'center',
            }),
            ...(glass ? [] : [contentShape(shapes.circle())]),
          ]}
        />
      </Button>
    </Host>
  );
}
