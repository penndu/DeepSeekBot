// @vitest-environment jsdom
import { type ReactNode } from 'react';
import { type HostStorage } from '../src/client/remote-hosts.js';
import { type RemoteHosts } from '../src/client/remote-hosts.js';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { HostClient } from '@botharness/host-client/client';
import { FakeHost } from '../../host-client/test/fake-host.js';
import { ConnectionHosts, HostDetails } from '../src/client/connection-hosts.js';
import {
  mountHostSettingsOpener,
  openConnectionHost,
} from '../src/client/environment-settings-source.js';
import { createRemoteHosts, REMOTE_HOSTS_STORAGE_KEY } from '../src/client/remote-hosts.js';
import { zhTranslate as t } from '../src/client/locale.js';
import { DEFAULT_HOST_LOOK, type HostLook } from '@botharness/host-client/ui/design/host-look';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => ({
  ...(await import('./primitive-mocks.js')).shellPrimitives(),

  relativeTime: () => ({ unit: 'minute', n: 1 }),
}));
const looks = new Map<string, HostLook>();
vi.mock('../src/client/host-looks.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/client/host-looks.js')>()),
  useHostLook: (hostId: string | undefined) =>
    (hostId === undefined ? undefined : looks.get(hostId)) ?? DEFAULT_HOST_LOOK,
}));
vi.mock('../src/client/remote-hosts.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/client/remote-hosts.js')>()),
  remoteHosts: () => sources,
}));
vi.mock('../src/client/ds/panel-dialog.js', () => ({
  PanelDialog: ({ title, children }: { title: string; children: ReactNode }) => (
    <div role="dialog" aria-label={title}>
      {children}
    </div>
  ),
}));
let sources: RemoteHosts;
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let api: ReturnType<typeof vi.fn<HostClient['api']>>;
let values: Map<string, string>;
let storage: HostStorage;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const fake = new FakeHost();
  const stored = JSON.stringify([
    {
      hostId: 'target',
      hostName: 'Studio',
      routes: ['http://127.0.0.1:47001'],
      deviceId: 'browser',
      credential: fake.credential,
      encryption: {
        protocol: 'connect-noise-xk-v1',
        hostKey: '11'.repeat(32),
        deviceKey: '22'.repeat(32),
      },
    },
  ]);
  values = new Map([[REMOTE_HOSTS_STORAGE_KEY, stored]]);
  storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
    removeItem: (key) => {
      values.delete(key);
    },
  };
  sources = createRemoteHosts({
    connectionOperationLock: async (_name, run) => run(),
    carrier: fake.carrier,
    storage,
  });
  api = vi.fn<HostClient['api']>(async () => ({
    status: 200,
    body: {
      host: { id: 'target', name: 'Studio' },
      devices: [{ id: 'phone', name: 'Test phone' }],
      lan: { state: 'listening' },
      privateTunnel: { state: 'connected' },
    },
  }));
  vi.spyOn(sources.client('target')!, 'api').mockImplementation(api);
  const client = sources.client('target')!;
  const snapshot = client.getSnapshot();
  vi.spyOn(client, 'getSnapshot').mockImplementation(() => ({
    ...snapshot,
    connection: { status: 'connected', route: 'http://127.0.0.1:47001' },
  }));
  sources.setPendingConnection('target', client, undefined);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  looks.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const click = async (label: string) =>
  act(async () => {
    const nodes = [...document.body.querySelectorAll('button')].filter(
      (node) => node.textContent === label,
    );
    expect(nodes.length).toBeGreaterThan(0);
    nodes.at(-1)!.click();
  });
const open = async () => {
  await act(async () => root.render(<ConnectionHosts t={t} />));
  await act(async () =>
    document.body.querySelector<HTMLButtonElement>('[data-connection-host="target"]')!.click(),
  );
};
const notifyStoredHosts = () => {
  const event = new Event('storage');
  Object.defineProperties(event, {
    storageArea: { value: storage },
    key: { value: REMOTE_HOSTS_STORAGE_KEY },
  });
  globalThis.dispatchEvent(event);
};

