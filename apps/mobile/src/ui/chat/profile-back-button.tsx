import { useDesignTheme } from '../design/theme';
import { BackIcon } from '../shell/back-icon';
import { useStrings } from '../strings';
import { HeaderCircleButton } from './header-chrome';

export function ProfileBackButton({ onPress }: { onPress(): void }) {
  const t = useStrings();
  const theme = useDesignTheme();
  return (
    <HeaderCircleButton testID="profile-back" label={t.back} onPress={onPress} plain>
      <BackIcon color={theme.color.fg} size={theme.type.title.line} />
    </HeaderCircleButton>
  );
}
