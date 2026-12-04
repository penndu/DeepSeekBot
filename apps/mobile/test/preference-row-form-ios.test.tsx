// @vitest-environment jsdom
import { act, createElement, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

const device = vi.hoisted(() => ({ scale: 1 }));

vi.mock('react-native', () => import('./react-native-shim'));
vi.mock('react-native-svg', () => ({ default: () => null, Path: () => null }));
vi.mock('expo-symbols', () => ({ SymbolView: () => null }));
vi.mock('../src/ui/design/theme', async () => {
  const { resolveTheme } = await import('../src/ui/design/resolve-theme');
  return {
    useDesignTheme: () => ({
      ...resolveTheme('light', {}, 'ios'),
      fontScale: device.scale,
      largeText: device.scale > 1.3,
    }),
  };
});
vi.mock('@expo/ui/swift-ui', () => {
  const box =
    (kind: string) =>
    ({ children, label, testID }: { children?: ReactNode; label?: ReactNode; testID?: string }) =>
      createElement('div', { 'data-kind': kind, 'data-testid': testID }, label, children);
  return {
    Host: box('host'),
    HStack: box('hstack'),
    Image: ({ systemName }: { systemName: string }) =>
      createElement('i', { 'data-symbol': systemName }),
    Label: ({ title }: { title: string }) => createElement('b', null, title),
    Menu: box('menu'),
    Picker: box('picker'),
    RNHostView: box('rn'),
    Spacer: box('spacer'),
    Text: ({ children }: { children: string }) => createElement('span', null, children),
    VStack: box('vstack'),
  };
});
vi.mock('@expo/ui/swift-ui/modifiers', () => {
  const modifier = () => ({});
  return {
    accessibilityAddTraits: modifier,
    accessibilityElement: modifier,
    accessibilityLabel: modifier,
    accessibilityValue: modifier,
    buttonStyle: modifier,
    contentShape: modifier,
    font: modifier,
    foregroundStyle: modifier,
    frame: modifier,
    pickerStyle: modifier,
    shapes: { rectangle: modifier },
    tag: modifier,
    tint: modifier,
  };
});

import { PreferenceRow } from '../src/ui/primitives/preference-row.ios';
import { SettingsFormContext } from '../src/ui/primitives/settings-form-context';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

async function row(scale: number) {
  device.scale = scale;
  const host = document.createElement('div');
  const root = createRoot(host);
  await act(async () =>
    root.render(
      <SettingsFormContext.Provider value="section">
        <PreferenceRow
          title="Connection choice"
          icon="computer"
          testID="route"
          value="automatic"
          options={[
            { value: 'automatic', label: 'Choose automatically', icon: 'computer' },
            { value: 'lan', label: 'LAN', icon: 'computer' },
          ]}
          onChange={() => {}}
        />
      </SettingsFormContext.Provider>,
    ),
  );
  return { host, unmount: () => act(async () => root.unmount()) };
}

it('stands the value under the title in a form at accessibility text sizes', async () => {
  const { host, unmount } = await row(3.571);
  try {
    const menu = host.querySelector('[data-testid="route"]')!;
    expect(menu.getAttribute('data-kind')).toBe('menu');
    const stack = menu.querySelector('[data-kind="vstack"]')!;
    expect([...stack.children].map((child) => child.textContent)).toEqual([
      'Connection choice',
      'Choose automatically',
    ]);
    expect(
      [...menu.querySelectorAll('[data-kind="picker"] span')].map((child) => child.textContent),
    ).toEqual(['Choose automatically', 'LAN']);
  } finally {
    await unmount();
  }
});

it('keeps the native pop-up row in a form below accessibility text sizes', async () => {
  const { host, unmount } = await row(1.353);
  try {
    expect(host.querySelector('[data-testid="route"]')!.getAttribute('data-kind')).toBe('picker');
    expect(host.querySelector('[data-kind="menu"]')).toBeNull();
  } finally {
    await unmount();
  }
});
