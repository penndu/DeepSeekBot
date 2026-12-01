import { attachedBars } from '../surface/system-surface';

export function statusBarOptions(scheme: 'light' | 'dark') {
  return attachedBars()
    ? { statusBarStyle: scheme === 'dark' ? ('light' as const) : ('dark' as const) }
    : {};
}
