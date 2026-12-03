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
  show(params: DrawerSessionParams): boolean;
  newSession(): void;
};

type StackState = { index: number; routes: readonly { key: string; name: string }[] };

type StackAction =
  | { type: 'PRELOAD'; payload: { name: string } }
  | { type: 'REPLACE'; payload: { name: string; params?: DrawerSessionParams } }
  | { type: 'SET_PARAMS'; payload: { params: DrawerSessionParams }; source: string };

type StackNavigation = {
  getState(): StackState | undefined;
  setParams(params: DrawerSessionParams): void;
  dispatch(action: StackAction): void;
};

const ROOT = 'sessions';
const SESSION = 'session/[id]';
const PRELOAD_AFTER_MS = 300;
export const REVEAL_AFTER_MS = 34;

let focused: DrawerSessionScreen | undefined;

export function focusedDrawerSession(): DrawerSessionScreen | undefined {
  return focused;
}

function preloaded(state: StackState | undefined, name: string) {
  return state?.routes.slice(state.index + 1).find((route) => route.name === name);
}

function preload(navigation: StackNavigation, name: string): void {
  const state = navigation.getState();
  if (state === undefined || preloaded(state, name) !== undefined) return;
  navigation.dispatch({ type: 'PRELOAD', payload: { name } });
}

export function drawerSessionScreen(navigation: StackNavigation): DrawerSessionScreen {
  return {
    show: (params) => {
      navigation.setParams(params);
      return true;
    },
    newSession: () => navigation.dispatch({ type: 'REPLACE', payload: { name: ROOT } }),
  };
}

export function drawerRootScreen(navigation: StackNavigation): DrawerSessionScreen {
  let reveal: ReturnType<typeof setTimeout> | undefined;
  return {
    show: (params) => {
      const hidden = preloaded(navigation.getState(), SESSION);
      if (hidden === undefined) return false;
      navigation.dispatch({ type: 'SET_PARAMS', payload: { params }, source: hidden.key });
      if (reveal !== undefined) clearTimeout(reveal);
      reveal = setTimeout(() => {
        reveal = undefined;
        navigation.dispatch({ type: 'REPLACE', payload: { name: SESSION, params } });
      }, REVEAL_AFTER_MS);
      return true;
    },
    newSession: () => {},
  };
}

function useFocusedDrawerScreen(
  active: boolean,
  ahead: string,
  make: (navigation: StackNavigation) => DrawerSessionScreen,
): void {
  const navigation = useNavigation() as unknown as StackNavigation;
  useFocusEffect(
    useCallback(() => {
      if (!active) return;
      const screen = make(navigation);
      focused = screen;
      const timer = setTimeout(() => preload(navigation, ahead), PRELOAD_AFTER_MS);
      return () => {
        clearTimeout(timer);
        if (focused === screen) focused = undefined;
      };
    }, [active, ahead, make, navigation]),
  );
}

export function useDrawerSessionScreen(active: boolean): void {
  useFocusedDrawerScreen(active, ROOT, drawerSessionScreen);
}

export function useDrawerRootScreen(active: boolean): void {
  useFocusedDrawerScreen(active, SESSION, drawerRootScreen);
}
