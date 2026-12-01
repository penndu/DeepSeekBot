import { useSyncExternalStore } from 'react';
import { KeyboardStickyView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDesignTheme } from '../design/theme';
import { floatingToolbar, space } from '../design/tokens';
import { composerBar } from '../chat/composer-chrome';
import { appNotices } from './app-notice';
import { NativeSnackbar } from './native-snackbar.android';

export function AppNoticeHost() {
  const notice = useSyncExternalStore(
    appNotices.subscribe,
    appNotices.getSnapshot,
    appNotices.getSnapshot,
  );
  const theme = useDesignTheme();
  const insets = useSafeAreaInsets();
  if (notice === undefined) return null;
  const tabBar =
    insets.bottom + floatingToolbar.margin + floatingToolbar.height + floatingToolbar.padding * 2;
  return (
    <KeyboardStickyView
      key={notice.id}
      pointerEvents="none"
      offset={{ closed: 0, opened: tabBar }}
      style={{
        position: 'absolute',
        left: space.x2,
        right: space.x2,
        bottom: tabBar + composerBar(theme) + space.x3 * 2,
      }}
    >
      <NativeSnackbar testID="app-notice" message={notice.message} />
    </KeyboardStickyView>
  );
}
