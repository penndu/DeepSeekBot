import { useSyncExternalStore } from 'react';
import { AccessibilityInfo } from 'react-native';
import { systemGlass } from './system-surface';

let reduced = true;
const readTransparency = () => reduced;
function subscribeTransparency(notify: () => void) {
  let active = true;
  let changed = false;
  const subscription = AccessibilityInfo.addEventListener('reduceTransparencyChanged', (value) => {
    changed = true;
    reduced = value;
    notify();
  });
  void AccessibilityInfo.isReduceTransparencyEnabled().then(
    (value) => {
      if (!active || changed) return;
      reduced = value;
      notify();
    },
    () => {},
  );
  return () => {
    active = false;
    subscription.remove();
  };
}

export function useLiquidGlass(): boolean {
  const reduceTransparency = useSyncExternalStore(subscribeTransparency, readTransparency);
  return systemGlass() && !reduceTransparency;
}
