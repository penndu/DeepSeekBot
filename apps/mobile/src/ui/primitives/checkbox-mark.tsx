import { View } from 'react-native';

import { useDesignTheme } from '../design/theme';
import { edge, radius } from '../design/tokens';
import { CheckIcon } from '../shell/icons';

export function CheckboxMark({ selected }: { selected: boolean }) {
  const theme = useDesignTheme();
  const size = theme.type.body.line;
  return (
    <View
      testID={selected ? 'checkbox-mark-on' : 'checkbox-mark-off'}
      style={{
        width: size,
        height: size,
        borderRadius: radius.xs,
        borderWidth: selected ? 0 : edge.focus,
        borderColor: theme.color.muted,
        backgroundColor: selected ? theme.color.accent : undefined,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {selected ? <CheckIcon color={theme.color.onAccent} size={size - edge.focus * 2} /> : null}
    </View>
  );
}
