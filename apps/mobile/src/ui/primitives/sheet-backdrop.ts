import { Platform, PlatformColor, type ColorValue } from 'react-native';
import type { DesignTheme } from '../design/theme';
import { iosMajor } from '../platform-version';

export function sheetFill(theme: Pick<DesignTheme, 'overlay'>): string {
  return iosMajor() >= 26 ? 'transparent' : theme.overlay.fill;
}

export function systemSheetBackdrop(): ColorValue {
  if (Platform.OS !== 'ios') return 'transparent';
  return iosMajor() >= 26 ? 'transparent' : PlatformColor('systemBackground');
}
