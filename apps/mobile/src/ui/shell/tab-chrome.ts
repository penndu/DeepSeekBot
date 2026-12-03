import { useFocusEffect, useNavigation } from 'expo-router';
import { createContext, useCallback, useContext, useRef, useState } from 'react';
import {
  runOnJS,
  useAnimatedReaction,
  useAnimatedScrollHandler,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scrollChrome, tabChrome } from '../design/tokens';
import { useHideBarsOnScroll } from '../interface-preferences';
import { useSystemReducedMotion } from '../primitives/use-system-reduced-motion';

export type TabChrome = {
  hidden: SharedValue<number>;
  islandTop: number;
};

export const TabChromeContext = createContext<TabChrome | undefined>(undefined);

export function useTabChrome(): TabChrome | undefined {
  return useContext(TabChromeContext);
}

export type ChromeScroll = { last: number; travel: number; hidden: boolean };

export const chromeShown: ChromeScroll = { last: Number.NaN, travel: 0, hidden: false };

export function chromeScroll(previous: ChromeScroll, offset: number, end: number): ChromeScroll {
  'worklet';
  if (offset <= scrollChrome.top) return { last: offset, travel: 0, hidden: false };
  if (offset >= end) return { ...previous, last: Math.min(offset, end) };
  const step = Number.isNaN(previous.last) ? 0 : offset - previous.last;
  const travel =
    step === 0 || Math.sign(step) === Math.sign(previous.travel) ? previous.travel + step : step;
  const hidden =
    travel > scrollChrome.threshold
      ? true
      : travel < -scrollChrome.threshold
        ? false
        : previous.hidden;
  return { last: offset, travel, hidden };
}

export function useChromeHidden(hidden: SharedValue<number> | undefined): boolean {
  const [state, setState] = useState(false);
  useAnimatedReaction(
    () => (hidden?.value ?? 0) > 0.5,
    (next, previous) => {
      if (next !== previous) runOnJS(setState)(next);
    },
  );
  return state;
}

type ChromeNavigation = {
  getParent(): ChromeNavigation | undefined;
  getState(): { routes: readonly { name: string }[] } | undefined;
  isFocused(): boolean;
  addListener(type: 'focus', callback: () => void): () => void;
};

function tabsScreen(navigation: ChromeNavigation): ChromeNavigation | undefined {
  for (let current = navigation.getParent(); current; current = current.getParent())
    if (current.getState()?.routes.some((route) => route.name === '(tabs)')) return current;
  return undefined;
}

function revealUnlessCovered(
  navigation: ChromeNavigation | undefined,
  reveal: () => void,
): (() => void) | undefined {
  const tabs = navigation === undefined ? undefined : tabsScreen(navigation);
  if (navigation === undefined || tabs === undefined || tabs.isFocused()) {
    reveal();
    return undefined;
  }
  let frame: number | undefined;
  const stop = tabs.addListener('focus', () => {
    frame = requestAnimationFrame(() => {
      frame = undefined;
      stopAll();
      if (!navigation.isFocused()) reveal();
    });
  });
  const stopAll = () => {
    stop();
    if (frame !== undefined) cancelAnimationFrame(frame);
  };
  return stopAll;
}

function useChromeLeave() {
  const navigation = useNavigation() as unknown as ChromeNavigation | undefined;
  const pending = useRef<(() => void) | undefined>(undefined);
  const settle = useCallback(() => {
    pending.current?.();
    pending.current = undefined;
  }, []);
  const leave = useCallback(
    (reveal: () => void) => {
      settle();
      pending.current = revealUnlessCovered(navigation, reveal);
    },
    [navigation, settle],
  );
  return { settle, leave };
}

export function useHideChromeOnScroll(allowed: boolean, offset?: SharedValue<number>) {
  const enabled = useHideBarsOnScroll() && allowed;
  const chrome = useTabChrome();
  const reduced = useSystemReducedMotion();
  const state = useSharedValue<ChromeScroll>(chromeShown);
  const active = useSharedValue(false);
  const { settle, leave } = useChromeLeave();
  const show = useCallback(() => {
    const hid = state.value.hidden;
    state.value = chromeShown;
    if (chrome && hid) chrome.hidden.value = 0;
  }, [chrome, state]);
  useFocusEffect(
    useCallback(() => {
      settle();
      active.value = enabled;
      if (!enabled) show();
      return () => {
        active.value = false;
        leave(show);
      };
    }, [active, enabled, show, settle, leave]),
  );
  return useAnimatedScrollHandler({
    onScroll(event) {
      const position = event.contentOffset.y + event.contentInset.top;
      if (offset) offset.value = position;
      if (chrome === undefined || !active.value) return;
      const end = Math.max(
        0,
        event.contentSize.height - event.layoutMeasurement.height + event.contentInset.bottom,
      );
      const next = chromeScroll(state.value, position, end);
      const was = state.value.hidden;
      state.value = next;
      if (next.hidden === was) return;
      const target = next.hidden ? 1 : 0;
      chrome.hidden.value = reduced
        ? target
        : withTiming(target, { duration: tabChrome.hideDuration });
    },
  });
}

function useHideChromeWhile(hidden: boolean) {
  const chrome = useTabChrome();
  const reduced = useSystemReducedMotion();
  const { settle, leave } = useChromeLeave();
  useFocusEffect(
    useCallback(() => {
      settle();
      if (chrome === undefined || !hidden) return;
      const move = (target: number) => {
        chrome.hidden.value = reduced
          ? target
          : withTiming(target, { duration: tabChrome.hideDuration });
      };
      move(1);
      return () => leave(() => move(0));
    }, [chrome, hidden, reduced, settle, leave]),
  );
}

export function HideChromeWhile({ hidden }: { hidden: boolean }) {
  useHideChromeWhile(hidden);
  return null;
}
