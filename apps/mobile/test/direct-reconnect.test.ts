import { randomBytes } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { HostCarrier, HostSocketEvents } from '@botharness/host-protocol/carrier';
import {
  DIRECT_RETRY_MAX_MS,
  DIRECT_RETRY_MIN_MS,
  DIRECT_STABLE_MS,
  createEncryptedTransport,
} from '@botharness/host-client/encrypted-carrier';
import { ConnectChannel } from '@botharness/host-protocol/noise/channel';
import { noisePublicKey } from '@botharness/host-protocol/noise/xk';
import { PUBLIC_DIRECT_STUN } from '@botharness/host-protocol/direct-ice';

const ORIGIN = 'https://host.deepseekbot.dev';

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(Math, 'random').mockReturnValue(0);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function fakeHost(
  direct: () => 'answer' | 'refuse' | 'auth-fail' | 'send-fails',
  { origin = ORIGIN, directIce }: { origin?: string; directIce?: unknown } = {},
) {
  const hostKey = randomBytes(32);
  const served: { via: 'relay' | 'direct'; path: string }[] = [];
  const offers: number[] = [];
  const directOffer = vi.fn(async (_iceServers: readonly string[]) => 'v=0 offer');
  const links: { via: 'relay' | 'direct'; events: HostSocketEvents }[] = [];
  const responder = (via: 'relay' | 'direct', events: HostSocketEvents) => {
    const peer = new ConnectChannel({
      role: 'responder',
      hostId: 'host',
      staticKey: hostKey,
      ephemeralKey: randomBytes(32),
      hostKey: noisePublicKey(hostKey),
    });
    let alive = true;
    links.push({ via, events });
    const reply = (value: unknown) => {
      for (const frame of peer.send(JSON.stringify(value)))
        queueMicrotask(() => alive && events.message(frame));
    };
    queueMicrotask(events.open);
    return {
      send(wire: string) {
        if (!alive) throw new Error('closed');
        const result = peer.receive(wire);
        if (result.reply) queueMicrotask(() => alive && events.message(result.reply!));
        if (!result.message) return;
        const value = JSON.parse(result.message);
        reply({ type: 'ack', credit: value.credit });
        if (value.type === 'admit') reply({ type: 'admitted', directIce });
        else if (value.type === 'request') {
          served.push({ via, path: value.path });
          const body =
            value.path === '/botharness-device/direct'
              ? JSON.stringify({ ok: true, answer: 'v=0 answer' })
              : '{}';
          reply({ type: 'response', id: value.id, status: 200, body: btoa(body) });
        }
      },
      close: () => {
        alive = false;
        peer.close();
      },
    };
  };
  const raw: HostCarrier = {
    request: vi.fn(),
    openSocket: (_url, events) => responder('relay', events),
    async openDirect(signal, iceServers) {
      offers.push(Date.now());
      await signal(await directOffer(iceServers));
      const mode = direct();
      if (mode === 'refuse') throw new Error('direct-open-timeout');
      return (events) => {
        if (mode === 'auth-fail') {
          queueMicrotask(events.open);
          return {
            send: () => queueMicrotask(() => events.message('not-a-noise-frame')),
            close: () => {},
          };
        }
        const socket = responder('direct', events);
        if (mode !== 'send-fails') return socket;
        let sends = 0;
        return {
          send: (wire: string) => {
            if (++sends > 1) throw new Error('direct-closed');
            socket.send(wire);
          },
          close: socket.close,
        };
      };
    },
  };
  const { carrier, direct: controls } = createEncryptedTransport({
    raw,
    hostId: 'host',
    credential: 'device-credential',
    encryption: {
      protocol: 'connect-noise-xk-v1',
      hostKey: Buffer.from(noisePublicKey(hostKey)).toString('hex'),
      deviceKey: randomBytes(32).toString('hex'),
      ...(origin === ORIGIN ? {} : { privateRelay: { origin, token: 'a'.repeat(64) } }),
    },
  });
  const call = async () => {
    await carrier.request(`${origin}/botharness-device/api/botharness/list`, {
      method: 'POST',
      body: '{}',
      signal: new AbortController().signal,
    });
    return served.at(-1)?.via;
  };
  const drop = (via: 'relay' | 'direct') => {
    const link = links.filter((item) => item.via === via).at(-1);
    link?.events.closed(`${via}-closed`);
  };
  return { carrier, direct: controls, offers, call, drop, directOffer };
}

it.each([
  ['host candidates only', { kind: 'enabled', stunServers: [] }, []],
  [
    'custom STUN only',
    { kind: 'enabled', stunServers: ['stun:stun.example.net:3478'] },
    ['stun:stun.example.net:3478'],
  ],
])('offers a self-hosted peer with %s', async (_description, directIce, expected) => {
  const host = fakeHost(() => 'refuse', { origin: 'https://private.example.net', directIce });
  try {
    expect(await host.call()).toBe('relay');
    await vi.advanceTimersByTimeAsync(10);
    expect(host.directOffer).toHaveBeenCalledExactlyOnceWith(expected);
    expect(await host.call()).toBe('relay');
  } finally {
    host.carrier.close?.();
  }
});

it.each([
  undefined,
  { kind: 'disabled' },
  { kind: 'enabled', stunServers: ['turn:bad.example.net'] },
])(
  'keeps using the self-hosted route when the authenticated peer config disallows an offer (%j)',
  async (directIce) => {
    const host = fakeHost(() => 'answer', { origin: 'https://private.example.net', directIce });
    try {
      expect(await host.call()).toBe('relay');
      await vi.advanceTimersByTimeAsync(DIRECT_RETRY_MAX_MS);
      expect(host.directOffer).not.toHaveBeenCalled();
      expect(await host.call()).toBe('relay');
    } finally {
      host.carrier.close?.();
    }
  },
);

