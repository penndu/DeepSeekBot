// @vitest-environment jsdom
import type { HostIcon } from '@botharness/host-client/ui/design/host-look';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, createElement, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { EnvironmentBlock } from '../src/ui/shell/environment-sheet-list-model';

vi.mock('react-native', async () => {
  const shim = await import('./react-native-shim');
  return { ...shim, Platform: { ...shim.Platform, OS: 'android' } };
});
vi.mock('../src/ui/design/theme', () => ({
  useDesignTheme: () => ({
    touch: 48,
    largeText: false,
    overlay: { fill: 'overlay' },
    color: {
      muted: 'gray',
      fg: 'ink',
      accent: 'blue',
      accentText: 'blue-ink',
      onAccent: 'white',
      warning: 'amber',
      onWarning: 'black',
      danger: 'red',
      elevated: 'elevated',
      field: 'field',
    },
    layer: { raised: { fill: 'raised', pressed: 'pressed', divider: 'divider', chosen: 'chosen' } },
    fontScale: control.fontScale,
    type: { title: { size: 20 } },
  }),
}));
vi.mock('../src/ui/design/controls', () => ({
  settingsColors: () => ({ heading: 'heading', selected: 'chosen', selectedText: 'chosen-ink' }),
}));
vi.mock('../src/ui/design/material-tokens', () => ({ hostTheme: () => ({}) }));
vi.mock('../src/ui/shell/floating-tab-inset', () => ({ useFloatingTabInset: () => 0 }));
vi.mock('../src/ui/chat/sheet', () => ({ SHEET_GROUP: 'raised' }));
vi.mock('../src/ui/shell/host-tile', () => ({
  hostInitial: (name: string) => name.slice(0, 1).toUpperCase(),
}));
vi.mock('../src/ui/primitives/loading-indicator', () => ({
  LoadingIndicator: () => createElement('progress', { 'aria-label': 'Loading' }),
}));

const control = vi.hoisted(() => ({
  fontScale: 1,
  renders: [] as number[],
  ready: false,
  listeners: new Set<() => void>(),
  fontLoaded: false,
  font: undefined as { resolve(): void; reject(): void } | undefined,
  list: undefined as undefined | Record<string, unknown>,
}));
vi.mock('../src/ui/primitives/sheet-content', async () => {
  const { useSyncExternalStore } = await import('react');
  return {
    useSheetContent: () => ({
      ready: useSyncExternalStore(
        (listener) => {
          control.listeners.add(listener);
          return () => control.listeners.delete(listener);
        },
        () => control.ready,
      ),
      mount: () => {},
    }),
  };
});
vi.mock('expo-font', () => ({
  isLoaded: () => control.fontLoaded,
  loadAsync: () =>
    new Promise<void>((resolve, reject) => {
      control.font = { resolve, reject: () => reject(new Error('font')) };
    }),
}));
vi.mock('expo-symbols/androidWeights/regular', () => ({
  default: { name: 'MaterialSymbols_400Regular', font: 1 },
}));
vi.mock('@expo/ui/jetpack-compose', () => ({
  Host: ({ children }: { children?: ReactNode }) =>
    createElement('div', { 'data-host': 'compose' }, children),
}));
vi.mock('expo', () => ({
  requireNativeView: () => (props: Record<string, unknown>) => {
    control.list = props;
    control.renders.push((props['sections'] as unknown[]).length);
    return createElement('div', { 'data-native-list': 'true' });
  },
}));

const { EnvironmentList } = await import('../src/ui/shell/environment-sheet-list.android');
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const container = document.createElement('div');
const root = createRoot(container);
const choose = vi.fn();
const customize = vi.fn();
const unpair = vi.fn();
const hosts = Array.from({ length: 12 }, (_, index) => `host-${index}`);
const tile = (name: string, icon?: HostIcon) => ({
  key: name,
  name,
  ...(icon === undefined ? {} : { icon }),
  fill: 'fill',
  ink: 'ink',
  size: 28,
  inset: 6,
  corner: 16,
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
  control.fontScale = 1;
  control.renders = [];
  control.ready = false;
  control.fontLoaded = false;
  control.font = undefined;
  control.list = undefined;
  vi.clearAllMocks();
});
afterEach(() => {
  act(() => root.render(null));
  vi.useRealTimers();
});

