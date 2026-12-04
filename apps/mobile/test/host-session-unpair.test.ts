import { beforeEach, describe, expect, it, vi } from 'vitest';
import { computerEnvironmentKey } from '../src/host/conversation-environments';
import { parseSavedHosts } from '@botharness/host-client/hosts';
import { createHostDrawer } from '../src/ui/shell/host-drawer-model';
import { serializeSavedHost as serializeMain } from '../../../packages/host-client/test/fixtures/saved-host-main';

const secure = new Map<string, string>();
const quickActions = vi.hoisted(() => ({ items: [] as Array<{ id: string }> }));
const clearedCaches = vi.hoisted(() => [] as string[]);
const forgotten = vi.hoisted(() => [] as string[]);
const clearCache = vi.hoisted(() => vi.fn((hostId: string) => void clearedCaches.push(hostId)));
const clearDrafts = vi.hoisted(() => vi.fn(async () => {}));
const clientStops = vi.hoisted(() => vi.fn());
const clientCalls = vi.hoisted(() => vi.fn(async () => ({})));
const catchUpCalls = vi.hoisted(
  () => [] as Array<(method: string, args: Record<string, unknown>) => Promise<unknown>>,
);
const syncPush = vi.hoisted(() => vi.fn(async (_hosts: unknown) => {}));
const connection = vi.hoisted(() => ({
  snapshot: { connection: { status: 'connecting', route: '' } } as {
    connection: { status: string; route: string; code?: string };
  },
  listeners: new Set<() => void>(),
}));
let beforeRead: ((key: string) => Promise<void>) | undefined;
let beforeSave: ((key: string, value: string) => Promise<void>) | undefined;
let savedFilter = 'all';

vi.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 0,
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1,
  getItemAsync: async (key: string) => {
    await beforeRead?.(key);
    return secure.get(key) ?? null;
  },
  setItemAsync: async (key: string, value: string) => {
    await beforeSave?.(key, value);
    secure.set(key, value);
  },
  deleteItemAsync: async (key: string) => void secure.delete(key),
}));
vi.mock('expo-quick-actions', () => ({
  setItems: async (items: Array<{ id: string }>) => void (quickActions.items = items),
}));
vi.mock('expo-router', () => ({ useFocusEffect: () => undefined }));
vi.mock('react-native', () => ({
  AppState: {
    currentState: 'active',
    addEventListener: () => ({ remove() {} }),
  },
  Platform: {
    OS: 'ios',
    select: (options: Record<string, unknown>) => options['ios'],
  },
}));
vi.mock('../src/host/native-source-drafts', () => ({
  sourceDrafts: {
    ready: Promise.resolve(),
    removeWhere: () => undefined,
    removePersistedWhere: clearDrafts,
  },
}));
vi.mock('@botharness/host-client/conversation', () => ({ createConversation: vi.fn() }));
vi.mock('../src/host/conversation-playback', () => ({ createConversationPlayback: vi.fn() }));
vi.mock('../src/host/native-cache', () => ({
  clearHostConversationCache: clearCache,
  pruneHostConversationCache: () => undefined,
  removeCachedConversation: () => undefined,
  nativeConversationCache: {},
}));
vi.mock('../src/host/native-conversation-filter', async () => {
  const { createConversationFilter } = await import('../src/host/conversation-filter');
  return {
    conversationFilter: createConversationFilter({
      read: async () => undefined,
      write: (value: string) => {
        savedFilter = value;
      },
    }),
  };
});
vi.mock('../src/host/native-carrier', () => ({
  nativeCarrier: () => ({
    request: async () => new Response(null, { status: 503 }),
  }),
}));
vi.mock('../src/host/native-notifications', () => ({
  nativeNotifications: () => ({}),
}));
vi.mock('../src/host/native-notification-avatars', () => ({
  notificationAvatars: { sync: async () => true },
}));
vi.mock('../src/host/native-notification-preferences', () => ({
  notificationPreferences: {
    ready: Promise.resolve(),
    getSnapshot: () => ({}),
    subscribe: () => () => {},
    setForeground: () => undefined,
    sync: async () => undefined,
    retry: async () => undefined,
    prepare: async () => undefined,
  },
}));
vi.mock('../src/telemetry/native', () => ({
  mobileTelemetry: { foreground: () => undefined, send: () => undefined },
}));
vi.mock('@botharness/host-client/telemetry/connection', () => ({
  createConnectionTelemetry: () => ({}),
}));
vi.mock('@botharness/host-client/client', () => ({
  createHostClient: () => ({
    start() {},
    stop: clientStops,
    call: clientCalls,
    retryNow() {},
    subscribe: (listener: () => void) => {
      connection.listeners.add(listener);
      return () => connection.listeners.delete(listener);
    },
    getSnapshot: () => connection.snapshot,
  }),
}));
vi.mock('@botharness/host-client/inbox', () => ({
  createInbox: () => ({
    stop() {},
    subscribe: () => () => {},
    getSnapshot: () => ({ status: 'idle' }),
  }),
}));
vi.mock('../src/host/push-session', () => ({
  createPushSession: () => ({
    sync: syncPush,
    enable: syncPush,
    forget: async (host: { hostId: string }) => void forgotten.push(host.hostId),
    retryFailed: async () => undefined,
    reflect() {},
  }),
}));

