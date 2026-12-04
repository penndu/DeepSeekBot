// @vitest-environment jsdom
import { act, createElement, type ComponentType, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { createRequire, Module } = await import('node:module');
  const local = createRequire(import.meta.url);
  const path = local.resolve('../assets/toolbar/back.png');
  const asset = new Module(path);
  asset.exports = 'back.png';
  local.cache[path] = asset;
});

type Modifier = Record<string, unknown>;

vi.mock('react-native', async () => await import('./react-native-shim'));
vi.mock('react-native-svg', () => ({ default: () => null, Path: () => null }));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock('../src/ui/shell/icons', () => import('./shell-icons-shim'));
vi.mock('@expo/ui/jetpack-compose', async () => {
  const { compose } = await import('./compose-card-shim');
  return { ...compose, FilledTonalIconButton: compose.TextButton };
});
vi.mock(
  '@expo/ui/jetpack-compose/modifiers',
  async () => (await import('./compose-card-shim')).modifiers,
);
vi.mock('@expo/ui', () => ({
  Host: ({ children }: { children: ReactNode }) => createElement('div', null, children),
}));
const swift = (name: string) =>
  function Swift({
    children,
    testID,
    modifiers = [],
  }: {
    children?: ReactNode;
    testID?: string;
    modifiers?: Modifier[];
  }) {
    const label = modifiers.find((modifier) => 'label' in modifier)?.['label'];
    const off = modifiers.find((modifier) => 'disabled' in modifier)?.['disabled'];
    return createElement(
      name === 'Button' ? 'button' : name === 'ProgressView' ? 'progress' : 'span',
      {
        'data-testid': testID,
        ...(name === 'Button' ? { 'aria-label': label, disabled: off } : {}),
      },
      children,
    );
  };
vi.mock('@expo/ui/swift-ui', () => ({
  Button: swift('Button'),
  HStack: swift('HStack'),
  Image: swift('Image'),
  ProgressView: swift('ProgressView'),
  Text: swift('Text'),
}));
vi.mock('@expo/ui/swift-ui/modifiers', () => ({
  accessibilityLabel: (label: string) => ({ label }),
  buttonBorderShape: () => ({}),
  controlSize: () => ({}),
  disabled: (value: boolean) => ({ disabled: value }),
  dynamicTypeSize: () => ({}),
  font: () => ({}),
  frame: () => ({}),
  imageScale: () => ({}),
  tint: () => ({}),
}));
vi.mock('../src/ui/surface/liquid-glass', () => ({ useLiquidGlass: () => false }));
vi.mock('../src/ui/surface/glass-modifiers.ios', () => ({ glassButton: () => ({}) }));

import { t } from '../src/ui/strings';
import type { StepBarProps } from '../src/ui/primitives/step-bar-contract';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  container = document.createElement('div');
  root = createRoot(container);
});
afterEach(async () => {
  await act(() => root.unmount());
});

const bars: [string, () => Promise<{ StepBar: ComponentType<StepBarProps> }>][] = [
  ['Android', () => import('../src/ui/primitives/step-bar.android')],
  ['iOS', () => import('../src/ui/primitives/step-bar.ios')],
  ['fallback', () => import('../src/ui/primitives/step-bar')],
];

it.each(bars)(
  'shows only a progress indicator inside the busy %s Create button',
  async (_platform, load) => {
    const { StepBar } = await load();
    const primary = { label: t.botCreation.createShort, testID: 'create', onPress: () => {} };
    await act(async () => root.render(<StepBar primary={primary} />));
    expect(container.textContent).toContain(t.botCreation.createShort);
    await act(async () =>
      root.render(
        <StepBar primary={{ ...primary, label: t.botCreation.creatingShort, busy: true }} />,
      ),
    );
    expect(container.textContent).not.toContain(t.botCreation.creatingShort);
    expect(container.textContent).not.toContain(t.botCreation.createShort);
    const indicator =
      container.querySelector('[data-compose="LoadingIndicator"]') ??
      container.querySelector('progress') ??
      container.querySelector('[role="progressbar"]');
    expect(indicator).not.toBeNull();
    expect(container.innerHTML).toContain(t.botCreation.creatingShort);
  },
);
