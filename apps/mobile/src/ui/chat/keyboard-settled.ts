import { useMemo } from 'react';
import { Platform } from 'react-native';
import { KeyboardController, KeyboardEvents } from 'react-native-keyboard-controller';

export interface KeyboardSettleDriver {
  visible(): boolean;
  once(event: 'keyboardDidShow' | 'keyboardDidHide', run: () => void): () => void;
  later(run: () => void, ms: number): () => void;
}

export const KEYBOARD_SETTLE_FALLBACK = 800;

export const keyboardSettleDriver: KeyboardSettleDriver = {
  visible: () => KeyboardController.isVisible(),
  once(event, run) {
    const subscription = KeyboardEvents.addListener(event, run);
    return () => subscription.remove();
  },
  later(run, ms) {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
};

export function settleWithKeyboard(
  apply: (focused: boolean) => void,
  driver: KeyboardSettleDriver,
): { set(focused: boolean): void; cancel(): void } {
  let cancel = () => {};
  return {
    set(focused) {
      cancel();
      cancel = () => {};
      if (driver.visible() === focused) {
        apply(focused);
        return;
      }
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        stopEvent();
        stopTimer();
        apply(focused);
      };
      const stopEvent = driver.once(focused ? 'keyboardDidShow' : 'keyboardDidHide', finish);
      const stopTimer = driver.later(finish, KEYBOARD_SETTLE_FALLBACK);
      cancel = () => {
        done = true;
        stopEvent();
        stopTimer();
      };
    },
    cancel: () => cancel(),
  };
}

export function useKeyboardSettled(
  apply: (focused: boolean) => void,
  driver: KeyboardSettleDriver = keyboardSettleDriver,
): (focused: boolean) => void {
  const settled = useMemo(
    () => (Platform.OS === 'android' ? settleWithKeyboard(apply, driver) : undefined),
    [apply, driver],
  );
  return settled?.set ?? apply;
}
