// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, expect, it, vi } from 'vitest';
import type { HostSnapshot } from '@botharness/host-client/client';
import type { SavedHost } from '@botharness/host-client/hosts';

const clipboard = vi.hoisted(() => ({ setStringAsync: vi.fn(async () => true) }));
const testRoute = vi.hoisted(() => vi.fn(async () => true));
const setRouteOrder = vi.hoisted(() => vi.fn(async () => {}));
const navigation = vi.hoisted(() => ({ back: vi.fn(), push: vi.fn() }));
const customLook = vi.hoisted<{ name: string | undefined }>(() => ({ name: undefined }));
const connection = vi.hoisted(() => {
  const host: SavedHost = {
    hostId: 'mac',
    hostName: 'Studio Mac',
    routes: [],
    deviceId: 'phone',
    credential: 'test-credential',
  };
  const snapshot: HostSnapshot = { connection: { status: 'stopped', route: '' } };
  return { host, snapshot };
});
vi.mock('expo-router', () => ({
  useFocusEffect: () => {},
  useLocalSearchParams: () => ({ hostId: 'mac' }),
  useRouter: () => navigation,
}));
vi.mock('expo-clipboard', () => clipboard);
vi.mock('../src/ui/chat/sheet', () => ({ SHEET_GROUP: 'raised' }));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock('react-native', () => import('./react-native-shim'));
vi.mock('react-native-svg', () => ({ default: () => null, Path: () => null }));
vi.mock('expo-symbols', () => ({ SymbolView: () => <i data-rn-symbol /> }));
vi.mock('../src/host/native-carrier', () => ({ nativeCarrier: () => ({}) }));
vi.mock('../src/host/native-host-look', () => ({
  useHostLook: () => ({ name: customLook.name, icon: { kind: 'symbol', id: 'desktop' } }),
}));
vi.mock('@botharness/host-client/client', () => ({ createHostClient: () => undefined }));
vi.mock('../src/host/host-session', () => {
  const client = { testRoute, setRouteOrder };
  return {
    useHostSession: () => ({
      saved: connection.host,
      client,
      hosts: [connection.host],
    }),
    useHostSnapshot: () => connection.snapshot,
  };
});
import HostConnectionScreen from '../app/host-connection';
import { interfacePreferences } from '../src/ui/interface-preferences';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

beforeEach(() => {
  interfacePreferences.setLanguage('en');
  customLook.name = undefined;
  connection.host.routes = [];
  delete connection.host.encryption;
  connection.snapshot = {
    connection: { status: 'connected', route: 'http://192.168.1.4:50490' },
    routes: [
      { url: 'http://192.168.1.4:50490', status: 'verified' },
      { url: 'https://mac.tail.ts.net', status: 'unreachable' },
      { url: 'http://localhost:50490', status: 'unchecked' },
    ],
  };
  vi.clearAllMocks();
});

it('does not offer the Host loopback address as a route to the paired computer', async () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    await act(async () => root.render(<HostConnectionScreen />));
    expect(host.textContent).toContain('http://192.168.1.4:50490');
    expect(host.textContent).not.toContain('http://localhost:50490');
  } finally {
    await act(async () => root.unmount());
  }
});

it('shows the custom computer name and distinguishes timed-out and untested routes', async () => {
  customLook.name = 'Studio';
  connection.snapshot = {
    ...connection.snapshot,
    routes: [
      { url: 'https://studio.tail.ts.net', status: 'unreachable', reason: 'timeout' },
      { url: 'https://connect.example.test', status: 'unchecked' },
    ],
  };
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    await act(async () => root.render(<HostConnectionScreen />));
    expect(host.textContent).toContain('ConnectionsStudio');
    expect(host.textContent).toContain('Unreachable: timed out');
    expect(host.textContent).toContain('Not tested');
  } finally {
    await act(async () => root.unmount());
  }
});

it('moves a saved route in the fallback order and can restore the default', async () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  const lan = 'http://192.168.1.4:50490';
  const tailnet = 'https://mac.tail.ts.net';
  try {
    await act(async () => root.render(<HostConnectionScreen />));
    await act(async () =>
      host.querySelector<HTMLElement>('[data-testid="connection-move-route-up-1"]')?.click(),
    );
    expect(setRouteOrder).toHaveBeenCalledWith([tailnet, lan]);

    connection.snapshot = {
      ...connection.snapshot,
      routeOrder: [tailnet, lan],
      routes: [
        { url: tailnet, status: 'unchecked' },
        { url: lan, status: 'verified' },
      ],
    };
    await act(async () => root.render(<HostConnectionScreen />));
    expect(host.textContent?.indexOf(tailnet)).toBeLessThan(host.textContent?.indexOf(lan) ?? -1);
    await act(async () =>
      host.querySelector<HTMLElement>('[data-testid="connection-reset-route-order"]')?.click(),
    );
    expect(setRouteOrder).toHaveBeenLastCalledWith([]);
  } finally {
    await act(async () => root.unmount());
  }
});

