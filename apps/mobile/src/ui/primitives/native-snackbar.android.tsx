import { Host, Snackbar, SnackbarHost, type SnackbarHostRef } from '@expo/ui/jetpack-compose';
import { useCallback, useRef } from 'react';
import { View } from 'react-native';

import { hostTheme } from '../design/material-tokens';
import { useDesignTheme } from '../design/theme';
import { snackbar } from '../design/tokens';

export function NativeSnackbar({
  message,
  actionLabel,
  onAction,
  testID,
}: {
  message: string;
  actionLabel?: string | undefined;
  onAction?: (() => void) | undefined;
  testID: string;
}) {
  const theme = useDesignTheme();
  const latest = useRef({ message, actionLabel, onAction });
  latest.current = { message, actionLabel, onAction };
  const mount = useCallback((host: SnackbarHostRef | null) => {
    if (host === null) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const show = (attempt: number) => {
      const { message: text, actionLabel: label } = latest.current;
      host
        .showSnackbar({
          message: text,
          duration: 'indefinite',
          ...(label === undefined ? {} : { actionLabel: label }),
        })
        .then(
          (result) => {
            if (live && result === 'actionPerformed') latest.current.onAction?.();
          },
          () => {
            if (live && attempt < snackbar.attempts)
              timer = setTimeout(() => show(attempt + 1), snackbar.retry);
          },
        );
    };
    show(0);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, []);
  return (
    <View testID={testID} accessibilityLiveRegion="polite" pointerEvents="box-none">
      <Host
        matchContents={{ vertical: true }}
        {...hostTheme(theme)}
        ignoreSafeAreaKeyboardInsets
        style={{ alignSelf: 'stretch', minHeight: snackbar.minHeight }}
      >
        <SnackbarHost ref={mount}>
          <Snackbar actionOnNewLine={theme.largeText} />
        </SnackbarHost>
      </Host>
    </View>
  );
}
