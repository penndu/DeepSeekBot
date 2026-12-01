// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

const platform = vi.hoisted(() => ({ OS: 'ios', Version: '18.7.12' }));

vi.mock('react-native', async () => ({
  ...(await import('./react-native-shim')),
  Platform: platform,
}));
vi.mock('@expo/ui', () => ({
  Host: ({ children }: { children?: ReactNode }) => <div data-swiftui>{children}</div>,
}));
vi.mock('@expo/ui/swift-ui', () => {
  const pass = ({ children }: { children?: ReactNode }) => children;
  return { Button: pass, HStack: pass, RNHostView: pass };
});
vi.mock('@expo/ui/swift-ui/modifiers', () => {
  const modifier = () => ({});
  return {
    accessibilityAddTraits: modifier,
    accessibilityElement: modifier,
    accessibilityHint: modifier,
    accessibilityIdentifier: modifier,
    accessibilityLabel: modifier,
    accessibilityValue: modifier,
    buttonStyle: modifier,
    disabled: modifier,
    glassEffect: modifier,
  };
});

import { HeaderTitleButton } from '../src/ui/chat/header-title-button.ios';
import { DesignThemeProvider } from '../src/ui/design/theme';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

async function mount(node: ReactNode) {
  const host = document.createElement('div');
  const root = createRoot(host);
  await act(async () =>
    root.render(<DesignThemeProvider appearance={{ scheme: 'light' }}>{node}</DesignThemeProvider>),
  );
  return { host, unmount: () => act(async () => root.unmount()) };
}

it('lays the title out with React Native below iOS 26, where a hosted title shrank', async () => {
  platform.Version = '18.7.12';
  const press = vi.fn();
  const { host, unmount } = await mount(
    <HeaderTitleButton kind="button" testID="title" accessibilityLabel="QA, idle" onPress={press}>
      QA
    </HeaderTitleButton>,
  );
  try {
    expect(host.querySelector('[data-swiftui]')).toBeNull();
    const button = host.querySelector<HTMLElement>('[data-testid="title"]')!;
    expect(button.getAttribute('aria-label')).toBe('QA, idle');
    await act(async () => button.click());
    expect(press).toHaveBeenCalledOnce();
  } finally {
    await unmount();
  }
});

it('keeps the hosted glass title from iOS 26', async () => {
  platform.Version = '26.0';
  const { host, unmount } = await mount(
    <HeaderTitleButton kind="heading" accessibilityLabel="QA">
      QA
    </HeaderTitleButton>,
  );
  try {
    expect(host.querySelector('[data-swiftui]')).not.toBeNull();
  } finally {
    await unmount();
  }
});