const blocks: EnvironmentBlock[] = [
  {
    kind: 'section',
    key: 'computers',
    title: 'Computers',
    footer: 'Pair more',
    rows: [
      {
        key: 'all',
        testID: 'environment-all',
        title: 'All',
        check: true,
        selected: true,
        onPress: choose,
      },
      ...hosts.map((id, index) => ({
        key: id,
        testID: `drawer-host-${id}`,
        title: id,
        detail: 'Online',
        detailDot: 'green',
        singleLine: true,
        tiles: [
          tile(
            id,
            index === 2
              ? { kind: 'emoji', emoji: '🏠' }
              : index === 3
                ? { kind: 'symbol', id: 'laptop' }
                : undefined,
          ),
        ],
        glance: { status: 'online' as const, ...(index === 0 ? { pending: 2 } : {}) },
        selected: false,
        menu: {
          label: `More for ${id}`,
          actions: [
            { label: 'Unpair', icon: 'close' as const, destructive: true, run: unpair },
            { label: 'Customize', icon: 'settings' as const, run: customize },
          ],
          onOpen: vi.fn(),
        },
        onPress: choose,
      })),
    ],
  },
  { kind: 'note', key: 'error', node: <p data-note="true">Could not switch</p> },
  {
    kind: 'section',
    key: 'cloud',
    title: 'Cloud',
    rows: [
      { key: 'sign-in', title: 'Acme', detail: 'Sign in', symbol: 'cloud', onPress: choose },
      { key: 'loading', title: 'Loading', busy: true },
    ],
  },
];

function render() {
  act(() =>
    root.render(
      <EnvironmentList
        header={<header>Environments</header>}
        testID="environment-sheet"
        blocks={blocks}
      />,
    ),
  );
}
const frame = () => act(() => void vi.advanceTimersToNextFrame());

function openTransitionEnds() {
  control.ready = true;
  act(() => control.listeners.forEach((listener) => listener()));
}
type Row = Record<string, unknown> & { key: string; tiles: Record<string, unknown>[] };
const sections = () => control.list?.['sections'] as { key: string; rows: Row[] }[];
const row = (key: string) =>
  sections()
    .flatMap((section) => section.rows)
    .find((entry) => entry.key === key)!;

it('shows only the header and the loading indicator until the sheet is open and the symbol font is ready', async () => {
  render();
  expect(container.querySelector('header')?.textContent).toBe('Environments');
  expect(
    container.querySelector('[data-testid="environment-sheet-loading"] progress'),
  ).not.toBeNull();
  openTransitionEnds();
  expect(container.querySelector('[data-host]')).toBeNull();
  await act(async () => control.font?.resolve());
  expect(container.querySelectorAll('[data-native-list]')).toHaveLength(1);
  expect(control.list?.['symbolFont']).toBe('MaterialSymbols_400Regular');
});

it('mounts the whole list as one native Compose view inside one Host', () => {
  control.fontLoaded = true;
  render();
  openTransitionEnds();
  frame();
  expect(container.querySelectorAll('[data-host]')).toHaveLength(1);
  expect(container.querySelectorAll('[data-native-list]')).toHaveLength(1);
  expect(sections().map((section) => [section.key, section.rows.length])).toEqual([
    ['computers', hosts.length + 1],
    ['cloud', 2],
  ]);
  expect(container.querySelector('[data-note]')?.textContent).toBe('Could not switch');
});