it('shows the timeout for a silent route and keeps saved-only routes unchecked', async () => {
  const client = sources.client('target')!;
  const snapshot = client.getSnapshot();
  vi.mocked(client.getSnapshot).mockReturnValue({
    ...snapshot,
    routes: [
      { url: 'http://192.168.1.8:48000', status: 'unreachable', reason: 'timeout' },
      { url: 'https://studio.tail.ts.net', status: 'unchecked' },
    ],
  });
  await open();
  expect(host.textContent).toContain('无法连接：连接超时');
  expect(host.textContent).toContain(t('connections.hosts.unchecked'));
});

it('moves a Web route and persists the order in the selected Host record', async () => {
  const backup = 'http://127.0.0.1:47002';
  const selected = sources.getSnapshot().hosts[0]!.host;
  values.set(
    REMOTE_HOSTS_STORAGE_KEY,
    JSON.stringify([{ ...selected, routes: [...selected.routes, backup] }]),
  );
  const fake = new FakeHost('target');
  const restored = createRemoteHosts({ carrier: fake.carrier, storage });
  sources = restored;
  vi.spyOn(restored.client('target')!, 'api').mockImplementation(api);
  await open();
  const move = document.body.querySelector<HTMLButtonElement>(`[aria-label="上移, ${backup}"]`);
  expect(move).not.toBeNull();
  await act(async () => move?.click());
  expect(JSON.parse(values.get(REMOTE_HOSTS_STORAGE_KEY) ?? '[]')).toMatchObject([
    { hostId: 'target', routeOrder: [backup, ...selected.routes] },
  ]);
  await click('重置连接顺序');
  expect(
    restored
      .client('target')
      ?.getSnapshot()
      .routes?.map(({ url }) => url),
  ).toEqual([...selected.routes, backup]);
});

it.each([false, true])(
  'keeps the user-confirmed private revision when replacement before confirmation is %s',
  async (replaced) => {
    let revision = 'configuration-a';
    api.mockImplementation(async (path, input) =>
      path === '/api/botharness/devices'
        ? {
            status: 200,
            body: {
              host: { id: 'target', name: 'Studio' },
              devices: [],
              privateRoutes: [
                {
                  id: 'custom',
                  origin: 'https://private.example.com',
                  state: 'connected',
                  revision,
                },
              ],
            },
          }
        : {
            status: 200,
            body: {
              ok: true,
              routeId: 'custom',
              status: { state: 'off' },
              expectedRevision:
                input?.body && 'expectedRevision' in input.body
                  ? input.body.expectedRevision
                  : undefined,
            },
          },
    );
    await open();
    await click(t('connections.hosts.stop'));
    expect(document.body.querySelector('[role="dialog"]')).not.toBeNull();
    if (replaced) revision = 'configuration-b';
    await click(t('connections.hosts.stop'));
    const writes = api.mock.calls.filter(([, input]) => input?.body);
    expect(writes).toHaveLength(replaced ? 0 : 1);
    if (!replaced)
      expect(writes[0]?.[1]?.body).toMatchObject({ expectedRevision: 'configuration-a' });
  },
);

it('refuses a stale private row before planning instead of replacing its displayed identity', async () => {
  let revision = 'configuration-a';
  api.mockImplementation(async () => ({
    status: 200,
    body: {
      host: { id: 'target', name: 'Studio' },
      devices: [],
      privateRoutes: [
        {
          id: 'custom',
          origin:
            revision === 'configuration-a'
              ? 'https://before.example.com'
              : 'https://after.example.com',
          state: 'connected',
          revision,
        },
      ],
    },
  }));
  await open();
  expect(document.body.textContent).toContain('https://before.example.com');
  revision = 'configuration-b';
  await click(t('connections.hosts.stop'));
  expect(document.body.querySelector('[role="dialog"]')).toBeNull();
  expect(api.mock.calls.filter(([, input]) => input?.body)).toEqual([]);
  expect(sources.getSnapshot().hosts[0]?.host.pendingConnection).toBeUndefined();
});

