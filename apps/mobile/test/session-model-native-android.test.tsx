// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, createElement, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';

const sized = vi.hoisted(() => [] as ((box: { width: number; height: number }) => void)[]);

type Modifier = {
  click?: () => void;
  select?: () => void;
  selected?: boolean;
  label?: string;
  id?: string;
  fill?: string;
};

vi.mock('react-native', () => ({
  StyleSheet: { absoluteFill: {} },
  View: ({ children }: { children?: ReactNode }) => createElement('div', null, children),
}));
vi.mock('react-native-svg', () => ({ default: () => null, Path: () => null }));
vi.mock('../src/ui/design/theme', () => ({
  useDesignTheme: () => ({
    scheme: 'light',
    touch: 48,
    color: { muted: 'gray', fg: 'ink', accent: 'blue', accentText: 'blue', danger: 'red' },
    layer: { raised: { fill: 'fill', chosen: 'chosen' } },
    type: { title: { line: 22 } },
  }),
}));
vi.mock('../src/ui/design/material-tokens', () => ({
  hostTheme: () => ({ colorOverrides: { surfaceContainerLow: 'sheet' } }),
}));
vi.mock('../src/ui/chat/model-target-icon', () => ({
  ModelTargetIcon: ({ target }: { target: { brand?: string } }) =>
    createElement('i', { 'data-brand': target.brand }),
}));
vi.mock('../src/ui/chat/session-model-filter-strip', () => ({
  ModelFilterGlyph: ({ brand, sub }: { brand?: string; sub: boolean }) =>
    createElement('b', { 'data-filter-brand': brand, 'data-sub': String(sub) }),
}));
vi.mock('../src/ui/shell/icons', () => ({ RefreshIcon: () => createElement('i') }));
vi.mock('../src/ui/chat/sheet', () => ({ SHEET_GROUP: 'raised' }));
vi.mock('../src/ui/primitives/row-icon-source.android', () => ({
  ROW_ICON_SOURCES: { check: 'check', refresh: 'refresh' },
}));
vi.mock('../src/ui/primitives/inline-loading-indicator.android', () => ({
  InlineLoadingIndicator: ({ accessibilityLabel }: { accessibilityLabel?: string }) =>
    createElement('progress', { 'aria-label': accessibilityLabel }),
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
  MaterialMenuGroup: ({
    items,
  }: {
    items: { key: string; label: string; testID: string; onPress(): void }[];
  }) =>
    createElement(
      'menu',
      null,
      items.map((item) =>
        createElement(
          'button',
          { key: item.key, 'data-testid': item.testID, onClick: item.onPress },
          item.label,
        ),
      ),
    ),
}));
vi.mock('@expo/ui/jetpack-compose/modifiers', () => {
  const none = () => ({});
  return {
    Shapes: { Circle: {} },
    background: (fill: string) => ({ fill }),
    border: none,
    clip: none,
    defaultMinSize: none,
    fillMaxSize: none,
    fillMaxWidth: none,
    padding: none,
    size: none,
    weight: none,
    width: none,
    matchParentSize: none,
    onSizeChanged: (handler: (box: { width: number; height: number }) => void) => {
      sized.push(handler);
      return {};
    },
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
    'data-fill': modifiers?.find((m) => m.fill !== undefined)?.fill,
    'aria-selected': modifiers?.find((m) => m.select !== undefined)?.selected,
    onClick:
      modifiers?.find((m) => m.click ?? m.select)?.click ??
      modifiers?.find((m) => m.select)?.select,
  });
  const box =
    (tag: string) =>
    ({ children, modifiers }: { children?: ReactNode; modifiers?: Modifier[] }) =>
      createElement(tag, attrs(modifiers), children);
  const slot =
    (name: string) =>
    ({ children }: { children?: ReactNode }) =>
      createElement('span', { 'data-slot': name }, children);
  const item = ({
    children,
    modifiers,
    colors,
  }: {
    children?: ReactNode;
    modifiers?: Modifier[];
    colors?: { containerColor?: string };
  }) => createElement('li', { ...attrs(modifiers), 'data-fill': colors?.containerColor }, children);
  const ListItem = Object.assign(item, {
    HeadlineContent: slot('headline'),
    SupportingContent: slot('supporting'),
    LeadingContent: slot('leading'),
    TrailingContent: slot('trailing'),
  });
  return {
    Box: ({
      children,
      modifiers,
      contentAlignment,
    }: {
      children?: ReactNode;
      modifiers?: Modifier[];
      contentAlignment?: string;
    }) => createElement('div', { ...attrs(modifiers), 'data-align': contentAlignment }, children),
    Column: box('div'),
    Row: box('div'),
    LazyColumn: box('ul'),
    LazyRow: box('menu'),
    ListItem,
    Host: ({ children }: { children?: ReactNode }) =>
      createElement('div', { 'data-host': 'compose' }, children),
    ModalBottomSheet: ({
      children,
      onDismissRequest,
    }: {
      children?: ReactNode;
      onDismissRequest?: () => void;
    }) =>
      createElement(
        'dialog',
        { open: true },
        createElement('button', { 'data-testid': 'drag-handle', onClick: onDismissRequest }),
        children,
      ),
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
    }) => createElement('button', { ...attrs(modifiers), onClick }, children),
    TextButton: ({
      children,
      onClick,
      modifiers,
    }: {
      children?: ReactNode;
      onClick(): void;
      modifiers?: Modifier[];
    }) => createElement('button', { ...attrs(modifiers), onClick }, children),
    Text: box('span'),
  };
});

