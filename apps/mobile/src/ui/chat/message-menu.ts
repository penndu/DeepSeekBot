import * as Clipboard from 'expo-clipboard';
import { ActionSheetIOS, Platform, Share } from 'react-native';

import { appNotices } from '../primitives/app-notice';
import { t } from '../strings';

const SYSTEM_COPY_NOTICE_API = 33;

export function copyMessage(text: string): void {
  void Clipboard.setStringAsync(text).then(
    () => {
      if (Platform.OS === 'android' && Number(Platform.Version) < SYSTEM_COPY_NOTICE_API)
        appNotices.show(t.copied);
    },
    () => undefined,
  );
}

export function shareText(text: string): void {
  void Share.share({ message: text }).catch(() => undefined);
}

export function openMessageMenu(text: string): void {
  if (Platform.OS !== 'ios') {
    copyMessage(text);
    return;
  }
  ActionSheetIOS.showActionSheetWithOptions(
    { options: [t.copy, t.cancel], cancelButtonIndex: 1 },
    (index) => {
      if (index === 0) copyMessage(text);
    },
  );
}
