import { Platform } from 'react-native';

export function statusBarOptions(scheme: 'light' | 'dark') {
  return Platform.OS === 'ios'
    ? { statusBarStyle: scheme === 'dark' ? ('light' as const) : ('dark' as const) }
    : {};
}