const { NativeSessionModelSheet } = await import('../src/ui/chat/session-model-native.android');
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const container = document.createElement('div');
const root = createRoot(container);
afterEach(() => {
  act(() => root.render(null));
  sized.length = 0;
});

const props = {
  visible: true,
  title: 'Model choice',
  closeLabel: 'Close',
  retryLabel: 'Retry',
  savingLabel: 'Saving',
  loading: false,
  refreshLabel: 'Refresh models',
  refreshingLabel: 'Refreshing models',
  refreshing: false,
  current: 'default',
  sections: [
    {
      id: 'default' as const,
      title: '',
      data: [{ key: 'default', name: 'Use the Default preset', accessible: 'default' }],
    },
    {
      id: 'api' as const,
      title: 'API models',
      data: [
        {
          key: 'flash',
          name: 'V4.1 Flash',
          brand: 'deepseek' as const,
          detail: 'DeepSeek',
          tag: 'opencode-go',
          accessible: 'V4.1 Flash, opencode-go',
        },
        { key: 'resting', name: 'M3', disabled: true, accessible: 'M3' },
      ],
    },
  ],
  filters: [
    {
      key: 'api:deepseek',
      brand: 'deepseek' as const,
      source: 'api' as const,
      title: 'DeepSeek',
      accessible: 'DeepSeek',
    },
  ],
  filter: undefined as string | undefined,
  filterLabel: 'Providers',
  effortLabel: 'Reasoning effort',
  onClose: vi.fn(),
  onRetry: vi.fn(),
  onRefresh: vi.fn(),
  onFilter: vi.fn(),
  onEffort: vi.fn(),
  onChoose: vi.fn(),
};

function render(overrides: Partial<typeof props> & Record<string, unknown> = {}) {
  act(() => root.render(createElement(NativeSessionModelSheet, { ...props, ...overrides })));
}

it('lays out the header and every model row in one Compose tree, not a host per row', () => {
  render();
  expect(container.querySelectorAll('[data-host]')).toHaveLength(1);
  expect(container.querySelector('dialog > div > div')?.textContent).toContain('Model choice');
  const rows = [...container.querySelectorAll('ul li')];
  expect(rows.map((row) => row.getAttribute('aria-label'))).toEqual([
    'default',
    'V4.1 Flash, opencode-go',
    'M3',
  ]);
  expect(rows[1]!.querySelector('[data-slot="headline"]')?.textContent).toBe('V4.1 Flash');
  expect(rows[1]!.querySelector('[data-slot="trailing"]')?.textContent).toBe('opencode-go');
  expect(rows[0]!.querySelector('[data-icon="check"]')).not.toBeNull();
  expect(container.querySelector('ul')?.textContent).toContain('API models');
});

it('chooses an enabled row and ignores a disabled one', () => {
  render();
  act(() =>
    container.querySelector<HTMLElement>('[aria-label="V4.1 Flash, opencode-go"]')!.click(),
  );
  expect(props.onChoose).toHaveBeenCalledWith('flash');
  act(() => container.querySelector<HTMLElement>('[aria-label="M3"]')!.click());
  expect(props.onChoose).toHaveBeenCalledTimes(1);
});

it('shows the standard loading indicator inside the sheet while the list loads', () => {
  render({ loading: true });
  expect(container.querySelector('ul')).toBeNull();
  expect(container.querySelector('li')).toBeNull();
  expect(container.querySelector('dialog progress')?.getAttribute('aria-label')).toBe(
    'Refreshing models',
  );
  expect(container.querySelector('[data-testid="session-model-refresh"]')).not.toBeNull();
});

it('has no close button on Android; the drag handle and Back dismiss the sheet', () => {
  const onClose = vi.fn();
  render({ onClose });
  expect(container.querySelector('[data-testid="session-model-close"]')).toBeNull();
  expect(container.querySelector('[aria-label="Close"]')).toBeNull();
  act(() => (container.querySelector('[data-testid="drag-handle"]') as HTMLElement).click());
  expect(onClose).toHaveBeenCalledOnce();
});

it('keeps the provider filter row inside the list under the Default row and toggles it', () => {
  render();
  const list = container.querySelector('ul')!;
  const order = [...list.children].map((node) => node.tagName.toLowerCase());
  expect(order.indexOf('menu')).toBe(order.indexOf('li') + 1);
  const chip = list.querySelector<HTMLElement>(
    '[data-testid="session-model-filter-api:deepseek"]',
  )!;
  expect(chip.getAttribute('aria-label')).toBe('DeepSeek');
  act(() => chip.click());
  expect(props.onFilter).toHaveBeenCalledWith('api:deepseek');
});