it('describes tiles, badges, menus and controls as data the native list draws', () => {
  control.fontLoaded = true;
  render();
  openTransitionEnds();
  frame();
  expect(row('host-0')['badge']).toEqual({
    label: '2',
    container: 'amber',
    content: 'black',
    fontSize: 11,
    minSize: 16,
  });
  expect(row('host-1')['badge']).toBeUndefined();
  expect(row('host-1').tiles[0]).toMatchObject({ text: 'H', symbol: false });
  expect(row('host-2').tiles[0]).toMatchObject({ text: '🏠', symbol: false });
  expect(row('host-3').tiles[0]).toMatchObject({ text: 'laptop', symbol: true, fontSize: 16 });
  expect(row('host-1')['menu']).toEqual([
    { label: 'Unpair', symbol: 'link_off', destructive: true },
    { label: 'Customize', symbol: 'settings', destructive: false },
  ]);
  expect(row('all')).toMatchObject({ check: true, selected: true, testTag: 'environment-all' });
  expect(row('sign-in')['leadingSymbol']).toBe('cloud');
  expect(row('loading')).toMatchObject({ busy: true, enabled: false });
});

it('opens a row menu without a JavaScript event and runs only the chosen action', () => {
  control.fontLoaded = true;
  render();
  openTransitionEnds();
  frame();
  expect(
    Object.keys(control.list!)
      .filter((name) => name.startsWith('on'))
      .sort(),
  ).toEqual(['onMenuAction', 'onRevealed', 'onRowPress']);
  const onMenuAction = control.list!['onMenuAction'] as (event: unknown) => void;
  act(() => onMenuAction({ nativeEvent: { rowKey: 'host-4', index: 1 } }));
  expect(customize).toHaveBeenCalledOnce();
  expect(unpair).not.toHaveBeenCalled();
  expect(choose).not.toHaveBeenCalled();

  const onRowPress = control.list!['onRowPress'] as (event: unknown) => void;
  act(() => onRowPress({ nativeEvent: { rowKey: 'host-4', index: -1 } }));
  expect(choose).toHaveBeenCalledOnce();
});

it('still shows the list, without symbols, when the symbol font fails to load', async () => {
  render();
  openTransitionEnds();
  await act(async () => control.font?.reject());
  expect(container.querySelectorAll('[data-native-list]')).toHaveLength(1);
  expect(control.list?.['symbolFont']).toBeUndefined();
});

it('creates nothing native during the slide-up, then the list with every row, and keeps the loader until its first rows draw', async () => {
  render();
  for (let index = 0; index < 5; index++) frame();
  expect(container.querySelector('[data-host]')).toBeNull();
  expect(container.querySelector('[data-native-list]')).toBeNull();

  openTransitionEnds();
  await act(async () => control.font?.resolve());
  expect(control.renders.length).toBeGreaterThan(0);
  expect(control.renders.every((count) => count === 0)).toBe(true);
  frame();
  expect([...new Set(control.renders)]).toEqual([0, 2]);
  expect(
    container.querySelector('[data-testid="environment-sheet-loading"] progress'),
  ).not.toBeNull();

  const onRevealed = control.list!['onRevealed'] as () => void;
  act(() => onRevealed());
  expect(container.querySelector('[data-testid="environment-sheet-loading"]')).toBeNull();
});

it('grows the count badge, label and circle, with the system font size', () => {
  control.fontLoaded = true;
  control.fontScale = 2;
  render();
  openTransitionEnds();
  frame();
  expect(row('host-0')['badge']).toMatchObject({ label: '2', fontSize: 22, minSize: 32 });
});

it('shows the loading indicator at the top of the list area, where a half-height sheet shows it', () => {
  render();
  const loader = container.querySelector('[data-testid="environment-sheet-loading"]')!;
  expect(loader.getAttribute('data-style')).toContain('"justifyContent":"flex-start"');
});

it('exposes each native menu item as a button', () => {
  const kotlin = readFileSync(
    join(
      __dirname,
      '../modules/environment-list/android/src/main/java/expo/modules/environmentlist/EnvironmentRow.kt',
    ),
    'utf8',
  );
  expect(kotlin).toMatch(/DropdownMenuItem\((?:(?!DropdownMenuItem)[\s\S])*role = Role\.Button/);
});
