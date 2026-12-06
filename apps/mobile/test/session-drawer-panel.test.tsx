// @vitest-environment jsdom
import { act, useLayoutEffect, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { HostClient } from '@botharness/host-client/client';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('../src/ui/primitives/resource-image', () => ({ ResourceImage: () => null }));
vi.mock('../src/host/native-source-drafts', () => import('./native-source-drafts-shim'));
vi.mock('react-native', () => import('./react-native-shim'));
vi.mock('react-native-svg', () => ({ default: () => null, Path: () => null, Circle: () => null }));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 83, left: 0, right: 0 }),
}));
vi.mock('../src/ui/shell/window-insets', () => ({
  useWindowInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }),
}));
vi.mock('react-native-keyboard-controller', () => ({
  KeyboardAvoidingView: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  KeyboardStickyView: ({
    children,
    offset,
  }: {
    children: ReactNode;
    offset: { closed: number; opened: number };
  }) => (
    <div data-testid="keyboard-sticky" data-opened={offset.opened}>
      {children}
    </div>
  ),
}));
const navigation = vi.hoisted(() => ({ push: vi.fn() }));
const menus = vi.hoisted(() => ({
  shown: [] as { title: string; actions: { text: string; onPress(): void }[] }[],
}));
vi.mock('../src/ui/primitives/app-dialog', () => ({
  showActionMenu: (title: string, actions: { text: string; onPress(): void }[]) =>
    menus.shown.push({ title, actions }),
}));
vi.mock('expo-router', () => ({
  router: navigation,
  useFocusEffect: (work: () => void | (() => void)) => useLayoutEffect(work, [work]),
}));
vi.mock('react-native-reanimated', () => import('./reanimated-shim'));
const edge = vi.hoisted(() => ({ on: false }));
vi.mock('../src/features/sessions/session-drawer-edge', () => ({
  get edgeBars() {
    return edge.on;
  },
  EdgeBar: ({ edge: side, children }: { edge: string; children: ReactNode }) => (
    <div data-edge={side}>{children}</div>
  ),
}));
vi.mock('react-native-screens/experimental', () => ({
  ScrollViewMarker: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('../src/ui/shell/tab-chrome', () => ({ useHideChromeOnScroll: () => undefined }));
vi.mock('../src/ui/shell/icons', () => import('./shell-icons-shim'));
vi.mock('../src/ui/bot-avatar', () => ({ BotPortrait: () => null }));
vi.mock('../src/ui/chat/model-brand-icon', () => ({ ModelBrandIcon: () => null }));
vi.mock('../src/ui/chat/row-status-glyph', () => ({
  RowStatusGlyph: ({ status }: { status: string }) => <span data-status={status} />,
}));
vi.mock('../src/ui/shell/host-tile', () => ({
  HostGlyph: ({ color }: { color: string }) => <span data-host-glyph={color} />,
}));
vi.mock('../src/host/native-host-look', () => ({
  useHostLook: (hostId: string) =>
    hostId === 'laptop'
      ? { icon: { kind: 'symbol', id: 'laptop' }, color: 'green' }
      : { icon: { kind: 'symbol', id: 'desktop' } },
}));
vi.mock('../src/ui/primitives/drawer-material', () => ({
  DrawerMaterial: () => null,
}));
vi.mock('../src/ui/surface/liquid-glass', () => ({ useLiquidGlass: () => false }));

import { Dimensions, Platform } from 'react-native';
import { MethodRefused } from '@botharness/host-client/client';
import { SessionDrawerPanel } from '../src/features/sessions/session-drawer-panel';
import { interfacePreferences } from '../src/ui/interface-preferences';
import { sessionQueries } from '../src/features/sessions/session-list-query';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root | undefined;
afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  sessionQueries.clear();
});

const now = Date.now();
function client(call: ReturnType<typeof vi.fn>): HostClient {
  return {
    call,
    subscribe: () => () => {},
    getSnapshot: () => ({ connection: { status: 'connected' } }),
    resource: () => ({ uri: '' }),
  } as unknown as HostClient;
}

async function render(
  props: {
    onOpen?(): void;
    onNew?(): void;
    canCreate?: boolean;
    second?: boolean;
    outdated?: boolean;
    variant?: 'drawer' | 'page';
    worktree?: boolean;
  } = {},
) {
  const call = vi.fn(
    async (_method: string, args: { search?: string; includeArchived?: boolean }) => ({
      queryVersion: 1,
      ...(args.includeArchived ? { includeArchived: true } : {}),
      sources: [{ kind: 'native' }],
      sessions: [
        {
          sessionId: 'fresh',
          title: 'Fresh work',
          ...(props.worktree
            ? {
                folderName: 'botharness-wt-login',
                cwd: '/work/botharness-wt-login',
                project: {
                  key: 'remote:github.com/acme/botharness',
                  name: 'BotHarness',
                  root: '/work/botharness',
                  worktree: 'botharness-wt-login',
                },
              }
            : { folderName: 'botharness', cwd: '/work/botharness' }),
          model: { provider: 'opencode-go', model: 'deepseek-v4.1-flash' },
          source: { kind: 'native' },
          running: true,
          lastPromptAt: now,
          updatedAt: now,
        },
        {
          sessionId: 'old',
          title: 'Old research',
          folderName: '笔记',
          source: { kind: 'native' },
          waiting: true,
          running: false,
          lastPromptAt: now - 5 * 86_400_000,
          updatedAt: now - 5 * 86_400_000,
        },
      ].filter((row) => !args.search || row.title.toLowerCase().includes(args.search)),
    }),
  );
  const view = document.createElement('div');
  root = createRoot(view);
  const other = vi.fn(async (_method: string, args: { includeArchived?: boolean }) => ({
    queryVersion: 1,
    ...(args.includeArchived ? { includeArchived: true } : {}),
    sources: [{ kind: 'bot', botSlug: 'ada', displayName: 'Ada' }],
    sessions: [
      {
        sessionId: 'remote',
        title: 'Remote review',
        folderName: 'deploy-tools',
        source: { kind: 'bot', botSlug: 'ada', displayName: 'Ada' },
        model: { provider: 'opencode-go', model: 'deepseek-v4.1-flash' },
        currentTarget: { kind: 'engine', engine: 'codex', model: 'gpt-6.2-sol' },
        running: false,
        lastPromptAt: now - 60_000,
        updatedAt: now - 60_000,
        sortedAt: now - 60_000,
      },
    ],
  }));
  await act(async () =>
    root!.render(
      <SessionDrawerPanel
        hosts={[
          { hostId: 'studio', hostName: 'Studio', client: client(call) },
          ...(props.second
            ? [{ hostId: 'laptop', hostName: 'Laptop', client: client(other) }]
            : []),
          ...(props.outdated
            ? [
                {
                  hostId: 'vps',
                  hostName: 'VPS-2c4g',
                  client: client(
                    vi.fn(async (method: string) => {
                      throw new MethodRefused(
                        'gateway/method-not-found',
                        `Unknown method botharness/${method}`,
                      );
                    }),
                  ),
                },
              ]
            : []),
        ]}
        title={props.second || props.outdated ? 'All environments' : 'Studio'}
        showHost={props.second === true || props.outdated === true}
        active
        selected={{ hostId: 'studio', sessionId: 'old' }}
        canCreate={props.canCreate ?? true}
        onOpen={props.onOpen ?? (() => {})}
        onNew={props.onNew ?? (() => {})}
        {...(props.variant === undefined ? {} : { variant: props.variant })}
      />,
    ),
  );
  await settle();
  return { view, call, other };
}

async function settle() {
  for (let tick = 0; tick < 3; tick += 1)
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
}

it('lists Sessions by day with the open one highlighted under the Environment name', async () => {
  const onOpen = vi.fn();
  const { view, call } = await render({ onOpen });
  expect(view.querySelector('[data-testid="session-drawer-environment"]')?.textContent).toBe(
    'Studio',
  );
  expect(call).toHaveBeenCalledWith(
    'sessionList',
    {
      search: '',
      sort: 'last-human-turn',
      source: 'all',
      limit: 200,
      includeArchived: true,
      queryVersion: 1,
    },
    expect.anything(),
  );
  const sections = [...view.querySelectorAll('section')].map((section) => section.textContent);
  expect(sections[0]).toContain('Today');
  expect(sections[0]).toContain('Fresh work');
  expect(sections[1]).toContain('Earlier');
  expect(sections[1]).toContain('Old research');
  const old = view.querySelector<HTMLElement>('[data-testid="host-session-old"]')!;
  expect(old.getAttribute('aria-selected')).toBe('true');
  expect(
    view.querySelector('[data-testid="host-session-fresh"]')?.getAttribute('aria-selected'),
  ).toBe('false');
  await act(async () => old.click());
  expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ sessionId: 'old' }));
});

