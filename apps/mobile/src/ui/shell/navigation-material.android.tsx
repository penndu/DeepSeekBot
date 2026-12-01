import { StyleSheet, View } from 'react-native';
import { useDesignTheme } from '../design/theme';
import { navigationBar, radius } from '../design/tokens';

export function NavigationMaterial({
  rounded = false,
  circle = false,
}: {
  rounded?: boolean;
  circle?: boolean;
}) {
  const theme = useDesignTheme();
  return (
    <View
      pointerEvents="none"
      accessible={false}
      style={[
        StyleSheet.absoluteFill,
        {
          borderRadius: circle ? radius.round : rounded ? radius.xl : navigationBar.radius,
          backgroundColor: rounded ? theme.overlay.fill : theme.tone.field.fill,
        },
      ]}
    />
  );
}
