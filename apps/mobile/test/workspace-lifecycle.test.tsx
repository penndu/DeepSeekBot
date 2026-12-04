// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { View } from 'react-native';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { t } from '../src/ui/strings';
import { StackRouter } from '../node_modules/expo-router/build/react-navigation/routers/StackRouter.js';
import type { CloudRow } from '../src/cloud/client';
import { publicInstance, MOBILE_REDIRECT_URI } from '../src/cloud/instance-contract';

const fixture = vi.hoisted(() => ({
  rows: [] as CloudRow[],
  hosts: [
    { hostId: 'a', hostName: 'A', routes: ['https://a.test'], deviceId: 'qa', credential: 'first' },
    {
      hostId: 'b',
      hostName: 'B',
      routes: ['https://b.test'],
      deviceId: 'qa',
      credential: 'second',
    },
  ],
  selected: 'a',
  hostListeners: new Set<() => void>(),
  cloudListeners: new Set<() => void>(),
  invalidations: 0,
  filter: 'all',
  status: {} as Record<string, string>,
  backs: 0,
  pushed: [] as string[],
}));
vi.mock('react-native', async () => ({
  ...(await import('./react-native-shim')),
  BackHandler: { addEventListener: () => ({ remove() {} }) },
}));
vi.mock('expo-router', () => ({
  useNavigationContainerRef: () => navigation,
  usePathname: () => '/',
  useGlobalSearchParams: () => ({}),
  router: { push: (path: string) => fixture.pushed.push(path) },
  useRouter: () => ({ back: () => fixture.backs++, push: () => {} }),
}));
vi.mock('expo-status-bar', () => ({ StatusBar: () => null }));
vi.mock('expo-symbols', () => ({ SymbolView: () => null }));
vi.mock('react-native-svg', () => ({
  default: () => null,
  Path: () => null,
  Rect: () => null,
  Circle: () => null,
}));
vi.mock('react-native-gesture-handler', () => {
  const gesture = {
    enabled: () => gesture,
    hitSlop: () => gesture,
    activeOffsetX: () => gesture,
    failOffsetY: () => gesture,
    onStart: () => gesture,
    onUpdate: () => gesture,
    onEnd: () => gesture,
  };
  return {
    Gesture: { Pan: () => gesture },
    GestureDetector: ({ children }: { children: unknown }) => children,
  };
});
vi.mock('react-native-reanimated', async () => ({
  default: { View: (await import('./react-native-shim')).View },
  makeMutable: (value: number) => ({ value }),
  ReduceMotion: {},
  useAnimatedStyle: () => ({}),
  useReducedMotion: () => true,
  withSpring: (value: number) => value,
  runOnJS: (callback: unknown) => callback,
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock('../src/ui/primitives/drawer-material', () => ({
  SidebarMaterial: () => null,
  DrawerMaterial: () => null,
}));
vi.mock('../src/ui/surface/liquid-glass', () => ({ useLiquidGlass: () => false }));
vi.mock('../src/ui/primitives/sheet-screen', async () => {
  const { createElement } = await import('react');
  return {
    SheetScreen: ({
      children,
      onMount,
    }: {
      children?: import('react').ReactNode;
      onMount?: import('react').Ref<HTMLDivElement>;
    }) => createElement('div', { ref: onMount }, children),
  };
});
vi.mock('../src/ui/primitives/sheet-header', async () => {
  const { createElement } = await import('react');
  return {
    SheetHeader: ({ title, trailing }: { title: string; trailing?: import('react').ReactNode }) =>
      createElement('div', null, createElement('h2', { role: 'header' }, title), trailing),
  };
});
vi.mock('../src/ui/chat/sheet', () => ({ SHEET_GROUP: 'raised' }));
vi.mock('../src/ui/primitives/read-failure', () => ({ ReadFailure: () => null }));
vi.mock('../src/ui/primitives/action-menu-button', () => ({ ActionMenuButton: () => null }));
vi.mock('../src/ui/primitives/app-dialog', () => ({
  showActionMenu: () => {},
  showAppDialog: () => {},
}));
vi.mock('../src/host/native-host-look', () => ({
  useHostLook: () => ({ icon: { kind: 'symbol', id: 'desktop' } }),
  useHostLooks: () => () => ({ icon: { kind: 'symbol', id: 'desktop' } }),
}));
vi.mock('../src/host/native-conversation-filter', () => ({
  conversationFilter: {
    set: (value: string) => {
      fixture.filter = value;
    },
  },
  useConversationFilter: () => [fixture.filter],
}));
vi.mock('../src/host/native-connect-account', () => ({
  connectAccount: { email: async () => null },
}));
vi.mock('expo-image', () => ({ Image: () => null }));
vi.mock('../src/account/native-account-profile', () => ({
  accountProfile: { getSnapshot: () => ({ status: 'signed-out' }), refresh: async () => undefined },
  useAccountProfile: () => ({ status: 'signed-out' }),
}));
vi.mock('../src/host/native-carrier', () => ({ nativeCarrier: () => ({}) }));
vi.mock('@botharness/host-client/client', () => ({
  createHostClient: () => ({ call: async () => ({ items: [] }) }),
}));
vi.mock('../src/cloud/native', () => ({
  useCloudSnapshot: () => ({ rows: fixture.rows, ready: true, busy: false }),
  cloudClient: {
    getSnapshot: () => ({ rows: fixture.rows }),
    subscribe: (fn: () => void) => {
      fixture.cloudListeners.add(fn);
      return () => fixture.cloudListeners.delete(fn);
    },
  },
}));
vi.mock('../src/host/host-session', () => ({
  useHostSessions: () =>
    fixture.hosts.map((saved) => ({
      saved,
      snapshot: {
        connection: { status: fixture.status[saved.hostId] ?? 'connected', route: saved.routes[0] },
      },
      attention: {
        status: 'ready',
        sections: { action: [], replies: [], unread: [], handled: [] },
      },
    })),
  useHostSession: () => ({
    hosts: fixture.hosts,
    saved: fixture.hosts.find((host) => host.hostId === fixture.selected),
  }),
  useHostSnapshot: () => ({
    connection: {
      status: fixture.status[fixture.selected] ?? 'connected',
      route: 'https://a.test',
    },
  }),
  useInbox: () => ({
    status: 'ready',
    sections: { action: [], replies: [], unread: [], handled: [] },
  }),
  hostSession: {
    switchTo: async (id: string, current: () => boolean) => {
      if (!current()) return false;
      fixture.selected = id;
      for (const listener of fixture.hostListeners) listener();
      return true;
    },
    getState: () => ({
      hosts: fixture.hosts,
      saved: fixture.hosts.find((host) => host.hostId === fixture.selected),
    }),
    subscribe: (fn: () => void) => {
      fixture.hostListeners.add(fn);
      return () => fixture.hostListeners.delete(fn);
    },
  },
}));
import { useWorkspaceNavigation } from '../src/ui/shell/native-workspace-navigation';
import { EnvironmentSheetScreen } from '../src/ui/shell/environment-sheet';
import { hostDrawer } from '../src/ui/shell/host-drawer-state';

const stack = StackRouter({ initialRouteName: '(tabs)' });
const routeNames = ['(tabs)', 'dm/[slug]', 'cloud-channels', 'cloud-services'];
const options = { routeNames, routeParamList: {}, routeGetIdList: {} };
function initialState(): Parameters<typeof stack.getStateForAction>[0] {
  return {
    stale: false,
    type: 'stack',
    key: 'root',
    routeKeySeq: 0,
    index: 0,
    routeNames,
    routes: [{ key: 'tabs', name: '(tabs)' }],
  };
}
let state = initialState();
const navigation = {
  isReady: () => true,
  getRootState: () => state,
  dispatch(action: Parameters<typeof stack.getStateForAction>[1]) {
    const result = stack.getStateForAction(state, action, options);
    if (typeof result === 'object') state = result.state;
  },
};
const invalidate = () => {
  fixture.invalidations++;
};
function Entry() {
  const mounted = useWorkspaceNavigation(invalidate);
  return (
    <View ref={mounted}>
      <EnvironmentSheetScreen />
    </View>
  );
}
const row = (): CloudRow => ({
  config: publicInstance({
    instanceId: 'cloud',
    environment: 'uat',
    server: 'https://cloud.example.test',
    clientId: 'client_test',
    issuer: 'https://api.workos.com/user_management/client_test',
    authkitDomain: 'test-staging.authkit.app',
    mobileRedirectUri: MOBILE_REDIRECT_URI,
  }),
  hasSession: true,
  sessionUserId: 'user_a',
});
let root: Root;
let node: HTMLDivElement;
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
beforeEach(async () => {
  state = initialState();
  fixture.rows = [row()];
  fixture.selected = 'a';
  fixture.invalidations = 0;
  fixture.backs = 0;
  fixture.pushed = [];
  fixture.filter = 'all';
  fixture.status = {};
  fixture.hosts = [
    { hostId: 'a', hostName: 'A', routes: ['https://a.test'], deviceId: 'qa', credential: 'first' },
    {
      hostId: 'b',
      hostName: 'B',
      routes: ['https://b.test'],
      deviceId: 'qa',
      credential: 'second',
    },
  ];
  node = document.createElement('div');
  document.body.append(node);
  root = createRoot(node);
  await act(async () => root.render(<Entry />));
});
afterEach(() => {
  act(() => root.unmount());
  node.remove();
});
const push = (name: string, params: object) =>
  navigation.dispatch({ type: 'PUSH', payload: { name, params } });

it('pressing a Computer in the Environment sheet closes it, resets scoped pages and keeps the existing tab root', async () => {
  push('dm/[slug]', { hostId: 'a', slug: 'ada' });
  const target = node.querySelector<HTMLButtonElement>('[data-testid="drawer-host-b"]');
  expect(target).not.toBeNull();
  await act(async () => target!.click());
  expect(fixture.backs).toBe(1);
  expect(fixture.selected).toBe('b');
  expect(fixture.filter).toBe(JSON.stringify(['computer', 'b']));
  expect(state.routes).toEqual([{ key: 'tabs', name: '(tabs)' }]);
  navigation.dispatch({ type: 'GO_BACK' });
  expect(state.routes).toHaveLength(1);
});

it('account logout removes stale Cloud pages from Back but leaves account management usable', async () => {
  push('cloud-channels', { instanceId: 'cloud', channelId: 'ch_a' });
  push('cloud-services', {});
  await act(async () => {
    fixture.rows = [{ ...row(), hasSession: false, sessionUserId: undefined }];
    for (const listener of fixture.cloudListeners) listener();
  });
  expect(state.routes.map((route) => route.name)).toEqual(['(tabs)', 'cloud-services']);
  navigation.dispatch({ type: 'GO_BACK' });
  expect(state.routes).toHaveLength(1);
  expect(fixture.invalidations).toBe(1);
});

it('same-instance account replacement cannot revive an old Channel', async () => {
  push('cloud-channels', { instanceId: 'cloud', channelId: 'ch_a' });
  await act(async () => {
    fixture.rows = [{ ...row(), sessionUserId: 'user_b' }];
    for (const listener of fixture.cloudListeners) listener();
  });
  expect(state.routes).toHaveLength(1);
  expect(state.routes[0]?.key).toBe('tabs');
});

it('ordinary source selection and Cloud organization refresh preserve valid history', async () => {
  push('dm/[slug]', { hostId: 'a', slug: 'ada' });
  const before = state;
  await act(async () => {
    fixture.selected = 'b';
    for (const listener of fixture.hostListeners) listener();
    fixture.rows = [
      {
        ...row(),
        organization: {
          organizationId: 'org_other',
          name: 'Other',
          description: '',
          role: 'member',
          version: 1,
        },
      },
    ];
    for (const listener of fixture.cloudListeners) listener();
  });
  expect(state).toBe(before);
  expect(fixture.invalidations).toBe(0);
});

it('unpairing removes only routes whose explicit Host source was removed', async () => {
  push('dm/[slug]', { hostId: 'b', slug: 'ada' });
  push('dm/[slug]', { hostId: 'a', slug: 'ada' });
  await act(async () => {
    fixture.hosts = fixture.hosts.filter((host) => host.hostId !== 'a');
    for (const listener of fixture.hostListeners) listener();
  });
  expect(state.routes).toHaveLength(2);
  expect(state.routes[1]?.params).toMatchObject({ hostId: 'b' });
});

it('the Environment sheet lists All and each Computer, with pairing behind the header +', async () => {
  expect(node.querySelector('[role="header"]')?.textContent).toBe(t.environmentSheet.title);
  const ids = [...node.querySelectorAll('[data-testid]')].map((item) =>
    item.getAttribute('data-testid'),
  );
  expect(ids.filter((id) => /^(environment-|drawer-host-)/.test(id ?? ''))).toEqual([
    'environment-add',
    'environment-sheet',
    'environment-all',
    'drawer-host-a',
    'drawer-host-b',
  ]);
  await act(async () =>
    node.querySelector<HTMLButtonElement>('[data-testid="environment-add"]')!.click(),
  );
  expect(fixture.backs).toBe(1);
  expect(fixture.pushed).toEqual(['/pair']);
  await act(async () => root.render(<Entry />));
  fixture.filter = JSON.stringify(['computer', 'b']);
  await act(async () =>
    node.querySelector<HTMLButtonElement>('[data-testid="environment-all"]')!.click(),
  );
  expect(fixture.filter).toBe('all');
  expect(fixture.selected).toBe('a');
});

const sheetOrder = () =>
  [...node.querySelectorAll('[role="header"], [data-testid^="drawer-host-"]')]
    .map((item) => item.getAttribute('data-testid') ?? item.textContent)
    .filter((item) => item !== 'drawer-host-badge' && item !== t.environmentSheet.title)
    .filter((item) => item !== t.environmentSheet.cloud);
const reopen = async (status: Record<string, string>, names = ['a', 'b', 'c']) => {
  act(() => root.unmount());
  root = createRoot(node);
  fixture.hosts = names.map((id) => ({
    hostId: id,
    hostName: id.toUpperCase(),
    routes: [`https://${id}.test`],
    deviceId: 'qa',
    credential: id,
  }));
  fixture.status = status;
  await act(async () => root.render(<Entry />));
};
const change = async (status: Record<string, string>) => {
  fixture.status = status;
  await act(async () => root.render(<Entry />));
};

it('lists online and connecting Computers above offline ones and keeps the saved order in each', async () => {
  await reopen({ a: 'unreachable', b: 'connected', c: 'connecting' });
  expect(sheetOrder()).toEqual([
    t.environmentSheet.computers,
    t.hostOnline,
    'drawer-host-b',
    'drawer-host-c',
    t.hostOffline,
    'drawer-host-a',
  ]);
  await reopen({ a: 'unreachable', b: 'refused', c: 'stopped' });
  expect(sheetOrder()).toEqual([
    t.environmentSheet.computers,
    t.hostOffline,
    'drawer-host-a',
    'drawer-host-b',
    'drawer-host-c',
  ]);
});

it('places a connecting Computer once its state is known and then keeps rows still', async () => {
  await reopen({ c: 'connecting' });
  expect(sheetOrder()).toEqual([
    t.environmentSheet.computers,
    'drawer-host-a',
    'drawer-host-b',
    'drawer-host-c',
  ]);
  const settled = [
    t.environmentSheet.computers,
    t.hostOnline,
    'drawer-host-a',
    'drawer-host-b',
    t.hostOffline,
    'drawer-host-c',
  ];
  await change({ c: 'unreachable' });
  expect(sheetOrder()).toEqual(settled);
  await change({ a: 'unreachable', c: 'connected' });
  expect(sheetOrder()).toEqual(settled);
  expect(node.querySelector('[data-testid="drawer-host-a"]')?.textContent).toContain(t.hostOffline);
  await reopen({ a: 'unreachable', c: 'connected' });
  expect(sheetOrder()).toEqual([
    t.environmentSheet.computers,
    t.hostOnline,
    'drawer-host-b',
    'drawer-host-c',
    t.hostOffline,
    'drawer-host-a',
  ]);
});

it('environment rows show only the name and status; addresses stay on the connection page', async () => {
  const row = node.querySelector('[data-testid="drawer-host-b"]');
  expect(row?.textContent).toContain('B');
  expect(row?.textContent).toMatch(
    new RegExp([t.hostOnline, t.hostOffline, t.hostChecking].join('|')),
  );
  expect(node.textContent).not.toContain('a.test');
  expect(node.textContent).not.toContain('b.test');
});