it('expands the Search pill into a field only when tapped, and starts a New Session', async () => {
  const onNew = vi.fn();
  const { view, call } = await render({ onNew });
  expect(view.querySelector('[data-testid="session-drawer-search-field"]')).toBeNull();
  await act(async () =>
    view.querySelector<HTMLElement>('[data-testid="session-drawer-new"]')!.click(),
  );
  expect(onNew).toHaveBeenCalledOnce();
  await act(async () =>
    view.querySelector<HTMLElement>('[data-testid="session-drawer-search"]')!.click(),
  );
  const field = view.querySelector<HTMLTextAreaElement>(
    '[data-testid="session-drawer-search-field"]',
  )!;
  expect(field).not.toBeNull();
  expect(view.querySelector('[data-testid="session-drawer-new"]')).toBeNull();
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
    setter.call(field, 'old');
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => new Promise((resolve) => setTimeout(resolve, 300)));
  expect(call).toHaveBeenLastCalledWith(
    'sessionList',
    expect.objectContaining({ search: 'old' }),
    expect.anything(),
  );
  await act(async () =>
    view.querySelector<HTMLElement>('[data-testid="session-drawer-search-close"]')!.click(),
  );
  expect(view.querySelector('[data-testid="session-drawer-search-field"]')).toBeNull();
});

