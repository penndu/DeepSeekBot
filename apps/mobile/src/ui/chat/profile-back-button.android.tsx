import { Host } from '@expo/ui/jetpack-compose';

import { hostTheme } from '../design/material-tokens';
import { useDesignTheme } from '../design/theme';
import { MaterialIconButton } from '../primitives/material-icon-button.android';
import { useStrings } from '../strings';

export function ProfileBackButton({ onPress }: { onPress(): void }) {
  const t = useStrings();
  const theme = useDesignTheme();
  return (
    <Host matchContents {...hostTheme(theme)} ignoreSafeAreaKeyboardInsets>
      <MaterialIconButton
        style="standard"
        source={require('../../../assets/header/arrow-back.xml')}
        label={t.back}
        id="profile-back"
        size={theme.touch}
        onPress={onPress}
      />
    </Host>
  );
}
