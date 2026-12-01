import { Host } from '@expo/ui/jetpack-compose';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { useKeyboardState } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { hostTheme } from '../design/material-tokens';
import { useDesignTheme } from '../design/theme';
import { materialMenu, space } from '../design/tokens';
import { MaterialMenuGroup, type MaterialMenuItem } from '../primitives/material-menu.android';

const SHARE = 0.5;

export function SuggestionMenu({
  label,
  testID,
  items,
}: {
  label: string;
  testID: string;
  items: readonly MaterialMenuItem[];
}) {
  const theme = useDesignTheme();
  const { height } = useWindowDimensions();
  const { top } = useSafeAreaInsets();
  const keyboard = useKeyboardState((state) => (state.isVisible ? state.height : 0));
  const maxHeight = Math.max(theme.touch * 2, (height - keyboard - top) * SHARE);
  return (
    <View
      testID={testID}
      accessibilityLabel={label}
      style={{
        marginBottom: space.x2,
        maxHeight,
        borderRadius: materialMenu.containerRadius,
        overflow: 'hidden',
      }}
    >
      <ScrollView keyboardShouldPersistTaps="always">
        <Host matchContents={{ vertical: true }} {...hostTheme(theme)} ignoreSafeAreaKeyboardInsets>
          <MaterialMenuGroup items={items} />
        </Host>
      </ScrollView>
    </View>
  );
}
