import { useFocusEffect } from 'expo-router';
import { createContext, useCallback, useContext, useState } from 'react';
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

export function useHideChromeOnScroll(allowed: boolean, offset?: SharedValue<number>) {
  const enabled = useHideBarsOnScroll() && allowed;
  const chrome = useTabChrome();
  const reduced = useSystemReducedMotion();
  const state = useSharedValue<ChromeScroll>(chromeShown);
  const active = useSharedValue(false);
  const show = useCallback(() => {
    state.value = chromeShown;
    if (chrome) chrome.hidden.value = 0;
  }, [chrome, state]);
  useFocusEffect(
    useCallback(() => {
      active.value = enabled;
      if (!enabled) show();
      return () => {
        active.value = false;
        show();
      };
    }, [active, enabled, show]),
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
  useFocusEffect(
    useCallback(() => {
      if (chrome === undefined || !hidden) return;
      const move = (target: number) => {
        chrome.hidden.value = reduced
          ? target
          : withTiming(target, { duration: tabChrome.hideDuration });
      };
      move(1);
      return () => move(0);
    }, [chrome, hidden, reduced]),
  );
}

export function HideChromeWhile({ hidden }: { hidden: boolean }) {
  useHideChromeWhile(hidden);
  return null;
}
