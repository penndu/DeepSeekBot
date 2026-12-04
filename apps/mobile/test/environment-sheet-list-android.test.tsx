// @vitest-environment jsdom
import { act, createElement, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

type Modifier = {
  click?: () => void;
  select?: () => void;
  selected?: boolean;
  label?: string;
  id?: string;
};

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
      elevated: 'elevated',
      field: 'field',
    },
    layer: {
      raised: { fill: 'raised', pressed: 'pressed', divider: 'divider', chosen: 'chosen' },
      sheet: { divider: 'divider' },
    },
    fontScale: 1,
    type: { title: { size: 20 } },
  }),
}));
vi.mock('../src/ui/design/controls', () => ({
  settingsColors: () => ({ heading: 'heading', selected: 'chosen', selectedText: 'chosen-ink' }),
}));
vi.mock('../src/ui/design/material-tokens', () => ({
  hostTheme: () => ({}),
  materialType: {
    label: 'labelLarge',
    meta: 'bodySmall',
    body: 'bodyLarge',
    support: 'bodyMedium',
  },
}));
vi.mock('../src/ui/shell/floating-tab-inset', () => ({ useFloatingTabInset: () => 0 }));
const sheetContent = vi.hoisted(() => ({ ready: false, listeners: new Set<() => void>() }));
vi.mock('../src/ui/primitives/sheet-content', async () => {
  const { useSyncExternalStore } = await import('react');
  return {
    useSheetContent: () => ({
      ready: useSyncExternalStore(
        (listener) => {
          sheetContent.listeners.add(listener);
          return () => sheetContent.listeners.delete(listener);
        },
        () => sheetContent.ready,
      ),
      mount: () => {},
    }),
  };
});
vi.mock('../src/ui/chat/sheet', () => ({ SHEET_GROUP: 'raised' }));
vi.mock('../src/ui/shell/host-tile', () => ({
  hostInitial: (name: string) => name.slice(0, 1).toUpperCase(),
}));
vi.mock('../src/ui/primitives/system-symbol', () => ({
  SystemSymbol: ({ name }: { name: { android: string } }) =>
    createElement('i', { 'data-symbol': name.android }),
}));
vi.mock('../src/ui/primitives/loading-indicator', () => ({
  LoadingIndicator: () => createElement('progress', { 'aria-label': 'Loading' }),
}));
vi.mock('../src/ui/primitives/action-menu-button.android', () => ({
  ActionMenuColumn: ({ actions }: { actions: { label: string }[] }) =>
    createElement(
      'menu',
      null,
      actions.map((action) => createElement('span', { key: action.label }, action.label)),
    ),
}));
vi.mock('../src/ui/primitives/material-menu.android', () => ({
  MaterialMenu: ({
    expanded,
    trigger,
    children,
  }: {
    expanded: boolean;
    trigger: ReactNode;
    children: ReactNode;
  }) => createElement('div', null, trigger, expanded ? children : null),
}));
type NativeRow = {
  title: string;
  detail?: string;
  tiles: { text: string }[];
  badge?: { label: string };
  menuLabel?: string;
  selected?: boolean;
  enabled: boolean;
  accessibilityLabel: string;
  rowTestID?: string;
  first: boolean;
  last: boolean;
  onRowPress(event: { nativeEvent: { target: string } }): void;
  children?: ReactNode;
};
vi.mock('expo', () => ({
  requireNativeView: (_module: string, name: string) =>
    name === 'EnvironmentRowView'
      ? (row: NativeRow) =>
          createElement(
            'li',
            {
              'data-native-row': 'true',
              'data-testid': row.rowTestID,
              'aria-label': row.accessibilityLabel,
              'aria-selected': row.selected,
              'data-badge': row.badge?.label,
              'data-tiles': row.tiles.map((tile) => tile.text).join(','),
              'data-segment': `${row.first ? 'first' : ''}${row.last ? 'last' : ''}`,
              onClick: () => row.enabled && row.onRowPress({ nativeEvent: { target: 'row' } }),
            },
            row.title,
            row.menuLabel === undefined
              ? null
              : createElement('button', {
                  'aria-label': row.menuLabel,
                  onClick: (event: Event) => {
                    event.stopPropagation();
                    row.onRowPress({ nativeEvent: { target: 'menu' } });
                  },
                }),
            row.children,
          )
      : ({ slotName, children }: { slotName: string; children?: ReactNode }) =>
          createElement('span', { 'data-slot': slotName }, children),
}));
vi.mock('@expo/ui/jetpack-compose/modifiers', () => {
  const none = () => ({});
  return {
    Shapes: { Circle: {}, RoundedCorner: none },
    background: none,
    clip: none,
    defaultMinSize: none,
    fillMaxSize: none,
    fillMaxWidth: none,
    height: none,
    padding: none,
    size: none,
    clickable: (click: () => void) => ({ click }),
    selectable: (selected: boolean, select: () => void) => ({ selected, select }),
    semantics: ({ contentDescription }: { contentDescription?: string }) => ({
      label: contentDescription,
    }),
    testID: (id: string) => ({ id }),
  };
});
vi.mock('@expo/ui/jetpack-compose', () => {
  const attrs = (modifiers?: Modifier[]) => ({
    'aria-label': modifiers?.find((m) => m.label !== undefined)?.label,
    'data-testid': modifiers?.find((m) => m.id !== undefined)?.id,
    'aria-selected': modifiers?.find((m) => m.select !== undefined)?.selected,
    onClick: modifiers?.find((m) => m.click)?.click ?? modifiers?.find((m) => m.select)?.select,
  });
  const box =
    (tag: string) =>
    ({ children, modifiers }: { children?: ReactNode; modifiers?: Modifier[] }) =>
      createElement(tag, attrs(modifiers), children);
  const slot =
    (name: string) =>
    ({ children }: { children?: ReactNode }) =>
      createElement('span', { 'data-slot': name }, children);
  return {
    Box: box('div'),
    Row: box('div'),
    LazyColumn: box('ul'),
    BadgedBox: Object.assign(
      ({ children, modifiers }: { children?: ReactNode; modifiers?: Modifier[] }) =>
        createElement('div', { ...attrs(modifiers), 'data-badged': 'true' }, children),
      { Badge: slot('badge') },
    ),
    ListItem: Object.assign(box('li'), {
      HeadlineContent: slot('headline'),
      SupportingContent: slot('supporting'),
      LeadingContent: slot('leading'),
      TrailingContent: slot('trailing'),
    }),
    Host: ({ children }: { children?: ReactNode }) =>
      createElement('div', { 'data-host': 'compose' }, children),
    RNHostView: ({ children }: { children?: ReactNode }) =>
      createElement('div', { 'data-rn-host': 'true' }, children),
    Icon: ({ source }: { source: unknown }) => createElement('i', { 'data-icon': String(source) }),
    IconButton: ({
      children,
      onClick,
      modifiers,
    }: {
      children?: ReactNode;
      onClick(): void;
      modifiers?: Modifier[];
    }) =>
      createElement(
        'button',
        {
          ...attrs(modifiers),
          onClick: (event: Event) => {
            event.stopPropagation();
            onClick();
          },
        },
        children,
      ),
    Text: ({ children }: { children?: ReactNode }) => createElement('span', null, children),
  };
});

