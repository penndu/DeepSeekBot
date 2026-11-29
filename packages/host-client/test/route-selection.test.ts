import { expect, it, vi } from 'vitest';
import { CONNECT_CHANNEL_PATH } from '@botharness/host-protocol/noise/channel';
import { createHostClient } from '../src/client';
import { CredentialRefused, MethodRefused } from '../src/client-errors';
import { ConnectRefused } from '../src/encrypted-carrier';
import type { HostEncryption } from '../src/hosts';
import { selectRoute } from '../src/route-selection';
import { FakeHost } from './fake-host';

it.each([
  { kind: 'encrypted', encrypted: true, responseMs: 0, expectedMs: 500 },
  { kind: 'encrypted', encrypted: true, responseMs: 600, expectedMs: 600 },
  { kind: 'legacy', encrypted: false, responseMs: 0, expectedMs: 0 },
])(
  'connects over Tailscale at $expectedMs ms when the saved $kind LAN never answers',
  async ({ encrypted, responseMs, expectedMs }) => {
    vi.useFakeTimers();
    const host = new FakeHost();
    host.methods.set('list', () => ({ bots: [] }));
    const lan = 'http://192.168.1.8:48000';
    const tailnet = 'https://studio.tail.ts.net';
    const hostKey = '1'.repeat(64);
    const encryption: HostEncryption = {
      protocol: 'connect-noise-xk-v1',
      hostKey,
      deviceKey: '2'.repeat(64),
    };
    const client = createHostClient({
      hostId: host.hostId,
      credential: host.credential,
      routes: [lan, tailnet],
      ...(encrypted ? { encryption } : {}),
      carrier: {
        ...host.carrier,
        async request(url, init) {
          if (url !== tailnet + CONNECT_CHANNEL_PATH) return host.carrier.request(url, init);
          expect(init.headers?.['authorization']).toBeUndefined();
          if (responseMs > 0) await new Promise((resolve) => setTimeout(resolve, responseMs));
          return {
            status: 200,
            text: async () =>
              JSON.stringify({ host: { id: host.hostId }, encryption: { publicKey: hostKey } }),
          };
        },
        openSocket: (url, events, headers) =>
          url.startsWith('ws://192.168.1.8:')
            ? { send() {}, close() {} }
            : host.carrier.openSocket(url, events, headers),
      },
    });
    let elapsed: number | undefined;
    const start = Date.now();
    const unsubscribe = client.subscribe(() => {
      if (client.getSnapshot().connection.status === 'connected') elapsed ??= Date.now() - start;
    });
    try {
      client.start();
      await vi.advanceTimersByTimeAsync(11_000);
      expect(client.getSnapshot().connection).toMatchObject({
        status: 'connected',
        route: tailnet,
      });
      expect(elapsed).toBe(expectedMs);
      if (encrypted)
        expect(client.getSnapshot().routes).toContainEqual({
          url: lan,
          status: 'unreachable',
          reason: 'timeout',
        });
    } finally {
      unsubscribe();
      client.stop();
      vi.useRealTimers();
    }
  },
);

const first = 'https://first.tail.ts.net';
const second = 'https://second.tail.ts.net';

it('keeps saved priority when both routes answer within the head start', async () => {
  vi.useFakeTimers();
  try {
    const verify = vi.fn(async () => {});
    const selected = selectRoute({
      routes: [first, second],
      signal: new AbortController().signal,
      async probe(route) {
        if (route === first) await new Promise((resolve) => setTimeout(resolve, 400));
        return { status: 'ready' };
      },
      verify,
      failed: vi.fn(),
      isCurrent: () => true,
    });
    await vi.advanceTimersByTimeAsync(400);
    await expect(selected).resolves.toBe(first);
    expect(verify.mock.calls).toEqual([[first]]);
  } finally {
    vi.useRealTimers();
  }
});

it('tries the alternate before a lost route even if the lost route answers its discovery probe', async () => {
  vi.useFakeTimers();
  try {
    const verify = vi.fn(async () => {});
    const selected = selectRoute({
      routes: [first, second],
      deferred: first,
      signal: new AbortController().signal,
      async probe(route) {
        if (route === second) await new Promise((resolve) => setTimeout(resolve, 600));
        return { status: 'ready' };
      },
      verify,
      failed: vi.fn(),
      isCurrent: () => true,
    });
    await vi.advanceTimersByTimeAsync(600);
    await expect(selected).resolves.toBe(second);
    expect(verify.mock.calls).toEqual([[second]]);
  } finally {
    vi.useRealTimers();
  }
});

