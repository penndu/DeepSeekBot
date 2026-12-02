import { describe, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({
  version: 36 as number,
  setFocusTo: vi.fn(),
  listeners: [] as (() => void)[],
}));

vi.mock('react-native', () => ({
  Platform: {
    OS: 'android',
    get Version() {
      return native.version;
    },
  },
}));
vi.mock('react-native-keyboard-controller', () => ({
  KeyboardController: { setFocusTo: native.setFocusTo },
  KeyboardEvents: {
    addListener: (_event: string, listener: () => void) => {
      native.listeners.push(listener);
      return { remove: () => native.listeners.splice(native.listeners.indexOf(listener), 1) };
    },
  },
}));

import {
  androidKeyboard,
  RAISE_DELAYS,
  raiseKeyboard,
  type KeyboardDriver,
  type KeyboardTarget,
} from '../src/ui/chat/raise-keyboard';

function harness() {
  const timers: { ms: number; run: () => void; cancelled: boolean }[] = [];
  let show: (() => void) | undefined;
  const reshow = vi.fn((_target: KeyboardTarget) => undefined);
  const driver = {
    whenShown: (listener: () => void) => {
      show = listener;
      return () => {
        show = undefined;
      };
    },
    reshow,
    later: (run: () => void, ms: number) => {
      const timer = { ms, run, cancelled: false };
      timers.push(timer);
      return () => {
        timer.cancelled = true;
      };
    },
  } satisfies KeyboardDriver;
  let focused = false;
  const input = {
    focus: vi.fn(() => {
      focused = true;
    }),
    blur: vi.fn(() => {
      focused = false;
    }),
    isFocused: () => focused,
  } satisfies KeyboardTarget;
  const tick = (ms: number) => {
    for (const timer of timers) if (timer.ms === ms && !timer.cancelled) timer.run();
  };
  return { driver, input, timers, tick, shown: () => show?.() };
}

describe('raising the keyboard for a Modal editor', () => {
  it('focuses first, then asks for the keyboard again until it shows', () => {
    const { driver, input, tick } = harness();
    raiseKeyboard(() => input, driver);
    tick(0);
    expect(input.focus).toHaveBeenCalledOnce();
    expect(driver.reshow).not.toHaveBeenCalled();
    tick(100);
    tick(200);
    expect(driver.reshow).toHaveBeenCalledTimes(2);
    expect(driver.reshow).toHaveBeenLastCalledWith(input);
    expect(input.focus).toHaveBeenCalledOnce();
  });

  it('stops once the keyboard starts to show', () => {
    const { driver, input, tick, shown } = harness();
    raiseKeyboard(() => input, driver);
    tick(0);
    tick(100);
    shown();
    for (const ms of RAISE_DELAYS) tick(ms);
    expect(driver.reshow).toHaveBeenCalledOnce();
  });

  it('gives up after half a second', () => {
    const { driver, timers } = harness();
    raiseKeyboard(() => null, driver);
    expect(Math.max(...timers.map((timer) => timer.ms))).toBe(500);
    expect(timers).toHaveLength(RAISE_DELAYS.length);
  });

  it('focuses again when focus was lost between attempts', () => {
    const { driver, input, tick } = harness();
    raiseKeyboard(() => input, driver);
    tick(0);
    input.blur();
    tick(100);
    expect(input.focus).toHaveBeenCalledTimes(2);
    expect(driver.reshow).not.toHaveBeenCalled();
  });

  it('cancels its attempts when the editor closes', () => {
    const { driver, input, timers, tick, shown } = harness();
    const stop = raiseKeyboard(() => input, driver);
    stop();
    expect(timers.every((timer) => timer.cancelled)).toBe(true);
    for (const ms of RAISE_DELAYS) tick(ms);
    shown();
    expect(input.focus).not.toHaveBeenCalled();
  });
});

describe('the Android driver', () => {
  const target = () => ({ focus: vi.fn(), blur: vi.fn(), isFocused: () => true });

  it('re-shows the focused input natively on Android 11 and later, without blurring it', () => {
    native.version = 36;
    native.setFocusTo.mockClear();
    const input = target();
    androidKeyboard.reshow(input);
    expect(native.setFocusTo).toHaveBeenCalledExactlyOnceWith('current');
    expect(input.blur).not.toHaveBeenCalled();
  });

  it('cycles focus on older Android, whose Modal focus is not tracked natively', () => {
    native.version = 29;
    native.setFocusTo.mockClear();
    const input = target();
    androidKeyboard.reshow(input);
    expect(native.setFocusTo).not.toHaveBeenCalled();
    expect(input.blur).toHaveBeenCalledOnce();
    expect(input.focus).toHaveBeenCalledOnce();
  });

  it('counts a keyboard as shown when it starts to rise', () => {
    native.listeners.length = 0;
    const seen = vi.fn();
    const stop = androidKeyboard.whenShown(seen);
    native.listeners.forEach((listener) => listener());
    expect(seen).toHaveBeenCalledOnce();
    stop();
    expect(native.listeners).toHaveLength(0);
  });
});