it('keeps Search and New Session at the window bottom inset, not the tab bar’s', async () => {
  const { view } = await render();
  const footer = view.querySelector<HTMLElement>('[data-testid="session-drawer-footer"]')!;
  expect(JSON.parse(footer.getAttribute('data-style')!)).toMatchObject({ paddingBottom: 34 });
  expect(view.querySelector('[data-testid="keyboard-sticky"]')!.getAttribute('data-opened')).toBe(
    '34',
  );
});

it('floats the header and footer over the list when the native edge bars exist', async () => {
  edge.on = true;
  try {
    const onNew = vi.fn();
    const { view } = await render({ onNew });
    const top = view.querySelector('[data-edge="top"]')!;
    expect(top.querySelector('[data-testid="session-drawer-environment"]')).not.toBeNull();
    const bottom = view.querySelector('[data-edge="bottom"]')!;
    const search = bottom.querySelector<HTMLElement>('[data-testid="session-drawer-search"]')!;
    expect(search.getAttribute('aria-label')).toBe('Search sessions');
    const create = bottom.querySelector<HTMLElement>('[data-testid="session-drawer-new"]')!;
    expect(create.textContent).toBe('New Session');
    await act(async () => create.click());
    expect(onNew).toHaveBeenCalledOnce();
    await act(async () => search.click());
    expect(view.querySelector('[data-testid="session-drawer-search-field"]')).not.toBeNull();
    expect(view.querySelector('[data-testid="session-drawer-new"]')).toBeNull();
  } finally {
    edge.on = false;
  }
});