it('swaps the refresh button for progress and offers a retry on failure', () => {
  render({ refreshing: true });
  expect(container.querySelector('[data-testid="session-model-refresh"]')).toBeNull();
  expect(
    container
      .querySelector('[data-testid="session-model-refreshing"] progress')
      ?.getAttribute('aria-label'),
  ).toBe('Refreshing models');
  render({ failure: 'Could not load models' });
  expect(container.textContent).toContain('Could not load models');
  act(() => container.querySelector<HTMLElement>('[data-testid="session-model-retry"]')!.click());
  expect(props.onRetry).toHaveBeenCalledOnce();
});

it('opens the effort menu under the chosen row and applies a level', () => {
  render({
    current: 'flash',
    effort: {
      key: 'flash',
      current: '',
      options: [
        { id: '', name: 'Default' },
        { id: 'high', name: 'High' },
      ],
    },
  });
  const effort = container.querySelector<HTMLElement>('[data-testid="session-model-effort"]')!;
  expect(effort.textContent).toContain('Default');
  act(() => effort.click());
  act(() =>
    container.querySelector<HTMLElement>('[data-testid="session-model-effort-high"]')!.click(),
  );
  expect(props.onEffort).toHaveBeenCalledWith('high');
});

it('keeps the React Native filter chip ripple inside the chip', () => {
  const source = readFileSync(
    join(__dirname, '../src/ui/chat/session-model-filter-strip.tsx'),
    'utf8',
  );
  expect(source).toContain('android_ripple');
  expect(source).not.toMatch(/borderless:\s*true/);
});

it('keeps the loading indicator up until the first model row has a size', () => {
  render({ loading: true });
  expect(container.querySelector('dialog progress')).not.toBeNull();
  render();
  expect(container.querySelectorAll('ul li').length).toBeGreaterThan(0);
  expect(container.querySelector('dialog progress')?.getAttribute('aria-label')).toBe(
    'Refreshing models',
  );
  act(() => sized.at(-1)!({ width: 360, height: 0 }));
  expect(container.querySelector('dialog progress')).not.toBeNull();
  act(() => sized.at(-1)!({ width: 360, height: 56 }));
  expect(container.querySelector('dialog progress')).toBeNull();
  render({ visible: false });
  render({ loading: true });
  render();
  expect(container.querySelector('dialog progress')).not.toBeNull();
});

it('drops the loading indicator when the loaded list has no rows', () => {
  render({ sections: [] });
  expect(container.querySelector('dialog progress')).toBeNull();
});

it('draws the refresh glyph in Compose so the tap reaches the button', () => {
  render();
  const refresh = container.querySelector<HTMLElement>('[data-testid="session-model-refresh"]')!;
  expect(refresh.querySelector('[data-rn-host]')).toBeNull();
  expect(refresh.querySelector('[data-icon="refresh"]')).not.toBeNull();
  act(() => refresh.click());
  expect(props.onRefresh).toHaveBeenCalledOnce();
});

it('lays the filter chip target over its glyph so a tap on the glyph selects the chip', () => {
  render();
  const target = container.querySelector<HTMLElement>(
    '[data-testid="session-model-filter-api:deepseek"]',
  )!;
  expect(target.querySelector('[data-rn-host]')).toBeNull();
  const chip = target.parentElement!;
  const children = [...chip.children];
  expect(children.indexOf(target)).toBeGreaterThan(
    children.findIndex((child) => child.hasAttribute('data-rn-host')),
  );
  expect(children.some((child) => child.hasAttribute('data-rn-host'))).toBe(true);
});

it('puts the loading indicator at the top of the body so the half-open sheet shows it', () => {
  render({ loading: true });
  const loader = container.querySelector('[data-testid="session-model-loading"]')!;
  expect(loader.querySelector('progress')?.getAttribute('aria-label')).toBe('Refreshing models');
  expect(loader.parentElement?.getAttribute('data-align')).toBe('topCenter');
  render();
  expect(
    container
      .querySelector('[data-testid="session-model-loading"]')
      ?.parentElement?.getAttribute('data-align'),
  ).toBe('topCenter');
});

it('draws the loader under an opaque list so the first drawn rows cover it at once', () => {
  render({
    note: 'This turn keeps its model.',
    effort: { key: 'default', current: '', options: [{ id: '', name: 'Default' }] },
  });
  const loader = container.querySelector('[data-testid="session-model-loading"]')!;
  const list = container.querySelector('ul')!;
  expect(loader.parentElement).toBe(list.parentElement);
  expect(loader.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  const items = [...list.children];
  expect(items.length).toBeGreaterThan(3);
  for (const node of items) {
    const fill =
      node.getAttribute('data-fill') ??
      node.querySelector('[data-fill]')?.getAttribute('data-fill');
    expect(fill, node.outerHTML.slice(0, 80)).toBe('sheet');
  }
});
