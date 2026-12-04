import { Stack } from 'expo-router';
import type { ComponentProps, ReactNode } from 'react';
import type { ColorValue } from 'react-native';

import { useDesignTheme } from '../design/theme';
import type { SessionNavigationStyle } from '../interface-preferences';
import { swipeEntryListeners, swipeEntryOptions } from './swipe-entry';

export const sessionRouteOptions = {
  headerLargeTitleEnabled: false,
  headerBackButtonDisplayMode: 'minimal',
} as const;

const swapInPlace = {
  android: { animation: 'none' },
  ios: { animation: 'fade', animationDuration: 150 },
} as const;

export function sessionRouteId(_name: string, params: Record<string, unknown>): string | undefined {
  return typeof params['id'] === 'string' && params['id'] !== '' ? params['id'] : undefined;
}

export function sessionsStackOptions<Header extends object>(
  style: SessionNavigationStyle,
  sessionHeader: Header,
  platform: 'android' | 'ios',
) {
  const swap = style === 'drawer' ? swapInPlace[platform] : {};
  const ownHeader = { headerShown: false, title: '' } as const;
  return {
    root: { ...ownHeader, ...swap },
    newSession: { ...sessionRouteOptions, ...ownHeader, ...swap },
    session: { ...sessionRouteOptions, ...sessionHeader, title: '', ...swap },
    sessionSingular: style === 'drawer' ? sessionRouteId : undefined,
  };
}

export function TabStack({
  background,
  router,
  children,
}: {
  background?: ColorValue;
  router?: ComponentProps<typeof Stack>['UNSTABLE_router'];
  children?: ReactNode;
} = {}) {
  const theme = useDesignTheme();
  const fill = background ?? theme.color.base;
  return (
    <Stack
      {...(router === undefined ? {} : { UNSTABLE_router: router })}
      screenOptions={({ route }) => ({
        headerLargeTitleEnabled: true,
        headerShadowVisible: false,
        headerLargeTitleShadowVisible: false,
        headerStyle: { backgroundColor: fill },
        headerLargeStyle: { backgroundColor: fill },
        headerTintColor: theme.color.fg,
        contentStyle: { backgroundColor: fill },
        ...swipeEntryOptions(route),
      })}
      screenListeners={swipeEntryListeners('default')}
    >
      {children}
    </Stack>
  );
}
