import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));
vi.mock('react-native-keyboard-controller', () => ({
  KeyboardController: { isVisible: () => false },
  KeyboardEvents: { addListener: () => ({ remove() {} }) },
}));

import {
  KEYBOARD_SETTLE_FALLBACK,
  settleWithKeyboard,
  type KeyboardSettleDriver,
} from '../src/ui/chat/keyboard-settled';

function fakeKeyboard(visible: boolean) {
  const listeners = new Map<string, () => void>();
  const timers: Array<{ run: () => void; ms: number; live: boolean }> = [];
  const driver: KeyboardSettleDriver = {
    visible: () => visible,
    once(event, run) {
      listeners.set(event, run);
      return () => listeners.delete(event);
    },
    later(run, ms) {
      const timer = { run, ms, live: true };
      timers.push(timer);
      return () => {
        timer.live = false;
      };
    },
  };
  return {
    driver,
    emit(event: string) {
      listeners.get(event)?.();
    },
    fire() {
      for (const timer of timers) if (timer.live) timer.run();
    },
    setVisible(next: boolean) {
      visible = next;
    },
    timers,
  };
}

describe('typing state while the Android keyboard moves', () => {
  it('commits focus only once the keyboard has finished opening', () => {
    const keyboard = fakeKeyboard(false);
    const apply = vi.fn();
    settleWithKeyboard(apply, keyboard.driver).set(true);
    expect(apply).not.toHaveBeenCalled();
    keyboard.emit('keyboardDidShow');
    expect(apply).toHaveBeenCalledExactlyOnceWith(true);
    keyboard.fire();
    expect(apply).toHaveBeenCalledTimes(1);
  });

  it('commits blur only once the keyboard has finished closing', () => {
    const keyboard = fakeKeyboard(true);
    const apply = vi.fn();
    settleWithKeyboard(apply, keyboard.driver).set(false);
    expect(apply).not.toHaveBeenCalled();
    keyboard.emit('keyboardDidHide');
    expect(apply).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('commits at once when the keyboard is already where focus leaves it', () => {
    const keyboard = fakeKeyboard(true);
    const apply = vi.fn();
    settleWithKeyboard(apply, keyboard.driver).set(true);
    expect(apply).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('still commits when no keyboard event arrives, and keeps only the latest focus', () => {
    const keyboard = fakeKeyboard(false);
    const apply = vi.fn();
    const settled = settleWithKeyboard(apply, keyboard.driver);
    settled.set(true);
    settled.set(false);
    expect(apply).toHaveBeenCalledExactlyOnceWith(false);
    settled.set(true);
    expect(keyboard.timers.at(-1)?.ms).toBe(KEYBOARD_SETTLE_FALLBACK);
    keyboard.fire();
    expect(apply).toHaveBeenLastCalledWith(true);
    expect(apply).toHaveBeenCalledTimes(2);
  });

  it('drops a pending commit when cancelled', () => {
    const keyboard = fakeKeyboard(false);
    const apply = vi.fn();
    const settled = settleWithKeyboard(apply, keyboard.driver);
    settled.set(true);
    settled.cancel();
    keyboard.emit('keyboardDidShow');
    keyboard.fire();
    expect(apply).not.toHaveBeenCalled();
  });
});