it('updates the remote paired devices list from the Host devices event without a manual refresh', async () => {
  const client = sources.client('target')!;
  let notify: ((resource: string | undefined, change?: unknown) => void) | undefined;
  vi.spyOn(client, 'onResource').mockImplementation((listener) => {
    notify = listener as typeof notify;
    return () => {
      notify = undefined;
    };
  });
  await open();
  const devicesList = () =>
    [...document.querySelectorAll('ul')].find(
      (list) => list.getAttribute('aria-label') === t('devices.list.title'),
    );
  expect(devicesList()?.textContent).toContain('Test phone');
  expect(host.textContent).not.toContain(t('devices.connection.retry'));
  api.mockImplementation(async () => ({
    status: 200,
    body: {
      host: { id: 'target', name: 'Studio' },
      devices: [
        { id: 'phone', name: 'Test phone' },
        { id: 'tablet', name: 'New tablet' },
      ],
    },
  }));
  expect(notify).toBeDefined();
  await act(async () => {
    notify!('devices', { resource: 'devices', revision: 2 });
    await new Promise((resolve) => setTimeout(resolve, 80));
  });
  expect(devicesList()?.textContent).toContain('New tablet');
  api.mockImplementation(async () => ({ status: 503, body: { code: 'unavailable' } }));
  await act(async () => {
    notify!('devices', { resource: 'devices', revision: 3 });
    await new Promise((resolve) => setTimeout(resolve, 80));
  });
  expect(host.textContent).toContain(t('devices.connection.retry'));
});

it('removes the Host through the shared removal and keeps it apart from target device revocation', async () => {
  const remove = vi.spyOn(sources, 'remove');
  await open();
  const lists = [...document.querySelectorAll('ul')];
  const routes = lists.find(
    (list) => list.getAttribute('aria-label') === t('connections.hosts.routes'),
  );
  const devices = lists.find((list) => list.getAttribute('aria-label') === t('devices.list.title'));
  expect(routes?.textContent).toContain(t('connections.hosts.testRoute'));
  expect(devices?.textContent).toContain('Test phone');
  expect(devices?.textContent).toContain(t('connections.hosts.revoke'));
  expect(devices?.textContent).not.toContain(t('connections.hosts.remove'));
  await click(t('connections.hosts.remove'));
  expect(document.body.querySelector('[role="dialog"]')?.textContent).toContain(
    t('connections.hosts.removeHint', { name: 'Studio' }),
  );
  await click(t('common.cancel'));
  expect(sources.getSnapshot().hosts).toHaveLength(1);
  await click(t('connections.hosts.remove'));
  await click(t('connections.hosts.remove'));
  expect(remove).toHaveBeenCalledExactlyOnceWith('target');
  expect(sources.getSnapshot().hosts).toHaveLength(0);
  expect(api.mock.calls.every(([path]) => path === '/api/botharness/devices')).toBe(true);
});

it('allows confirmed local removal while retaining an uncertain Host operation for later readback', async () => {
  const client = sources.client('target')!;
  sources.setPendingConnection('target', client, {
    generation: crypto.randomUUID(),
    hostKey: '11'.repeat(32),
    deviceId: 'browser',
    operation: { action: 'revoke-device', deviceId: 'browser' },
  });
  const journal = [...values].filter(([key]) => key.startsWith('botharness.remoteHosts.operation'));
  await open();
  await click(t('connections.hosts.remove'));
  expect(document.body.textContent).toContain(
    t('connections.hosts.removeHint', { name: 'Studio' }),
  );
  await click(t('common.cancel'));
  expect(sources.getSnapshot().hosts).toHaveLength(1);
  await click(t('connections.hosts.remove'));
  await click(t('connections.hosts.remove'));
  expect(sources.getSnapshot().hosts).toHaveLength(0);
  expect([...values].filter(([key]) => key.startsWith('botharness.remoteHosts.operation'))).toEqual(
    journal,
  );
  expect(api.mock.calls.every(([path]) => path === '/api/botharness/devices')).toBe(true);
});

