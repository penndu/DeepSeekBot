import { useFocusEffect, useNavigation } from 'expo-router';
import { useCallback } from 'react';

export type DrawerSessionParams = {
  id: string;
  hostId: string;
  source: 'native' | undefined;
  slug: string | undefined;
  title: string | undefined;
  session: undefined;
  fresh: undefined;
};

export type DrawerSessionScreen = {
  show(params: DrawerSessionParams): void;
  newSession(): void;
};

type StackNavigation = {
  getState(): { index: number; routes: readonly { name: string }[] } | undefined;
  setParams(params: DrawerSessionParams): void;
  dispatch(action: { type: 'PRELOAD' | 'REPLACE'; payload: { name: string } }): void;
};

const ROOT = 'sessions';
const PRELOAD_AFTER_MS = 300;

let focused: DrawerSessionScreen | undefined;

export function focusedDrawerSession(): DrawerSessionScreen | undefined {
  return focused;
}

export function drawerSessionScreen(navigation: StackNavigation): DrawerSessionScreen {
  return {
    show: (params) => navigation.setParams(params),
    newSession: () => navigation.dispatch({ type: 'REPLACE', payload: { name: ROOT } }),
  };
}

export function preloadDrawerRoot(navigation: StackNavigation): void {
  const state = navigation.getState();
  if (state === undefined) return;
  if (state.routes.slice(state.index + 1).some((route) => route.name === ROOT)) return;
  navigation.dispatch({ type: 'PRELOAD', payload: { name: ROOT } });
}

export function useDrawerSessionScreen(active: boolean): void {
  const navigation = useNavigation() as unknown as StackNavigation;
  useFocusEffect(
    useCallback(() => {
      if (!active) return;
      const screen = drawerSessionScreen(navigation);
      focused = screen;
      const preload = setTimeout(() => preloadDrawerRoot(navigation), PRELOAD_AFTER_MS);
      return () => {
        clearTimeout(preload);
        if (focused === screen) focused = undefined;
      };
    }, [active, navigation]),
  );
}