const host = (id: string) => ({
  hostId: id,
  hostName: id,
  routes: [`https://${id}.example.ts.net`],
  deviceId: `device-${id}`,
  credential: `cred-${id}`,
});

const chat = (id: string, hostId: string) => ({
  id,
  title: id,
  href: `/dm/${id}?hostId=${encodeURIComponent(hostId)}`,
});

async function session(current: string, ids = ['old', 'new']) {
  secure.set('deepseekbot.hosts.v3', JSON.stringify({ hosts: ids.map(host), current }));
  secure.set(
    'deepseekbot.recent-chats.v1',
    JSON.stringify([chat('writer', 'old'), chat('coder', 'new')]),
  );
  const { hostSession } = await import('../src/host/host-session');
  const { conversationFilter } = await import('../src/host/native-conversation-filter');
  await vi.waitFor(() => expect(hostSession.getState().hosts).toHaveLength(ids.length));
  conversationFilter.set(JSON.stringify(['computer', 'old']));
  return { hostSession, conversationFilter };
}

const savedIds = () =>
  (
    JSON.parse(secure.get('deepseekbot.hosts.v3')!) as {
      hosts: Array<{ hostId: string }>;
    }
  ).hosts.map((entry) => entry.hostId);

beforeEach(() => {
  syncPush.mockClear();
  clearCache.mockClear();
  clearDrafts.mockClear();
  secure.clear();
  quickActions.items = [];
  clearedCaches.length = 0;
  forgotten.length = 0;
  beforeSave = undefined;
  beforeRead = undefined;
  savedFilter = 'all';
  connection.snapshot = { connection: { status: 'connecting', route: '' } };
  connection.listeners.clear();
  vi.resetModules();
});

it('clears the saved chats when the Computer revokes this phone', async () => {
  await session('old', ['old']);
  clearCache.mockClear();
  connection.snapshot = {
    connection: { status: 'refused', route: '', code: 'device-revoked' },
  };
  for (const listener of [...connection.listeners]) listener();
  expect(clearCache).toHaveBeenCalledWith('old');
});

