import { Platform } from 'react-native';
import { KeyboardController, KeyboardEvents } from 'react-native-keyboard-controller';

export interface KeyboardTarget {
  focus(): void;
  blur(): void;
  isFocused(): boolean;
}

export interface KeyboardDriver {
  whenShown(listener: () => void): () => void;
  reshow(target: KeyboardTarget): void;
  later(run: () => void, ms: number): () => void;
}

export const RAISE_DELAYS = [0, 100, 200, 350, 500] as const;

const MODAL_FOCUS_TRACKED = 30;

export const androidKeyboard: KeyboardDriver = {
  whenShown(listener) {
    const subscription = KeyboardEvents.addListener('keyboardWillShow', listener);
    return () => subscription.remove();
  },
  reshow(target) {
    if (Number(Platform.Version) >= MODAL_FOCUS_TRACKED) {
      KeyboardController.setFocusTo('current');
      return;
    }
    target.blur();
    target.focus();
  },
  later(run, ms) {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
};

export function raiseKeyboard(
  target: () => KeyboardTarget | null,
  driver: KeyboardDriver,
): () => void {
  let shown = false;
  const stopListening = driver.whenShown(() => {
    shown = true;
  });
  const timers = RAISE_DELAYS.map((ms) =>
    driver.later(() => {
      const input = target();
      if (shown || input === null) return;
      if (input.isFocused()) driver.reshow(input);
      else input.focus();
    }, ms),
  );
  return () => {
    stopListening();
    for (const cancel of timers) cancel();
  };
}
