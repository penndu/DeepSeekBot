import { Host } from '@expo/ui';
import { Button, HStack, RNHostView } from '@expo/ui/swift-ui';
import {
  accessibilityAddTraits,
  accessibilityElement,
  accessibilityHint,
  accessibilityIdentifier,
  accessibilityLabel,
  accessibilityValue,
  buttonStyle,
  disabled,
} from '@expo/ui/swift-ui/modifiers';
import { StyleSheet, View } from 'react-native';
import { useDesignTheme } from '../design/theme';
import { useStrings } from '../strings';
import { HeaderTitlePlain, type HeaderTitleButtonProps } from './header-title-plain';
import { systemGlass } from '../surface/system-surface';
import { glassShape } from '../surface/glass-modifiers.ios';

export function HeaderTitleButton(props: HeaderTitleButtonProps) {
  return systemGlass() ? <GlassTitle {...props} /> : <HeaderTitlePlain {...props} />;
}

function GlassTitle(props: HeaderTitleButtonProps) {
  const theme = useDesignTheme();
  const t = useStrings();
  const style = typeof props.style === 'function' ? props.style({ pressed: false }) : props.style;
  const height = StyleSheet.flatten(style)?.minHeight;
  if (props.kind === 'heading')
    return (
      <Host style={{ width: '100%', height }} colorScheme={theme.scheme}>
        <HStack
          modifiers={[
            ...glassShape(true, { shape: 'capsule' }),
            accessibilityElement(),
            accessibilityAddTraits(['isHeader']),
            accessibilityLabel(props.accessibilityLabel),
            ...(props.testID ? [accessibilityIdentifier(props.testID)] : []),
          ]}
        >
          <RNHostView matchContents={{ vertical: true }} boundedByHost>
            <View style={style}>{props.children}</View>
          </RNHostView>
        </HStack>
      </Host>
    );
  return (
    <Host style={{ width: '100%', height }} colorScheme={theme.scheme}>
      <Button
        {...(props.testID ? { testID: props.testID } : {})}
        {...(props.onPress ? { onPress: props.onPress } : {})}
        modifiers={[
          buttonStyle('plain'),
          ...glassShape(true, { shape: 'capsule', interactive: true }),
          disabled(props.disabled === true),
          ...(props.accessibilityLabel ? [accessibilityLabel(props.accessibilityLabel)] : []),
          ...(props.accessibilityHint ? [accessibilityHint(props.accessibilityHint)] : []),
          ...(props.accessibilityState?.busy ? [accessibilityValue(t.loading)] : []),
        ]}
      >
        <RNHostView matchContents={{ vertical: true }} boundedByHost>
          <View pointerEvents="none" accessibilityElementsHidden style={style}>
            {props.children}
          </View>
        </RNHostView>
      </Button>
    </Host>
  );
}