const { EnvironmentList, EnvironmentRow, EnvironmentSection } =
  await import('../src/ui/shell/environment-sheet-list.android');
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const container = document.createElement('div');
const root = createRoot(container);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
  sheetContent.ready = false;
  choose.mockClear();
});
afterEach(() => {
  act(() => root.render(null));
  vi.useRealTimers();
});

const hosts = Array.from({ length: 12 }, (_, index) => `host-${index}`);
const choose = vi.fn();
const menuOpen = vi.fn();

function sheet() {
  return (
    <EnvironmentList header={<header>Environments</header>} testID="environment-sheet">
      <EnvironmentSection title="Computers" footer="Pair more">
        <EnvironmentRow testID="environment-all" title="All" check selected onPress={choose} />
        {hosts.map((id, index) => (
          <EnvironmentRow
            key={id}
            testID={`drawer-host-${id}`}
            title={id}
            detail="Online"
            detailDot="green"
            singleLine
            {...(index === 0
              ? { tile: <i data-tile={id} /> }
              : {
                  tiles: [
                    {
                      key: id,
                      name: id,
                      ...(index === 2
                        ? { icon: { kind: 'emoji' as const, emoji: '🏠' } }
                        : index === 3
                          ? { icon: { kind: 'symbol' as const, id: 'laptop' as const } }
                          : {}),
                      fill: 'fill',
                      ink: 'ink',
                      size: 28,
                      inset: 6,
                      corner: 16,
                    },
                  ],
                })}
            glance={{ status: 'online', ...(index === 0 ? { pending: 2 } : {}) }}
            selected={false}
            menu={{
              label: `More for ${id}`,
              actions: [{ label: 'Customize', icon: 'settings', run: vi.fn() }],
              onOpen: menuOpen,
            }}
            onPress={choose}
          />
        ))}
      </EnvironmentSection>
      <EnvironmentSection>
        <EnvironmentRow title="Manage" icon="open" disclosure onPress={choose} />
      </EnvironmentSection>
    </EnvironmentList>
  );
}