it('stops the revoked Host conversations so no write recreates its store', async () => {
  const { hostSession } = await session('old', ['old']);
  const { createConversation } = await import('@botharness/host-client/conversation');
  const stop = vi.fn();
  vi.mocked(createConversation).mockReturnValue({
    start: () => undefined,
    stop,
    subscribe: () => () => {},
    getSnapshot: () => ({}),
  } as never);
  connection.snapshot = {
    connection: { status: 'connected', route: '' },
    roster: { bots: [], channels: [{ id: 'g1' }] },
  } as never;
  const { prepareConversation } = await import('../src/host/host-session');
  prepareConversation(hostSession.getState().client!, 'old', { channelId: 'g1' });
  expect(createConversation).toHaveBeenCalled();
  connection.snapshot = {
    connection: { status: 'refused', route: '', code: 'device-revoked' },
  };
  for (const listener of [...connection.listeners]) listener();
  expect(stop).toHaveBeenCalled();
});

it('starts deleting the store even when the old chat files fail to clear', async () => {
  const { installHostStoreOpener } = await import('../src/host/host-store');
  const remove = vi.fn(async () => undefined);
  installHostStoreOpener({
    open: async () => {
      throw new Error('closed');
    },
    remove,
  });
  clearCache.mockImplementationOnce(() => {
    throw new Error('disk');
  });
  const { forgetHostConversations } = await import('../src/host/native-conversations');
  expect(() => forgetHostConversations('old')).toThrow('disk');
  await vi.waitFor(() => expect(remove).toHaveBeenCalledWith('old'));
});

it('finishes revocation when the old chat files fail to clear', async () => {
  await session('old', ['old']);
  const { purgeCaches } = await import('../src/host/purge-caches');
  const forgetHost = vi.spyOn(purgeCaches, 'forgetHost');
  clearCache.mockImplementationOnce(() => {
    throw new Error('disk');
  });
  connection.snapshot = {
    connection: { status: 'refused', route: '', code: 'device-revoked' },
  };
  for (const listener of [...connection.listeners]) expect(() => listener()).not.toThrow();
  expect(clearCache).toHaveBeenCalledWith('old');
  expect(forgetHost).toHaveBeenCalledWith('old');
});

it('stops background catch-up from calling a Computer after its session ends', async () => {
  vi.doMock('../src/host/native-conversations', async (importOriginal) => ({
    ...(await importOriginal<typeof import('../src/host/native-conversations')>()),
    catchUpHostConversations: (
      _hostId: string,
      call: (method: string, args: Record<string, unknown>) => Promise<unknown>,
    ) => void catchUpCalls.push(call),
  }));
  const { hostSession } = await session('new');
  catchUpCalls.length = 0;
  clientCalls.mockClear();
  connection.snapshot = { connection: { status: 'connected', route: '' } };
  for (const listener of [...connection.listeners]) listener();
  expect(catchUpCalls.length).toBeGreaterThan(0);
  await hostSession.unpair('old');
  await hostSession.unpair('new');
  for (const call of catchUpCalls)
    await expect(call('channelChanges', { channelId: 'g1' })).rejects.toThrow();
  expect(clientCalls.mock.calls.filter((args) => (args as unknown[])[0] !== 'teamMode')).toEqual(
    [],
  );
  vi.doUnmock('../src/host/native-conversations');
});

it('refreshes push credentials after approved replacement without changing the selected Computer', async () => {
  const { hostSession } = await session('new');
  syncPush.mockClear();
  const replacement = { ...host('old'), deviceId: 'replacement', credential: 'replacement-secret' };
  await hostSession.replaceApprovedPairing(replacement, 'cred-old');
  expect(syncPush).toHaveBeenLastCalledWith([replacement, host('new')]);
  expect(parseSavedHosts(secure.get('deepseekbot.hosts.v3'))).toEqual({
    hosts: [replacement, host('new')],
    current: 'new',
  });
  expect(hostSession.getState().saved?.hostId).toBe('new');
});

