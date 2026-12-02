import { Checkbox, Host } from '@expo/ui/jetpack-compose';
import { View } from 'react-native';

import { hostTheme } from '../design/material-tokens';
import { useDesignTheme } from '../design/theme';

export function CheckboxMark({ selected }: { selected: boolean }) {
  const theme = useDesignTheme();
  return (
    <View importantForAccessibility="no-hide-descendants" pointerEvents="none">
      <Host {...hostTheme(theme)} matchContents>
        <Checkbox
          value={selected}
          colors={{
            checkedColor: theme.color.accent,
            uncheckedColor: theme.color.muted,
            checkmarkColor: theme.color.onAccent,
          }}
        />
      </Host>
    </View>
  );
}