it.each([
  'http://localhost:50490',
  'http://127.0.0.1:50490',
  'http://127.2.3.4:50490',
  'http://[::1]:50490',
])('hides cached remote-Host loopback %s without replacing its saved pairing', async (loopback) => {
  const routes = ['https://studio.deepseekbot.dev', loopback];
  connection.host.routes = routes;
  connection.snapshot = { connection: { status: 'stopped', route: '' } };
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    await act(async () => root.render(<HostConnectionScreen />));
    expect(host.textContent).toContain('https://studio.deepseekbot.dev');
    expect(host.textContent).not.toContain(loopback);
    expect(connection.host.routes).toBe(routes);
    expect(connection.host).toMatchObject({
      hostId: 'mac',
      deviceId: 'phone',
      credential: 'test-credential',
    });
  } finally {
    await act(async () => root.unmount());
  }
});

it('keeps newly learned routes and actual active status instead of choosing the first cached address', async () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    await act(async () => root.render(<HostConnectionScreen />));
    connection.snapshot = {
      connection: { status: 'connected', route: 'https://studio.deepseekbot.dev' },
      routes: [
        { url: 'http://127.0.0.1:50490', status: 'verified' },
        { url: 'http://192.168.1.4:50490', status: 'unreachable' },
        { url: 'https://mac.tail.ts.net', status: 'unchecked' },
        { url: 'https://studio.deepseekbot.dev', status: 'verified' },
      ],
    };
    await act(async () => root.render(<HostConnectionScreen />));
    expect(host.textContent).not.toContain('127.0.0.1');
    expect(host.textContent).toContain('Local networkUnreachablehttp://192.168.1.4:50490');
    expect(host.textContent).toContain('ConnectIn usehttps://studio.deepseekbot.dev');
    const test = host.querySelector<HTMLElement>('[data-testid="connection-test-1"]');
    if (!test) throw new Error('missing Tailscale test action');
    await act(async () => test.click());
    expect(testRoute).toHaveBeenCalledWith('https://mac.tail.ts.net');
  } finally {
    await act(async () => root.unmount());
  }
});

it('keeps the explicitly pinned encrypted SSH loopback route visible and testable', async () => {
  connection.host.encryption = {
    protocol: 'connect-noise-xk-v1',
    loopback: 'encrypted',
    hostKey: 'ab'.repeat(32),
    deviceKey: 'cd'.repeat(32),
  };
  connection.snapshot = {
    connection: { status: 'connected', route: 'http://127.0.0.1:32451' },
    routes: [{ url: 'http://127.0.0.1:32451', status: 'verified' }],
  };
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    await act(async () => root.render(<HostConnectionScreen />));
    expect(host.textContent).toContain('http://127.0.0.1:32451');
    expect(host.textContent).toContain('SSH tunnel');
    const test = host.querySelector<HTMLElement>('[data-testid="connection-test-0"]');
    if (!test) throw new Error('missing SSH test action');
    await act(async () => test.click());
    expect(testRoute).toHaveBeenCalledWith('http://127.0.0.1:32451');
  } finally {
    await act(async () => root.unmount());
  }
});

it('identifies an active Tailscale IP as a remote address instead of this device', async () => {
  connection.snapshot = {
    connection: { status: 'connected', route: 'https://100.64.0.2' },
    routes: [{ url: 'https://100.64.0.2', status: 'verified' }],
  };
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    await act(async () => root.render(<HostConnectionScreen />));
    expect(host.textContent).toContain('TailscaleIn usehttps://100.64.0.2');
    expect(host.textContent).not.toContain('This device');
  } finally {
    await act(async () => root.unmount());
  }
});

it.each([
  { routes: [] },
  { routes: [{ url: 'https://studio.deepseekbot.dev', status: 'unchecked' as const }] },
])(
  'explains an active cached loopback and keeps address recovery available with other routes %j',
  async ({ routes }) => {
    connection.snapshot = {
      connection: { status: 'connected', route: 'http://127.0.0.1:50490' },
      routes: [{ url: 'http://127.0.0.1:50490', status: 'verified' }, ...routes],
    };
    const host = document.createElement('div');
    const root = createRoot(host);
    try {
      await act(async () => root.render(<HostConnectionScreen />));
      expect(host.textContent).not.toContain('127.0.0.1');
      expect(host.textContent).not.toContain('This device');
      expect(host.textContent).toContain('Connected through a local-only address');
      expect(host.textContent).not.toContain('In use');
      const scan = host.querySelector<HTMLElement>('[data-testid="connection-scan-update"]');
      if (!scan) throw new Error('missing address recovery action');
      await act(async () => scan.click());
      expect(navigation.push).toHaveBeenCalledWith('/pair/tailscale');
    } finally {
      await act(async () => root.unmount());
    }
  },
);

