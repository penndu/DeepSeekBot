import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';

vi.mock('react-native', async () => ({
  ...(await import('./react-native-shim')),
  Platform: { OS: 'ios', Version: '18.7.12' },
}));
vi.mock('../src/ui/design/theme', async () => {
  const { resolveTheme } = await import('../src/ui/design/resolve-theme');
  return { useDesignTheme: () => ({ ...resolveTheme('light', {}, 'ios'), fontScale: 1 }) };
});
vi.mock('expo-router/react-navigation', () => ({
  HeaderHeightContext: {},
  getDefaultHeaderHeight: () => 54,
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaFrame: () => ({}),
  useSafeAreaInsets: () => ({ top: 62, bottom: 34, left: 0, right: 0 }),
}));
vi.mock('react-native-screens', () => ({
  Screen: () => null,
  ScreenStack: () => null,
  ScreenStackHeaderCenterView: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  ScreenStackHeaderLeftView: ({ children }: { children: ReactNode }) => (
    <div data-side="left">{children}</div>
  ),
  ScreenStackHeaderRightView: ({ children }: { children: ReactNode }) => (
    <div data-side="right">{children}</div>
  ),
  ScreenStackHeaderConfig: ({
    children,
    headerRightBarButtonItems,
  }: {
    children: ReactNode;
    headerRightBarButtonItems?: unknown[];
  }) => <section data-bare-items={headerRightBarButtonItems?.length ?? 0}>{children}</section>,
}));
vi.mock('../src/ui/chat/chat-header-row', () => ({ ChatHeaderRow: () => null }));
vi.mock('../src/ui/chat/header-chrome', () => ({
  HeaderBackButton: () => <i data-island="back" />,
  HeaderActionGroup: ({ actions }: { actions: { testID: string }[] }) => (
    <i data-island={actions.map((action) => action.testID).join(' ')} />
  ),
}));

import { NativePageHeader } from '../src/ui/primitives/native-page-navigation.ios';

const noPress = () => {};

it('puts the right controls on the same island as Back below iOS 26', () => {
  const html = renderToStaticMarkup(
    <NativePageHeader
      onBack={noPress}
      backID="back"
      title="QA"
      action={{ label: 'Profile', testID: 'profile', onPress: noPress }}
      call={{ label: 'Call', testID: 'call', onPress: noPress }}
    />,
  );
  expect(html).toContain('data-bare-items="0"');
  expect(html).toContain('<div data-side="left"><i data-island="back"></i></div>');
  expect(html).toContain('<div data-side="right"><i data-island="call profile"></i></div>');
});

it('draws no right island without a control', () => {
  const html = renderToStaticMarkup(<NativePageHeader onBack={noPress} backID="back" title="QA" />);
  expect(html).not.toContain('data-side="right"');
});
