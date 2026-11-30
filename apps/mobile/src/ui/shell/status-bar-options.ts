import { iosMajor } from '../platform-version';

export function statusBarOptions(scheme: 'light' | 'dark') {
  const ios = iosMajor();
  return ios > 0 && ios < 26
    ? { statusBarStyle: scheme === 'dark' ? ('light' as const) : ('dark' as const) }
    : {};
}