it('refreshes push routes after authenticated address recovery', async () => {
  const { hostSession } = await session('new');
  syncPush.mockClear();
  const routes = ['https://replacement.example.ts.net:8443'];
  await hostSession.updateRoutes('old', 'cred-old', routes);
  expect(syncPush).toHaveBeenLastCalledWith([{ ...host('old'), routes }, host('new')]);
  expect(JSON.parse(secure.get('deepseekbot.hosts.v3')!)).toStrictEqual({
    hosts: [{ ...host('old'), routes }, host('new')].map(serializeMain),
    current: 'new',
  });
  expect(parseSavedHosts(secure.get('deepseekbot.hosts.v3'))).toEqual({
    hosts: [{ ...host('old'), routes }, host('new')],
    current: 'new',
  });
});

it('restores a private Host and its pinned LAN route from secure storage after an update', async () => {
  const { hostSession } = await session('new');
  const lan = 'http://192.168.1.3:32451';
  const origin = 'https://relay.example.com';
  const encryption = {
    protocol: 'connect-noise-xk-v1' as const,
    hostKey: 'ab'.repeat(32),
    deviceKey: 'cd'.repeat(32),
    privateRelay: { origin, token: 'ef'.repeat(32) },
  };
  const saved = { ...host('private'), routes: [origin], encryption };
  const { loadSavedHosts, saveHosts } = await import('../src/host/saved-host');
  await hostSession.pair(saved);
  await hostSession.updateRoutes(saved.hostId, saved.credential, [lan, origin]);
  const updated = {
    ...saved,
    routes: [lan, origin],
    routeOrder: [origin, lan],
    routePreference: lan,
  };
  const stored = await loadSavedHosts();
  expect(stored.hosts.find((entry) => entry.hostId === saved.hostId)).toEqual({
    ...saved,
    routes: [lan, origin],
  });
  const hosts = stored.hosts.map((entry) => (entry.hostId === saved.hostId ? updated : entry));
  await saveHosts({ ...stored, hosts });
  expect(await loadSavedHosts()).toEqual({ ...stored, hosts });
});

it('allocates a selection revision synchronously for both an already-selected and a queued Host', async () => {
  const { hostSession } = await session('old');
  const initial = hostSession.getSelectionRevision();
  const same = hostSession.switchTo('old');
  expect(hostSession.getSelectionRevision()).toBe(initial + 1);
  expect(await same).toBe(true);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  beforeSave = () => gate;
  const switching = hostSession.switchTo('new');
  expect(hostSession.getSelectionRevision()).toBe(initial + 2);
  expect(hostSession.getState().saved?.hostId).toBe('old');
  const newer = hostSession.switchTo('old');
  expect(hostSession.getSelectionRevision()).toBe(initial + 3);
  expect(await newer).toBe(true);
  release();
  expect(await switching).toBe(false);
  expect(hostSession.getState().saved?.hostId).toBe('old');
});