it('gives Android the search and New Session footer without the native edge bars', async () => {
  const os = Platform.OS;
  Platform.OS = 'android';
  try {
    const onNew = vi.fn();
    const { view } = await render({ onNew });
    const footer = view.querySelector('[data-testid="session-drawer-footer"]')!;
    expect(footer.querySelector('[data-testid="session-drawer-search-field"]')).toBeNull();
    const create = footer.querySelector<HTMLElement>('[data-testid="session-drawer-new"]')!;
    expect(create.textContent).toBe('New Session');
    await act(async () => create.click());
    expect(onNew).toHaveBeenCalledOnce();
    await act(async () =>
      footer.querySelector<HTMLElement>('[data-testid="session-drawer-search"]')!.click(),
    );
    expect(view.querySelector('[data-testid="session-drawer-search-field"]')).not.toBeNull();
    expect(view.querySelector('[data-testid="session-drawer-new"]')).toBeNull();
  } finally {
    Platform.OS = os;
  }
});

it('opens the environment sheet from the environment chip', async () => {
  const { view } = await render();
  const chip = view.querySelector<HTMLElement>('[data-testid="session-drawer-environment"]')!;
  expect(chip.getAttribute('role')).toBe('button');
  await act(async () => chip.click());
  expect(navigation.push).toHaveBeenCalledWith('/environment');
});

it('keeps the environment chip one line tall and shows only its icon at accessibility sizes', async () => {
  const size = vi
    .spyOn(Dimensions, 'get')
    .mockReturnValue({ width: 390, height: 844, scale: 3, fontScale: 3 });
  try {
    const { view } = await render();
    const chip = view.querySelector<HTMLElement>('[data-testid="session-drawer-environment"]')!;
    expect(chip.textContent).toBe('');
    expect(chip.getAttribute('aria-label')).toBe('Studio');
  } finally {
    size.mockRestore();
  }
});

it('hides New Session from a member', async () => {
  const { view } = await render({ canCreate: false });
  expect(view.querySelector('[data-testid="session-drawer-new"]')).toBeNull();
});

it('merges every Computer’s Sessions under All with the three-column rows', async () => {
  const { view, other } = await render({ second: true });
  expect(other).toHaveBeenCalledOnce();
  const ids = [...view.querySelectorAll('[data-testid^="host-session-"]')].map((row) =>
    row.getAttribute('data-testid'),
  );
  expect(ids).toEqual(['host-session-fresh', 'host-session-remote', 'host-session-old']);
  const remote = view.querySelector('[data-testid="host-session-remote"]')!;
  const place = remote.querySelector('[data-testid="session-place-remote"]')!;
  expect(place.textContent).toBe('Laptop · deploy-tools');
  expect(place.querySelector('[data-host-glyph]')).not.toBeNull();
  expect(remote.querySelector('[data-testid="session-bot-remote"]')).not.toBeNull();
  expect(view.querySelector('[data-testid="session-monogram-fresh"]')?.textContent).toBe('BO');
  expect(view.querySelector('[data-testid="session-monogram-old"]')?.textContent).toBe('笔');
  const status = (id: string) =>
    view
      .querySelector(`[data-testid="session-status-${id}"] [data-status]`)
      ?.getAttribute('data-status');
  expect(status('fresh')).toBe('working');
  expect(status('old')).toBe('needs-you');
  expect(status('remote')).toBe('done');
  expect(view.querySelector('[data-testid="session-model-fresh"]')).not.toBeNull();
  expect(view.querySelector('[data-testid="session-model-old"]')).toBeNull();
  const badge = (id: string) =>
    view.querySelector(`[data-testid="session-model-${id}"] [data-testid="external-engine-badge"]`);
  expect(badge('remote')).not.toBeNull();
  expect(badge('fresh')).toBeNull();
  expect(remote.getAttribute('aria-label')).toContain('gpt-6.2-sol, External engine');
  expect(remote.getAttribute('aria-label')).not.toContain('deepseek');
});

it('colours the leading tile by folder and the Host icon by environment', async () => {
  const { view } = await render({ second: true });
  const fill = (id: string) =>
    JSON.parse(
      view.querySelector(`[data-testid="session-monogram-${id}"]`)!.getAttribute('data-style')!,
    ).backgroundColor;
  expect(fill('fresh')).not.toBe(fill('old'));
  const ink = (id: string) =>
    view
      .querySelector(`[data-testid="session-host-mark-${id}"] [data-host-glyph]`)!
      .getAttribute('data-host-glyph');
  expect(ink('fresh')).toBe(ink('old'));
  expect(ink('remote')).not.toBe(ink('fresh'));
});

