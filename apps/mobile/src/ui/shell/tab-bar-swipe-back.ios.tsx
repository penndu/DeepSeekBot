import { requireNativeView, requireOptionalNativeModule } from 'expo';
import type { ViewProps } from 'react-native';

const Native =
  requireOptionalNativeModule('NativeTabMenus') === null
    ? undefined
    : requireNativeView<ViewProps>('NativeTabMenus', 'TabBarSwipeBackView');

export function TabBarSwipeBack() {
  if (Native === undefined) return null;
  return <Native pointerEvents="none" style={{ position: 'absolute', width: 0, height: 0 }} />;
}