describe('unpairing a Computer', () => {
  it('does not adopt or persist an obsolete notification switch after its owner unmounts', async () => {
    const { hostSession } = await session('old');
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let saving = false;
    beforeSave = async () => {
      saving = true;
      await gate;
    };
    let mounted = true;
    const switching = hostSession.switchTo('new', () => mounted);
    await vi.waitFor(() => expect(saving).toBe(true));
    mounted = false;
    release();
    expect(await switching).toBe(false);
    expect(hostSession.getState().saved?.hostId).toBe('old');
    expect(JSON.parse(secure.get('deepseekbot.hosts.v3')!).current).toBe('old');
  });

  it('a manual selection supersedes a notification even when selecting the current Host', async () => {
    const { hostSession } = await session('old');
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let saving = false;
    beforeSave = async () => {
      saving = true;
      await gate;
    };
    const switching = hostSession.switchTo('new');
    await vi.waitFor(() => expect(saving).toBe(true));
    expect(await hostSession.switchTo('old')).toBe(true);
    release();
    expect(await switching).toBe(false);
    expect(hostSession.getState().saved?.hostId).toBe('old');
    expect(JSON.parse(secure.get('deepseekbot.hosts.v3')!).current).toBe('old');
  });

  it('drops an older Computer from the list, storage and everything it left on the phone', async () => {
    const { hostSession, conversationFilter } = await session('new');
    const result = await hostSession.unpair('old');

    expect(result?.current).toBe(false);
    expect(hostSession.getState().hosts.map((entry) => entry.hostId)).toEqual(['new']);
    expect(hostSession.getState().saved?.hostId).toBe('new');
    expect(savedIds()).toEqual(['new']);
    expect(clearedCaches).toEqual(['old']);
    await vi.waitFor(() => expect(forgotten).toEqual(['old']));
    await vi.waitFor(() => expect(quickActions.items.map((item) => item.id)).toEqual(['coder']));
    expect(
      (
        JSON.parse(secure.get('deepseekbot.recent-chats.v1')!) as Array<{
          id: string;
        }>
      ).map((entry) => entry.id),
    ).toEqual(['coder']);
    await vi.waitFor(() => expect(conversationFilter.getSnapshot()).toBe('all'));
    expect(await result?.outcome).toBe('unreachable');
  });

  it('moves to the next Computer when the shown one is unpaired', async () => {
    const { hostSession } = await session('old');
    const result = await hostSession.unpair('old');

    expect(result?.current).toBe(true);
    expect(hostSession.getState().saved?.hostId).toBe('new');
    expect(hostSession.getState().hosts.map((entry) => entry.hostId)).toEqual(['new']);
    expect(clearedCaches).toEqual(['old']);
  });

  it('keeps the other Computer’s cache, chats and filter', async () => {
    const { hostSession, conversationFilter } = await session('old');
    await hostSession.unpair('new');

    expect(clearedCaches).toEqual(['new']);
    await vi.waitFor(() => expect(quickActions.items.map((item) => item.id)).toEqual(['writer']));
    expect(conversationFilter.getSnapshot()).toBe(JSON.stringify(['computer', 'old']));
  });
});

