// @vitest-environment jsdom
import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';

const screen = vi.hoisted(() => ({ largeText: true }));

vi.mock('react-native', async () => import('./react-native-shim'));
vi.mock('react-native-svg', () => ({ default: () => null, Path: () => null }));
vi.mock('../src/ui/primitives/system-symbol', () => ({ SystemSymbol: () => null }));
vi.mock('../src/ui/design/theme', async () => {
  const { resolveTheme } = await import('../src/ui/design/resolve-theme');
  return {
    pressTint: (ink: string) => ink,
    useDesignTheme: () => ({
      ...resolveTheme('light'),
      largeText: screen.largeText,
      fontScale: screen.largeText ? 2 : 1,
    }),
  };
});
vi.mock('@expo/ui/jetpack-compose/modifiers', async () => ({
  ...(await import('./compose-menu-shim')).modifiers,
}));
vi.mock('@expo/ui/jetpack-compose', async () => {
  const base = (await import('./compose-menu-shim')).components;
  const pass = ({ children }: { children?: ReactNode }) => children ?? null;
  return {
    ...base,
    Box: pass,
    DropdownMenuPopup: pass,
    useMaterialColors: () => ({ ...base.useMaterialColors(), surfaceContainer: '#f3edf7' }),
  };
});

import { ApprovalPresetPicker } from '../src/ui/chat/approval-preset-picker.android';
import { materialMenu } from '../src/ui/design/tokens';
import { interfacePreferences } from '../src/ui/interface-preferences';
import { t } from '../src/ui/strings';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | undefined;
let container: HTMLElement | undefined;
const language = interfacePreferences.getSnapshot().language;
afterEach(() => {
  act(() => root?.unmount());
  act(() => interfacePreferences.setLanguage(language));
  container?.remove();
  root = undefined;
});

function trigger(): HTMLElement {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root!.render(
      createElement(ApprovalPresetPicker, {
        label: 'Auto approval',
        value: '无自动审批',
        header: 'Preset',
        note: 'Applies next time',
        options: [],
        disabled: false,
        maxWidth: 160,
        onSelect: () => undefined,
      }),
    ),
  );
  return container.querySelector<HTMLElement>('[data-testid="approval-preset-trigger"] span')!;
}

it.each([
  [true, null],
  [false, '1'],
])('lets the preset chip wrap with large text (large text: %s)', (large, lines) => {
  screen.largeText = large;
  expect(trigger().getAttribute('data-lines')).toBe(lines);
});

it('fits the Chinese preset note on one line of the Android menu at the default size', () => {
  act(() => interfacePreferences.setLanguage('zh'));
  const room =
    materialMenu.width - 2 * materialMenu.horizontalPadding - 2 * materialMenu.groupPadding;
  const glyph = 12;
  expect([...t.autoApprovalPresetNote].length).toBeLessThanOrEqual(Math.floor(room / glyph));
});