it('explains that revoking this browser requires new authorization instead of another route', async () => {
  api.mockResolvedValue({
    status: 200,
    body: {
      host: { id: 'target', name: 'Studio' },
      devices: [{ id: 'browser', name: 'This browser' }],
      lan: { state: 'listening' },
    },
  });
  await open();
  await click(t('connections.hosts.revoke'));
  expect(document.body.textContent).toContain('重新添加 Studio 并为此浏览器授权');
  expect(document.body.textContent).not.toContain(
    t('connections.remote.disconnectHint', { name: 'Studio' }),
  );
  expect(api.mock.calls.every(([path]) => path === '/api/botharness/devices')).toBe(true);
});

it('warns about the selected Host and connection loss before stopping only its selected route', async () => {
  await open();
  const row = [...document.body.querySelectorAll('button')].find(
    (button) => button.textContent === t('connections.hosts.stop'),
  )!;
  await act(async () => row.click());
  expect(document.body.querySelector('[role="dialog"]')?.textContent).toContain(
    t('connections.hosts.targetHint', { name: 'Studio' }),
  );
  expect(api.mock.calls).toHaveLength(2);
  await click(t('connections.hosts.stop'));
  expect(api).toHaveBeenCalledWith(
    '/api/botharness/devices/lan',
    expect.objectContaining({ body: { action: 'disable', confirm: true } }),
  );
  expect(sources.getSnapshot().hosts).toHaveLength(1);
});

it('gives an actionable secure-page or owning-CLI path when safe cross-tab execution is unavailable', async () => {
  await open();
  vi.spyOn(sources, 'withConnectionOperation').mockRejectedValue(
    Error('connection-operation-lock-unavailable'),
  );
  const stop = [...document.body.querySelectorAll('button')].find(
    (button) => button.textContent === t('connections.hosts.stop'),
  )!;
  await act(async () => stop.click());
  await click(t('connections.hosts.stop'));
  expect(document.body.textContent).toContain(t('connections.remote.lockUnavailable'));
  expect(api.mock.calls.every(([path]) => path === '/api/botharness/devices')).toBe(true);
});

it('keeps new-grant management disabled until the previous result is checked', async () => {
  const remote = sources.getSnapshot().hosts[0]!;
  await act(async () =>
    root.render(
      <HostDetails
        remote={{ ...remote, host: { ...remote.host, connectionOwnerChanged: true } }}
        t={t}
      />,
    ),
  );
  const stop = [...document.body.querySelectorAll('button')].find(
    (button) => button.textContent === t('connections.hosts.stop'),
  )!;
  const revoke = [...document.body.querySelectorAll('button')].find(
    (button) => button.textContent === t('connections.hosts.revoke'),
  )!;
  const readback = [...document.body.querySelectorAll('button')].find(
    (button) => button.textContent === t('connections.remote.readPrevious'),
  )!;
  expect(stop.disabled).toBe(true);
  expect(revoke.disabled).toBe(true);
  expect(readback.disabled).toBe(false);
});