function deferredSave() {
  let resolve = () => {};
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function switchingSession() {
  const { hostSession, conversationFilter } = await session('a', ['a', 'b', 'c']);
  conversationFilter.set(computerEnvironmentKey('a'));
  const writes: string[] = [];
  const gates = { b: deferredSave(), c: deferredSave() };
  beforeSave = async (key, value) => {
    if (key !== 'deepseekbot.hosts.v3') return;
    const current = parseSavedHosts(value).current!;
    writes.push(current);
    if (current === 'b' || current === 'c') await gates[current].promise;
  };
  const drawer = createHostDrawer({
    switchTo: hostSession.switchTo,
    showView: (hostId) =>
      conversationFilter.set(hostId === undefined ? 'all' : computerEnvironmentKey(hostId)),
    pair: () => {},
    notifications: () => {},
  });
  const expectSelection = async (owner: string, filter = computerEnvironmentKey(owner)) => {
    const { loadSavedHosts } = await import('../src/host/saved-host');
    expect(hostSession.getState().saved?.hostId).toBe(owner);
    expect((await loadSavedHosts()).current).toBe(owner);
    expect(conversationFilter.getSnapshot()).toBe(filter);
    expect(savedFilter).toBe(filter);
  };
  return { drawer, writes, gates, expectSelection };
}

describe('drawer selection through the real Host Session', () => {
  it('returns to A after a pending B save instead of accepting the old current A early', async () => {
    const { drawer, writes, gates, expectSelection } = await switchingSession();
    const b = drawer.select('b');
    await vi.waitFor(() => expect(writes).toEqual(['b']));
    const a = drawer.select('a');
    gates.b.resolve();
    await Promise.all([b, a]);
    await expectSelection('a');
    expect(writes).toEqual(['b', 'a']);
  });

  it.each([true, false])(
    'keeps C as owner and filter when C storage is released first: %s',
    async (newerFirst) => {
      const { drawer, writes, gates, expectSelection } = await switchingSession();
      const b = drawer.select('b');
      await vi.waitFor(() => expect(writes).toEqual(['b']));
      const c = drawer.select('c');
      if (newerFirst) {
        gates.c.resolve();
        await Promise.resolve();
        gates.b.resolve();
      } else {
        gates.b.resolve();
        await b;
        gates.c.resolve();
      }
      expect(await Promise.all([b, c])).toEqual([false, true]);
      await expectSelection('c');
      expect(writes).toEqual(['b', 'a', 'c']);
    },
  );

  it('keeps All and the previous Host when an obsolete pending save is rolled back', async () => {
    const { drawer, writes, gates, expectSelection } = await switchingSession();
    const b = drawer.select('b');
    await vi.waitFor(() => expect(writes).toEqual(['b']));
    drawer.selectAll();
    gates.b.resolve();
    expect(await b).toBe(false);
    await expectSelection('a', 'all');
    expect(writes).toEqual(['b', 'a']);
  });
});

it('removes account-owned connections through the real session and stops its client, preserving manual records', async () => {
  const owner = {
    issuer: 'https://api.workos.com' as const,
    relay: 'https://fixture.invalid',
    clientId: 'client_fixture',
    subject: 'user_a',
  };
  secure.set(
    'deepseekbot.hosts.v3',
    JSON.stringify({
      hosts: [{ ...host('old'), accountOwner: owner }, host('new')],
      current: 'old',
    }),
  );
  const { hostSession } = await import('../src/host/host-session');
  await vi.waitFor(() => expect(hostSession.getState().hosts).toHaveLength(2));
  clientStops.mockClear();
  await hostSession.removeAccount(owner);
  expect(savedIds()).toEqual(['new']);
  expect(hostSession.getState().hosts.map((host) => host.hostId)).toEqual(['new']);
  expect(clientStops).toHaveBeenCalledTimes(1);
  expect(forgotten).toContain('old');
  expect(forgotten).not.toContain('new');
  expect(clearedCaches).toEqual(['old']);
  expect(parseSavedHosts(secure.get('deepseekbot.hosts.v3')).pendingAccountRemoval).toBeUndefined();
});

it.each(['draft', 'cache', 'recent'] as const)(
  'retains the account cleanup journal after a required %s failure, then retries',
  async (failure) => {
    const owner = {
      issuer: 'https://api.workos.com' as const,
      relay: 'https://fixture.invalid',
      clientId: 'client_fixture',
      subject: 'user_a',
    };
    secure.set(
      'deepseekbot.hosts.v3',
      JSON.stringify({
        hosts: [{ ...host('old'), accountOwner: owner }, host('new')],
        current: 'old',
      }),
    );
    secure.set(
      'deepseekbot.recent-chats.v1',
      JSON.stringify([chat('writer', 'old'), chat('coder', 'new')]),
    );
    const { hostSession } = await import('../src/host/host-session');
    await vi.waitFor(() => expect(hostSession.getState().hosts).toHaveLength(2));
    if (failure === 'draft') clearDrafts.mockRejectedValueOnce(new Error('disk'));
    if (failure === 'cache')
      clearCache.mockImplementationOnce(() => {
        throw new Error('disk');
      });
    if (failure === 'recent')
      beforeSave = async (key) => {
        if (key === 'deepseekbot.recent-chats.v1') throw new Error('disk');
      };
    await expect(hostSession.removeAccount(owner)).rejects.toThrow('disk');
    expect(savedIds()).toEqual(['new']);
    expect(
      parseSavedHosts(secure.get('deepseekbot.hosts.v3')).pendingAccountRemoval?.map(
        (host) => host.hostId,
      ),
    ).toEqual(['old']);
    beforeSave = undefined;
    await hostSession.removeAccount(owner);
    expect(
      parseSavedHosts(secure.get('deepseekbot.hosts.v3')).pendingAccountRemoval,
    ).toBeUndefined();
    expect(
      JSON.parse(secure.get('deepseekbot.recent-chats.v1')!).map((chat: { id: string }) => chat.id),
    ).toEqual(['coder']);
  },
);

it.each([false, true])(
  'does not finish account cleanup from an unreadable store (pending journal: %s)',
  async (pending) => {
    const owner = {
      issuer: 'https://api.workos.com' as const,
      relay: 'https://fixture.invalid',
      clientId: 'client_fixture',
      subject: 'user_a',
    };
    const owned = { ...host('old'), accountOwner: owner };
    const original = JSON.stringify(
      pending
        ? { hosts: [host('new')], pendingAccountRemoval: [owned] }
        : { hosts: [owned, host('new')], current: 'old' },
    );
    secure.set('deepseekbot.hosts.v3', original);
    beforeRead = async (key) => {
      if (key === 'deepseekbot.hosts.v3') throw new Error('storage unavailable');
    };
    const { hostSession } = await import('../src/host/host-session');
    await vi.waitFor(() => expect(hostSession.getState().saved).toBeNull());
    const { createConnectAccount } = await import('@botharness/host-client/connect-account');
    let storedAccount: string | null = JSON.stringify({
      clientId: owner.clientId,
      refreshToken: 'fixture',
      subject: owner.subject,
      sessionId: 'fixture-sign-in',
    });
    const account = createConnectAccount({
      relay: owner.relay,
      redirectUri: 'fixture:/callback',
      removeConnections: (owner) => hostSession.removeAccount(owner),
      runtime: {
        read: async () => storedAccount,
        write: async (value) => {
          storedAccount = value;
        },
        request: async () => {
          throw new Error('no network allowed');
        },
        random: () => 'unused',
        challenge: async (value) => value,
        authorize: async () => null,
        now: () => 0,
      },
    });
    const key = (await account.actionKey())!;
    expect(await account.signOut(key)).toEqual({ ok: false, code: 'account-cleanup-failed' });
    expect(JSON.parse(storedAccount!).action).toBe('signOut');
    expect(secure.get('deepseekbot.hosts.v3')).toBe(original);
    expect(clearedCaches).toEqual([]);
    beforeRead = undefined;
    expect(await account.signOut(key)).toEqual({ ok: true, value: undefined });
    expect(storedAccount).toBeNull();
    expect(savedIds()).toEqual(['new']);
    expect(
      parseSavedHosts(secure.get('deepseekbot.hosts.v3')).pendingAccountRemoval,
    ).toBeUndefined();
    expect(clearedCaches).toEqual(['old']);
  },
);

it('keeps a private-tunnel Computer saved after authenticated address recovery moves it', async () => {
  const token = 'b'.repeat(64);
  const privateHost = {
    ...host('old'),
    routes: ['https://old-quick.trycloudflare.com'],
    encryption: {
      protocol: 'connect-noise-xk-v1',
      hostKey: 'c'.repeat(64),
      deviceKey: 'd'.repeat(64),
      privateRelay: { origin: 'https://old-quick.trycloudflare.com', token },
    },
  };
  secure.set(
    'deepseekbot.hosts.v3',
    JSON.stringify({ hosts: [privateHost, host('new')], current: 'new' }),
  );
  const { hostSession } = await import('../src/host/host-session');
  await vi.waitFor(() => expect(hostSession.getState().hosts).toHaveLength(2));
  const origin = 'https://new-quick.trycloudflare.com';
  await hostSession.updateRoutes('old', 'cred-old', [origin], { origin, token });
  const moved = {
    ...privateHost,
    routes: [origin],
    encryption: { ...privateHost.encryption, privateRelay: { origin, token } },
  };
  expect(parseSavedHosts(secure.get('deepseekbot.hosts.v3'))).toEqual({
    hosts: [moved, host('new')],
    current: 'new',
  });
});
