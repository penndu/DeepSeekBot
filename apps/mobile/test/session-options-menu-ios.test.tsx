// @vitest-environment jsdom
import { act, createElement, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({
  Platform: { OS: 'ios', Version: '26.1' },
  PlatformColor: (name: string) => name,
}));
vi.mock('../src/ui/design/theme', () => ({
  useDesignTheme: () => ({ scheme: 'light', touch: 44, color: { accent: 'blue', fg: 'black' } }),
}));
vi.mock('../src/ui/strings', () => ({
  useStrings: () => ({ activityReset: 'Reset all', hostSessions: { options: 'Filter' } }),
}));
vi.mock('../src/ui/surface/system-surface', () => ({ systemGlass: () => undefined }));
vi.mock('../src/ui/surface/glass-modifiers.ios', () => ({ glassShape: () => [] }));
vi.mock('@expo/ui/swift-ui/modifiers', () => {
  const none = () => ({});
  return {
    accessibilityAddTraits: none,
    accessibilityIdentifier: none,
    accessibilityLabel: none,
    buttonStyle: none,
    dynamicTypeSize: none,
    font: none,
    foregroundStyle: none,
    frame: none,
    tint: none,
  };
});
vi.mock('@expo/ui/swift-ui', () => ({
  Host: ({ children }: { children?: ReactNode }) => createElement('div', null, children),
  Image: () => null,
  Menu: ({ children }: { children?: ReactNode }) => createElement('menu', null, children),
  Section: ({ title, children }: { title?: string; children?: ReactNode }) =>
    createElement('fieldset', { 'data-heading': title }, children),
  Button: ({ label, onPress }: { label: string; onPress(): void }) =>
    createElement('button', { onClick: onPress, 'aria-label': label }, label),
}));

const { SessionOptionsMenu } = await import('../src/features/sessions/session-options-menu.ios');
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const container = document.createElement('div');
const root = createRoot(container);
afterEach(() => act(() => root.render(null)));

const groups = [
  {
    id: 'sort',
    label: 'Sort',
    selected: 'last',
    choices: [{ id: 'last', label: 'Last', select: vi.fn() }],
  },
];
const resetButton = () => container.querySelector<HTMLButtonElement>('[aria-label="Reset all"]');

it('offers Reset all only when a filter differs from the defaults', () => {
  const onReset = vi.fn();
  act(() => root.render(createElement(SessionOptionsMenu, { active: false, groups, onReset })));
  expect(resetButton()).toBeNull();
  act(() => root.render(createElement(SessionOptionsMenu, { active: true, groups, onReset })));
  act(() => resetButton()!.click());
  expect(onReset).toHaveBeenCalledOnce();
});