it('stops on a late Host key refusal even when another route is still silent', async () => {
  vi.useFakeTimers();
  try {
    const verify = vi.fn(async () => {});
    const selected = selectRoute({
      routes: [first, second],
      deferred: second,
      signal: new AbortController().signal,
      async probe(route) {
        if (route === first) {
          await new Promise((resolve) => setTimeout(resolve, 2_500));
          return { status: 'silent' };
        }
        await new Promise((resolve) => setTimeout(resolve, 600));
        return { status: 'refused', code: 'channel-handshake-rejected' };
      },
      verify,
      failed: vi.fn(),
      isCurrent: () => true,
    });
    const outcome = vi.fn();
    void selected.catch(outcome);
    await vi.advanceTimersByTimeAsync(600);
    expect(outcome).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'channel-handshake-rejected' }),
    );
    expect(verify).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_900);
  } finally {
    vi.useRealTimers();
  }
});

it.each([
  new ConnectRefused('route-invalid'),
  new CredentialRefused('device-revoked'),
  new MethodRefused('permission-required', 'Permission required'),
])('stops on a %s from verification', async (error) => {
  const verify = vi.fn().mockRejectedValueOnce(error);
  await expect(
    selectRoute({
      routes: [first, second],
      signal: new AbortController().signal,
      probe: async () => ({ status: 'ready' }),
      verify,
      failed: vi.fn(),
      isCurrent: () => true,
    }),
  ).rejects.toBe(error);
  expect(verify.mock.calls).toEqual([[first]]);
});

it('shows the saved order before the client starts after reopening', () => {
  const host = new FakeHost();
  const client = createHostClient({
    routes: [first, second],
    routeOrder: [second, first],
    credential: host.credential,
    carrier: host.carrier,
  });
  expect(client.getSnapshot().routes).toEqual([
    { url: second, status: 'unchecked' },
    { url: first, status: 'unchecked' },
  ]);
});

it('tries a late answer ahead of unchecked and silent routes and rejects an unrelated Host response', async () => {
  vi.useFakeTimers();
  const host = new FakeHost();
  const wrong = 'https://wrong.tail.ts.net';
  const attempts: string[] = [];
  const client = createHostClient({
    hostId: host.hostId,
    credential: host.credential,
    routes: ['http://192.168.1.8:48000', first, wrong, second],
    carrier: {
      ...host.carrier,
      async request(url, init) {
        const { origin, pathname } = new URL(url);
        if (pathname !== CONNECT_CHANNEL_PATH) {
          if (pathname.endsWith('/list')) attempts.push(origin);
          return host.carrier.request(url, init);
        }
        if (origin === first) return new Promise(() => {});
        if (origin === second) await new Promise((resolve) => setTimeout(resolve, 700));
        return {
          status: 200,
          text: async () =>
            JSON.stringify({ host: { id: origin === wrong ? 'unrelated' : host.hostId } }),
        };
      },
    },
  });
  try {
    client.start();
    await vi.advanceTimersByTimeAsync(2_501);
    expect(client.getSnapshot().connection).toEqual({ status: 'connected', route: second });
    expect(attempts).toEqual([second, second]);
  } finally {
    client.stop();
    vi.useRealTimers();
  }
});

it('backs off a silent preferred route and retries it on a network change after a write drains', async () => {
  vi.useFakeTimers();
  const host = new FakeHost();
  host.unreachable.add(first);
  let finishWrite: (() => void) | undefined;
  host.methods.set(
    'save-example',
    () =>
      new Promise<void>((resolve) => {
        finishWrite = resolve;
      }),
  );
  const client = createHostClient({
    hostId: host.hostId,
    credential: host.credential,
    routes: [first, second],
    carrier: host.carrier,
  });
  const probeCount = () =>
    host.requests.filter((request) => request === `GET ${first}${CONNECT_CHANNEL_PATH}`).length;
  try {
    client.start();
    await vi.advanceTimersByTimeAsync(20_001);
    expect(client.getSnapshot().connection).toEqual({ status: 'connected', route: second });
    expect(probeCount()).toBe(2);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(probeCount()).toBe(3);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(probeCount()).toBe(3);

    const writing = client.call('save-example');
    await vi.advanceTimersByTimeAsync(0);
    host.unreachable.delete(first);
    client.networkChanged?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(client.getSnapshot().connection).toEqual({ status: 'connected', route: second });
    expect(finishWrite).toBeDefined();
    finishWrite?.();
    await writing;
    await vi.advanceTimersByTimeAsync(1);
    expect(client.getSnapshot().connection).toEqual({ status: 'connected', route: first });
    expect(host.calls.filter(({ method }) => method === 'save-example')).toHaveLength(1);
  } finally {
    client.stop();
    vi.useRealTimers();
  }
});