it('puts the status beside the name and the model icon beside the place line', async () => {
  const { view } = await render();
  const titleLine = view.querySelector('[data-testid="session-title-line-fresh"]')!;
  const placeLine = view.querySelector('[data-testid="session-place-line-fresh"]')!;
  expect(titleLine.textContent).toContain('Fresh work');
  expect(titleLine.querySelector('[data-testid="session-status-fresh"]')).not.toBeNull();
  expect(placeLine.querySelector('[data-testid="session-place-fresh"]')).not.toBeNull();
  expect(placeLine.querySelector('[data-testid="session-model-fresh"]')).not.toBeNull();
  expect(titleLine.querySelector('[data-testid="session-model-fresh"]')).toBeNull();
});

it('hides Bot Sessions when the device preference says so and keeps native ones', async () => {
  await act(async () => interfacePreferences.setHideBotSessions(true));
  try {
    const { view } = await render({ second: true });
    const ids = [...view.querySelectorAll('[data-testid^="host-session-"]')].map((row) =>
      row.getAttribute('data-testid'),
    );
    expect(ids).toEqual(['host-session-fresh', 'host-session-old']);
  } finally {
    await act(async () => interfacePreferences.setHideBotSessions(false));
  }
});

it('renders the Stacked-style Session list with ✎ in the header and Search above the rows', async () => {
  const onNew = vi.fn();
  const onOpen = vi.fn();
  const { view } = await render({ variant: 'page', onNew, onOpen });
  expect(view.querySelector('[data-testid="session-list"]')).not.toBeNull();
  expect(view.querySelector('[data-testid="session-drawer"]')).toBeNull();
  expect(view.querySelector('[data-testid="session-drawer-new"]')).toBeNull();
  const search = view.querySelector('[data-testid="session-drawer-search"]')!;
  const list = view.querySelector('[data-testid="host-session-fresh"]')!;
  expect(search.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  await act(async () =>
    view.querySelector<HTMLElement>('[data-testid="session-list-new"]')!.click(),
  );
  expect(onNew).toHaveBeenCalledOnce();
  await act(async () =>
    view.querySelector<HTMLElement>('[data-testid="host-session-fresh"]')!.click(),
  );
  expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ sessionId: 'fresh' }));
});

it('hides ✎ from a member on the Stacked-style Session list', async () => {
  const { view } = await render({ variant: 'page', canCreate: false });
  expect(view.querySelector('[data-testid="session-list-new"]')).toBeNull();
});

it('takes the Host’s needs-you rule for list status and falls back for an older Host', async () => {
  const { sessionRowStatus } = await import('../src/features/sessions/session-drawer-row');
  const { readHostSessionList } = await import('@botharness/host-client/host-sessions');
  const read = await readHostSessionList(
    client(
      vi.fn(async () => ({
        queryVersion: 1,
        sources: [{ kind: 'native' }],
        sessions: [
          {
            sessionId: 'failed',
            source: { kind: 'native' },
            running: false,
            status: 'needs-you',
            attention: 'failed',
            updatedAt: now,
          },
          {
            sessionId: 'odd',
            source: { kind: 'native' },
            running: true,
            status: 'later',
            attention: 'maybe',
            updatedAt: now,
          },
        ],
      })),
    ),
    {},
  );
  const [failed, odd] = read.sessions;
  expect(failed).toMatchObject({ status: 'needs-you', attention: 'failed' });
  expect(odd).not.toHaveProperty('status');
  expect(odd).not.toHaveProperty('attention');
  expect(sessionRowStatus(failed!)).toBe('needs-you');
  expect(sessionRowStatus(odd!)).toBe('working');
  expect(sessionRowStatus({ running: true, status: 'idle' })).toBe('done');
  expect(sessionRowStatus({ running: false, status: 'running' })).toBe('working');
  expect(sessionRowStatus({ running: false, attention: 'question' })).toBe('needs-you');
  expect(sessionRowStatus({ running: false, waiting: true })).toBe('needs-you');
  expect(sessionRowStatus({ running: false })).toBe('done');
});