function openTransitionEnds() {
  sheetContent.ready = true;
  act(() => sheetContent.listeners.forEach((listener) => listener()));
}
const frame = () => act(() => void vi.advanceTimersToNextFrame());
const rows = () => container.querySelectorAll('ul > li').length;
const total = hosts.length + 2;

it('presents the header and the loading indicator until the open transition ends', () => {
  act(() => root.render(sheet()));
  expect(container.querySelector('header')?.textContent).toBe('Environments');
  expect(
    container.querySelector('[data-testid="environment-sheet-loading"] progress'),
  ).not.toBeNull();
  expect(container.querySelector('[data-host]')).toBeNull();
  for (let index = 0; index < 5; index++) frame();
  expect(container.querySelector('[data-host]')).toBeNull();
  expect(rows()).toBe(0);
});

it('mounts every row in one batch once the sheet is up, then nothing more', () => {
  act(() => root.render(sheet()));
  openTransitionEnds();
  expect(container.querySelector('[data-testid="environment-sheet-loading"]')).toBeNull();
  expect(container.querySelectorAll('[data-host]')).toHaveLength(1);
  expect(rows()).toBe(total);
  expect(container.querySelector('ul')?.textContent).toContain('Pair more');
  expect(vi.getTimerCount()).toBe(0);
});

const settle = () => {
  act(() => root.render(sheet()));
  openTransitionEnds();
};

it('mounts each row as one native Compose row view, with no expo-ui element per row part', () => {
  settle();
  expect(container.querySelectorAll('[data-host]')).toHaveLength(1);
  expect(container.querySelectorAll('[data-native-row]')).toHaveLength(total);
  expect(container.querySelector('[data-slot="headline"]')).toBeNull();
  const first = container.querySelector('[data-testid="drawer-host-host-0"]')!;
  expect(first.getAttribute('aria-label')).toBe('host-0, Online');
  expect(first.getAttribute('data-badge')).toBe('2');
  expect(
    first.querySelector('[data-slot="tile"] [data-rn-host] [data-tile="host-0"]'),
  ).not.toBeNull();
  expect(
    container.querySelector('[data-testid="environment-all"]')?.getAttribute('aria-selected'),
  ).toBe('true');
  expect(
    container.querySelector('[data-testid="environment-all"]')?.getAttribute('data-segment'),
  ).toBe('first');

  const more = first.querySelector<HTMLButtonElement>('button[aria-label="More for host-0"]')!;
  expect(first.querySelector('[data-slot="menu"]')).toBeNull();
  act(() => more.click());
  expect(first.querySelector('[data-slot="menu"] menu')?.textContent).toBe('Customize');
  expect(choose).not.toHaveBeenCalled();

  act(() => (first as HTMLElement).click());
  expect(choose).toHaveBeenCalledOnce();
});

it('draws no badge on a Host with nothing pending or unread', () => {
  settle();
  const quiet = container.querySelector('[data-testid="drawer-host-host-1"]')!;
  expect(quiet.hasAttribute('data-badge')).toBe(false);
  expect(container.querySelectorAll('[data-badge]')).toHaveLength(1);
});

it('draws initial and emoji tiles natively and hosts only a symbol glyph in React Native', () => {
  settle();
  const row = (id: string) => container.querySelector(`[data-testid="drawer-host-${id}"]`)!;
  expect(row('host-1').getAttribute('data-tiles')).toBe('H');
  expect(row('host-1').querySelector('[data-rn-host]')).toBeNull();
  expect(row('host-2').getAttribute('data-tiles')).toBe('🏠');
  expect(row('host-2').querySelector('[data-rn-host]')).toBeNull();
  expect(row('host-3').querySelectorAll('[data-rn-host]')).toHaveLength(1);
  expect(
    row('host-3').querySelector('[data-slot="glyph-0"] [data-rn-host] [data-symbol="laptop"]'),
  ).not.toBeNull();
});