it.each(['prepared', 'preparing'])(
  'discards a %s confirmation when the same pinned Host receives a new Client grant',
  async (phase) => {
    await open();
    let finishPlan: (() => void) | undefined;
    if (phase === 'preparing') {
      const pending = new Promise<void>((resolve) => {
        finishPlan = resolve;
      });
      api.mockImplementationOnce(async () => {
        await pending;
        return {
          status: 200,
          body: {
            host: { id: 'target', name: 'Studio' },
            devices: [],
            lan: { state: 'listening' },
          },
        };
      });
    }
    await click(t('connections.hosts.stop'));
    if (phase === 'prepared') expect(document.body.querySelector('[role="dialog"]')).not.toBeNull();
    const previousApi = api;
    const previousSources = sources;
    const previousClient = sources.client('target');
    if (phase === 'prepared') {
      await act(async () => notifyStoredHosts());
      expect(sources.client('target')).toBe(previousClient);
      expect(document.body.querySelector('[role="dialog"]')).not.toBeNull();
    }
    const previousHost = sources.getSnapshot().hosts[0]!.host;
    const fake = new FakeHost();
    values.set(
      REMOTE_HOSTS_STORAGE_KEY,
      JSON.stringify([{ ...previousHost, deviceId: 'new-browser', credential: fake.credential }]),
    );
    const replacementApi = vi.fn<HostClient['api']>(async () => ({
      status: 200,
      body: {
        host: { id: 'target', name: 'Studio' },
        devices: [{ id: 'phone', name: 'Test phone' }],
        lan: { state: 'listening' },
      },
    }));
    await act(async () => {
      notifyStoredHosts();
      const client = sources.client('target')!;
      expect(sources).toBe(previousSources);
      expect(client).not.toBe(previousClient);
      const snapshot = client.getSnapshot();
      vi.spyOn(client, 'api').mockImplementation(replacementApi);
      vi.spyOn(client, 'getSnapshot').mockImplementation(() => ({
        ...snapshot,
        connection: { status: 'connected', route: 'http://127.0.0.1:47001' },
      }));
      sources.setPendingConnection('target', client, undefined);
    });
    await act(async () => finishPlan?.());
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    expect(previousApi.mock.calls.every(([path]) => path === '/api/botharness/devices')).toBe(true);
    expect(replacementApi.mock.calls.every(([path]) => path === '/api/botharness/devices')).toBe(
      true,
    );
    await click(t('connections.hosts.stop'));
    await click(t('connections.hosts.stop'));
    expect(replacementApi).toHaveBeenCalledWith(
      '/api/botharness/devices/lan',
      expect.objectContaining({ body: { action: 'disable', confirm: true } }),
    );
    expect(previousApi.mock.calls.every(([path]) => path === '/api/botharness/devices')).toBe(true);
  },
);

it('opens, expands and focuses the requested row and moves focus on after removal', async () => {
  const opened: string[] = [];
  const release = mountHostSettingsOpener({
    openHost: () => {},
    open: (section) => opened.push(section),
  });
  const frame = () =>
    act(async () => new Promise<void>((done) => requestAnimationFrame(() => done())));
  expect(openConnectionHost('target')).toBe(true);
  expect(opened).toEqual(['devices']);
  await act(async () => root.render(<ConnectionHosts t={t} />));
  await frame();
  const row = document.querySelector<HTMLButtonElement>('[data-connection-host="target"]')!;
  expect(row.getAttribute('aria-expanded')).toBe('true');
  expect(document.activeElement).toBe(row);
  await act(async () => row.click());
  expect(row.getAttribute('aria-expanded')).toBe('false');
  await act(async () => {
    openConnectionHost('target');
  });
  expect(row.getAttribute('aria-expanded')).toBe('true');
  await click(t('connections.hosts.remove'));
  await click(t('connections.hosts.remove'));
  expect(sources.getSnapshot().hosts).toHaveLength(0);
  await frame();
  expect(document.activeElement).toBe(document.querySelector('[data-connection-hosts]'));
  release();
  expect(openConnectionHost('target')).toBe(false);
});

it('keeps the Host when the unsaved-draft prompt is cancelled', async () => {
  vi.spyOn(sources, 'remove').mockResolvedValue();
  await open();
  await click(t('connections.hosts.remove'));
  await click(t('connections.hosts.remove'));
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  expect(sources.getSnapshot().hosts).toHaveLength(1);
  expect(document.body.textContent).not.toContain(t('connections.hosts.failed'));
});

it('offers a Team member sign-out without reading the Host device list', async () => {
  const remote = sources.getSnapshot().hosts[0]!;
  const remove = vi.spyOn(sources, 'remove').mockResolvedValue();
  await act(async () =>
    root.render(
      <HostDetails
        remote={{
          ...remote,
          host: {
            ...remote.host,
            member: {
              humanId: 'm',
              username: 'sam',
              displayName: 'Sam',
              fingerprint: '',
              mustChangePassword: false,
            },
          },
        }}
        t={t}
      />,
    ),
  );
  expect(api).not.toHaveBeenCalled();
  expect(document.body.textContent).not.toContain(t('devices.list.title'));
  await click(t('environment.signOut'));
  expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
    t('environment.signOut.description'),
  );
  await click(t('environment.signOut'));
  expect(remove).toHaveBeenCalledExactlyOnceWith('target');
});