it('groups each route as a settings section with native copy and test rows', async () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    await act(async () => root.render(<HostConnectionScreen />));
    const text = host.textContent ?? '';
    expect(text).toContain('Studio Mac');
    expect(text).toContain('Tailscale');
    expect(host.querySelector('[data-testid="host-connection"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="connection-scan-update"]')).toBeNull();
    expect(host.querySelectorAll('[data-rn-symbol]').length).toBeGreaterThanOrEqual(5);

    vi.useFakeTimers();
    const copy = host.querySelector<HTMLElement>('[data-testid="connection-copy-1"]')!;
    await act(async () => copy.click());
    expect(clipboard.setStringAsync).toHaveBeenCalledWith('https://mac.tail.ts.net');
    expect(copy.textContent).toContain('Address copied');
    await act(async () => vi.advanceTimersByTime(1000));
    await act(async () => copy.click());
    await act(async () => vi.advanceTimersByTime(1000));
    expect(copy.textContent).toContain('Address copied');
    await act(async () => vi.advanceTimersByTime(600));
    expect(copy.textContent).not.toContain('Address copied');
    vi.useRealTimers();

    const probe = host.querySelector<HTMLElement>('[data-testid="connection-test-0"]')!;
    await act(async () => probe.click());
    expect(testRoute).toHaveBeenCalledWith('http://192.168.1.4:50490');
  } finally {
    await act(async () => root.unmount());
  }
});

it('explains private-only recovery without promising learned or official fallback addresses', async () => {
  connection.host.encryption = {
    protocol: 'connect-noise-xk-v1',
    hostKey: 'aa'.repeat(32),
    deviceKey: 'bb'.repeat(32),
    privateRelay: {
      origin: 'https://private.example.com',
      additionalOrigins: ['https://second.example.com'],
      token: 'cc'.repeat(32),
    },
  };
  connection.snapshot = {
    connection: { status: 'connected', route: 'https://private.example.com' },
    routes: [
      { url: 'https://private.example.com', status: 'verified' },
      { url: 'https://second.example.com', status: 'unchecked' },
    ],
  };
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    await act(async () => root.render(<HostConnectionScreen />));
    expect(host.textContent).toContain('Uses only the private addresses you paired.');
    expect(host.textContent).toContain('Scan a fresh code when an address changes.');
    expect(host.textContent).not.toContain('Uses LAN first');
    expect(host.textContent).not.toContain('Addresses update from your paired computer.');
  } finally {
    await act(async () => root.unmount());
  }
});

it.each([
  ['en', 'timeout', 'Unreachable: timed out'],
  ['en', 'refused', 'Unreachable: connection refused'],
  ['zh', 'timeout', '无法连接：连接超时'],
  ['zh', 'host-not-found', '无法连接：找不到此地址'],
] as const)('says why an unreachable route failed in %s (%s)', async (language, reason, title) => {
  interfacePreferences.setLanguage(language);
  connection.snapshot = {
    connection: { status: 'connected', route: 'https://mac.tail.ts.net' },
    routes: [
      { url: 'http://192.168.1.4:50490', status: 'unreachable', reason },
      { url: 'https://mac.tail.ts.net', status: 'verified' },
    ],
  };
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    await act(async () => root.render(<HostConnectionScreen />));
    expect(host.textContent).toContain(`${title}http://192.168.1.4:50490`);
  } finally {
    await act(async () => root.unmount());
  }
});

it('leaves the testing state once the route test settles', async () => {
  let settle: (value: boolean) => void = () => undefined;
  testRoute.mockImplementationOnce(() => new Promise<boolean>((done) => (settle = done)));
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    await act(async () => root.render(<HostConnectionScreen />));
    const probe = host.querySelector<HTMLElement>('[data-testid="connection-test-1"]')!;
    await act(async () => probe.click());
    expect(probe.textContent).toContain('Testing…');
    await act(async () => settle(false));
    expect(probe.textContent).toContain('Test connection');
    expect(probe.textContent).not.toContain('Testing…');
  } finally {
    await act(async () => root.unmount());
  }
});