it('shows the cached Sessions at once when the drawer opens again, and refreshes them in the background', async () => {
  const { view, call } = await render();
  expect(view.textContent).toContain('Fresh work');
  act(() => root?.unmount());
  let answer: (value: unknown) => void = () => undefined;
  call.mockImplementation(
    () =>
      new Promise<never>((resolve) => {
        answer = resolve as (value: unknown) => void;
      }),
  );
  const again = document.createElement('div');
  root = createRoot(again);
  await act(async () =>
    root!.render(
      <SessionDrawerPanel
        hosts={[{ hostId: 'studio', hostName: 'Studio', client: client(call) }]}
        title="Studio"
        showHost={false}
        active
        canCreate
        onOpen={() => {}}
        onNew={() => {}}
      />,
    ),
  );
  expect(again.textContent).toContain('Fresh work');
  expect(again.textContent).toContain('Old research');
  expect(call).toHaveBeenCalledTimes(2);
  await act(async () =>
    answer({
      queryVersion: 1,
      includeArchived: true,
      sources: [{ kind: 'native' }],
      sessions: [
        {
          sessionId: 'newer',
          title: 'Newer work',
          source: { kind: 'native' },
          running: false,
          lastPromptAt: now,
          updatedAt: now,
        },
      ],
    }),
  );
  await settle();
  expect(again.textContent).toContain('Newer work');
  expect(again.textContent).not.toContain('Old research');
});

it('opens 文件夹外观 from a long press on a Session whose folder the Owner can see', async () => {
  menus.shown.length = 0;
  const { view } = await render({ second: true });
  const fresh = view.querySelector<HTMLElement>('[data-testid="host-session-fresh"]')!;
  await act(async () => fresh.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true })));
  expect(menus.shown.map((menu) => menu.title)).toEqual(['botharness']);
  await act(async () => menus.shown[0]!.actions[0]!.onPress());
  expect(navigation.push).toHaveBeenCalledWith({
    pathname: '/folder-look',
    params: {
      hostId: 'studio',
      path: '/work/botharness',
      folderName: 'botharness',
      autoColor: expect.any(String),
    },
  });
  const remote = view.querySelector<HTMLElement>('[data-testid="host-session-remote"]')!;
  await act(async () => remote.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true })));
  expect(menus.shown).toHaveLength(1);
});

it('names a worktree Session by its repository and edits the main checkout’s look', async () => {
  menus.shown.length = 0;
  const { view } = await render({ worktree: true });
  expect(view.querySelector('[data-testid="session-place-fresh"]')?.textContent).toBe(
    'BotHarness · botharness-wt-login',
  );
  expect(view.querySelector('[data-testid="session-monogram-fresh"]')?.textContent).toBe('BH');
  const fresh = view.querySelector<HTMLElement>('[data-testid="host-session-fresh"]')!;
  await act(async () => fresh.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true })));
  expect(menus.shown.map((menu) => menu.title)).toEqual(['BotHarness']);
  await act(async () => menus.shown[0]!.actions[0]!.onPress());
  expect(navigation.push).toHaveBeenCalledWith({
    pathname: '/folder-look',
    params: {
      hostId: 'studio',
      path: '/work/botharness',
      folderName: 'BotHarness',
      autoColor: expect.any(String),
    },
  });
});

it('keeps other environments and asks to update an older Host in All environments (#6239)', async () => {
  const { view } = await render({ outdated: true });
  expect(view.textContent).toContain('Fresh work');
  const alert = view.querySelector('[role="alert"]');
  expect(alert?.textContent).toBe('Tobs on VPS-2c4g is older. Update it to 1.8.0.');
  const details = [...view.querySelectorAll('[aria-label="Details"]')];
  expect(details).toHaveLength(1);
  act(() => (details[0] as HTMLElement).click());
  expect(view.textContent).toContain('VPS-2c4g: Sessions need Tobs 1.8.0');
});