it.each(['unreachable', 'unconfirmed'] as const)(
  'says the grant was not confirmed revoked when removal is %s',
  async (outcome) => {
    const client = sources.client('target')!;
    const snapshot = client.getSnapshot();
    vi.mocked(client.getSnapshot).mockReturnValue({
      ...snapshot,
      connection: {
        status: 'unreachable',
        route: 'http://127.0.0.1:47001',
        attempt: 1,
        reason: 'timeout',
      },
    });
    await act(async () => sources.setPendingConnection('target', client, undefined));
    await open();
    await click(t('connections.hosts.remove'));
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
      t('connections.hosts.removeOfflineHint', { name: 'Studio' }),
    );
    const remove = sources.remove.bind(sources);
    vi.spyOn(sources, 'remove').mockImplementation(async (hostId) => {
      await remove(hostId);
      return outcome;
    });
    await click(t('connections.hosts.remove'));
    expect(sources.getSnapshot().hosts).toHaveLength(0);
    await vi.waitFor(() =>
      expect(document.querySelector('[role="status"]')?.textContent).toContain(
        t('connections.hosts.removeUnconfirmed', { name: 'Studio' }),
      ),
    );
  },
);

it.each([
  [false, '当前浏览器', '从此浏览器移除'],
  [true, '此应用', '从此应用移除'],
])(
  'names its own grant for the client shell (installed Desktop app: %s)',
  async (desktop, own, remove) => {
    if (desktop) vi.stubGlobal('dshDesktop', { protocolVersion: 1 });
    api.mockImplementation(async () => ({
      status: 200,
      body: {
        host: { id: 'target', name: 'Studio' },
        devices: [
          { id: 'browser', name: 'Own grant' },
          { id: 'phone', name: 'Test phone' },
        ],
      },
    }));
    await open();
    const devices = [...document.querySelectorAll('ul')].find(
      (list) => list.getAttribute('aria-label') === t('devices.list.title'),
    );
    expect(devices?.textContent).toContain('Own grant');
    expect(devices?.textContent).toContain(own);
    expect(devices?.textContent?.includes('浏览器')).toBe(!desktop);
    expect(
      [...document.body.querySelectorAll('button')].map((button) => button.textContent),
    ).toContain(remove);
    await click(remove);
    const dialog = document.body.querySelector('[role="dialog"]')?.textContent ?? '';
    expect(dialog.includes('浏览器')).toBe(!desktop);
    await click(t('common.cancel'));
  },
);

it('shows the Host look chosen for a paired computer on its grouped row', async () => {
  looks.set('target', { icon: { kind: 'emoji', emoji: '🧪' } });
  await act(async () => root.render(<ConnectionHosts t={t} />));
  const row = document.body.querySelector('[data-connection-host="target"]');
  expect(row?.textContent).toContain('🧪');
});

it('shows a busy state while a route check runs and its result when done', async () => {
  const client = sources.client('target')!;
  const checks: ((verified: boolean) => void)[] = [];
  const testRoute = vi.spyOn(client as Required<HostClient>, 'testRoute');
  testRoute.mockImplementation(() => new Promise<boolean>((resolve) => checks.push(resolve)));
  await open();
  await click(t('connections.hosts.testRoute'));
  const button = [...document.body.querySelectorAll('button')].find(
    (node) => node.textContent === t('privateTunnel.routes.verifying'),
  );
  expect(button?.getAttribute('aria-busy')).toBe('true');
  expect(button?.disabled).toBe(true);
  await act(async () => checks[0]!(true));
  const status = () => document.body.querySelector('[data-route-check]');
  expect(status()?.textContent).toBe(
    t('connections.hosts.testResult', {
      route: 'http://127.0.0.1:47001',
      status: t('connections.hosts.verified'),
    }),
  );
  testRoute.mockRejectedValueOnce(new Error('offline'));
  await click(t('connections.hosts.testRoute'));
  expect(status()?.textContent).toContain(t('connections.hosts.testFailed'));
});