it('negotiates a new direct link after the old one drops while the relay stays up', async () => {
  const host = fakeHost(() => 'answer');
  try {
    expect(await host.call()).toBe('relay');
    await vi.advanceTimersByTimeAsync(10);
    expect(host.offers).toHaveLength(1);
    expect(host.directOffer).toHaveBeenCalledExactlyOnceWith(PUBLIC_DIRECT_STUN);
    expect(await host.call()).toBe('direct');

    host.drop('direct');
    expect(await host.call()).toBe('relay');
    await vi.advanceTimersByTimeAsync(DIRECT_RETRY_MIN_MS - 100);
    expect(host.offers).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(200);
    expect(host.offers).toHaveLength(2);
    expect(await host.call()).toBe('direct');

    host.drop('direct');
    await vi.advanceTimersByTimeAsync(DIRECT_RETRY_MIN_MS + 100);
    expect(host.offers).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(DIRECT_RETRY_MIN_MS);
    expect(host.offers).toHaveLength(3);
    await vi.advanceTimersByTimeAsync(DIRECT_STABLE_MS);
    host.drop('direct');
    await vi.advanceTimersByTimeAsync(DIRECT_RETRY_MIN_MS + 100);
    expect(host.offers).toHaveLength(4);
    expect(await host.call()).toBe('direct');
  } finally {
    host.carrier.close?.();
  }
});

it('retries immediately once when the relay admits after both links drop', async () => {
  const host = fakeHost(() => 'answer');
  try {
    await host.call();
    await vi.advanceTimersByTimeAsync(10);
    expect(await host.call()).toBe('direct');

    host.drop('direct');
    host.drop('relay');
    await vi.advanceTimersByTimeAsync(10);
    expect(host.offers).toHaveLength(1);
    expect(await host.call()).toBe('relay');
    await vi.advanceTimersByTimeAsync(10);
    expect(host.offers).toHaveLength(2);
    host.direct?.retryNow(ORIGIN);
    host.direct?.retryNow(ORIGIN);
    await vi.advanceTimersByTimeAsync(10);
    expect(host.offers).toHaveLength(2);
    expect(await host.call()).toBe('direct');
  } finally {
    host.carrier.close?.();
  }
});

it('backs off between failed direct attempts and keeps serving over the relay', async () => {
  let mode: 'answer' | 'refuse' = 'refuse';
  const host = fakeHost(() => mode);
  try {
    await host.call();
    await vi.advanceTimersByTimeAsync(10);
    expect(host.offers).toHaveLength(1);
    const gaps: number[] = [];
    for (let n = 0; n < 9; n++) {
      const before = host.offers.length;
      const start = Date.now();
      while (host.offers.length === before) await vi.advanceTimersByTimeAsync(100);
      gaps.push(Math.round((Date.now() - start) / 1000));
      expect(await host.call()).toBe('relay');
    }
    expect(gaps).toEqual([3, 6, 12, 24, 48, 96, 192, 300, 300]);
    expect(DIRECT_RETRY_MAX_MS).toBe(300_000);

    mode = 'answer';
    await vi.advanceTimersByTimeAsync(DIRECT_RETRY_MAX_MS);
    expect(await host.call()).toBe('direct');
  } finally {
    host.carrier.close?.();
  }
});

it('stops offering after a direct link fails Noise authentication', async () => {
  const host = fakeHost(() => 'auth-fail');
  try {
    await host.call();
    await vi.advanceTimersByTimeAsync(10);
    expect(host.offers).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(DIRECT_RETRY_MAX_MS * 2);
    expect(host.offers).toHaveLength(1);
    expect(await host.call()).toBe('relay');
  } finally {
    host.carrier.close?.();
  }
});

it('keeps retrying when the direct link drops while sending its handshake reply', async () => {
  let mode: 'answer' | 'send-fails' = 'send-fails';
  const host = fakeHost(() => mode);
  try {
    await host.call();
    await vi.advanceTimersByTimeAsync(10);
    expect(host.offers).toHaveLength(1);
    mode = 'answer';
    await vi.advanceTimersByTimeAsync(DIRECT_RETRY_MIN_MS + 100);
    expect(host.offers).toHaveLength(2);
    expect(await host.call()).toBe('direct');
  } finally {
    host.carrier.close?.();
  }
});

it('cancels a pending retry when the carrier closes', async () => {
  const host = fakeHost(() => 'answer');
  await host.call();
  await vi.advanceTimersByTimeAsync(10);
  host.drop('direct');
  host.carrier.close?.();
  await vi.advanceTimersByTimeAsync(DIRECT_RETRY_MAX_MS);
  expect(host.offers).toHaveLength(1);
});

it('uses a verified network event once when the old peer closes after verification', async () => {
  const host = fakeHost(() => 'answer');
  try {
    await host.call();
    await vi.advanceTimersByTimeAsync(10);
    host.direct?.retryNow(ORIGIN);
    host.drop('direct');
    await vi.advanceTimersByTimeAsync(10);
    expect(host.offers).toHaveLength(2);
    host.drop('direct');
    await vi.advanceTimersByTimeAsync(DIRECT_RETRY_MIN_MS);
    expect(host.offers).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(DIRECT_RETRY_MIN_MS);
    expect(host.offers).toHaveLength(3);
  } finally {
    host.carrier.close?.();
  }
});
