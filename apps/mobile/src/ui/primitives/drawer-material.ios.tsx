import { Capsule, Host, Mask, Rectangle, RoundedRectangle } from '@expo/ui/swift-ui';
import { accessibilityHidden, foregroundStyle } from '@expo/ui/swift-ui/modifiers';
import { StyleSheet, View } from 'react-native';

import { edge, edgeFade, pointer, radius } from '../design/tokens';
import { useDesignTheme } from '../design/theme';
import { useLiquidGlass } from '../surface/liquid-glass';
import { glassShape } from '../surface/glass-modifiers.ios';

export function SidebarMaterial({ cornerRadius }: { cornerRadius: number }) {
  const theme = useDesignTheme();
  return (
    <Host
      key={theme.scheme}
      style={StyleSheet.absoluteFill}
      colorScheme={theme.scheme}
      pointerEvents="none"
    >
      <RoundedRectangle
        cornerRadius={cornerRadius}
        modifiers={[
          foregroundStyle('transparent'),
          ...glassShape(true, { shape: 'roundedRectangle', cornerRadius }),
          accessibilityHidden(),
        ]}
      />
    </Host>
  );
}

export function EdgeMaterial({
  edge: side,
  bar = false,
}: {
  edge: 'top' | 'bottom';
  bar?: boolean;
}) {
  const theme = useDesignTheme();
  const top = side === 'top';
  return (
    <Host
      key={theme.scheme}
      style={StyleSheet.absoluteFill}
      colorScheme={theme.scheme}
      ignoreSafeArea="all"
      pointerEvents="none"
    >
      <Mask modifiers={[accessibilityHidden()]}>
        <Rectangle
          modifiers={[foregroundStyle({ type: 'material', material: bar ? 'bar' : 'ultraThin' })]}
        />
        <Mask.Content>
          <Rectangle
            modifiers={[
              foregroundStyle({
                type: 'linearGradient',
                colors: (bar ? edgeFade.bar : edgeFade.blur).map(
                  (alpha) => `${pointer.rim}${alpha}`,
                ),
                startPoint: { x: 0.5, y: top ? 0 : 1 },
                endPoint: { x: 0.5, y: top ? 1 : 0 },
              }),
            ]}
          />
        </Mask.Content>
      </Mask>
    </Host>
  );
}

export function DrawerMaterial({
  rounded = false,
  glassPanel = false,
}: {
  rounded?: boolean;
  glassPanel?: boolean;
}) {
  const theme = useDesignTheme();
  const glass = useLiquidGlass() && (!rounded || glassPanel);
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      style={[
        StyleSheet.absoluteFill,
        {
          borderRadius: glassPanel ? radius.xl : rounded ? radius.lg : radius.round,
          borderWidth: glass ? 0 : edge.hairline,
          borderColor: theme.layer.raised.edge,
          backgroundColor: glass ? 'transparent' : theme.layer.raised.fill,
        },
      ]}
    >
      {glass ? (
        <Host
          key={theme.scheme}
          style={StyleSheet.absoluteFill}
          colorScheme={theme.scheme}
          pointerEvents="none"
        >
          {rounded ? (
            <RoundedRectangle
              cornerRadius={radius.xl}
              modifiers={[
                foregroundStyle('transparent'),
                ...glassShape(true, { shape: 'roundedRectangle', cornerRadius: radius.xl }),
                accessibilityHidden(),
              ]}
            />
          ) : (
            <Capsule
              modifiers={[
                foregroundStyle('transparent'),
                ...glassShape(true, { shape: 'capsule' }),
                accessibilityHidden(),
              ]}
            />
          )}
        </Host>
      ) : null}
    </View>
  );
}
