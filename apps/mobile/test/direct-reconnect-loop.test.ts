import { randomBytes } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createHostClient } from '@botharness/host-client/client';
import { FakeHost } from '../../../packages/host-client/test/fake-host';
import { createHostActivity } from '@botharness/host-client/live-activity';
import { createHostPush } from '@botharness/host-client/push';
import { encryptedCarrier } from '@botharness/host-client/encrypted-carrier';
import type { HostCarrier, HostSocket, HostSocketEvents } from '@botharness/host-protocol/carrier';
import { ConnectChannel } from '@botharness/host-protocol/noise/channel';
import { noisePublicKey } from '@botharness/host-protocol/noise/xk';
import { runBackgroundCatchUp } from '../src/host/background-catch-up';
import { createConnectionLifetime } from '../src/host/connection-lifetime';
import { openDirectChannel, type DirectEvent, type DirectNative } from '../src/host/direct-channel';

const routes: [string, string] = [
  'https://first.deepseekbot.dev',
  'https://second.deepseekbot.dev',
];
const hostId = 'fixture-host';
const credential = 'fixture-device';
const hostKey = randomBytes(32);
const deviceKey = randomBytes(32).toString('hex');
const encryption = {
  protocol: 'connect-noise-xk-v1',
  hostKey: Buffer.from(noisePublicKey(hostKey)).toString('hex'),
  deviceKey,
} satisfies Parameters<typeof encryptedCarrier>[0]['encryption'];
const directIce = { kind: 'enabled', stunServers: [] };

beforeEach(() => {
  vi.useFakeTimers({ now: 0 });
  let seed = 101;
  vi.spyOn(Math, 'random').mockImplementation(() => {
    seed = (seed * 48271) % 2147483647;
    return seed / 2147483647;
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function fixture(application?: FakeHost) {
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const links = new Set<() => void>();
  const relays = new Set<() => void>();
  const carriers = new Set<HostCarrier>();
  const listeners = new Set<(event: DirectEvent) => void>();
  const peers = new Map<string, { close: (cause: string) => void; socket?: HostSocket }>();
  const trace: { at: number; phase: string; id: string }[] = [];
  let active: string | undefined;
  let next = 0;
  const timing = { gather: 0, answer: 18, open: 183, drop: 0, admit: 0, response: 0 };
  const log = (phase: string, id: string) => trace.push({ at: Date.now(), phase, id });
  const later = (work: () => void, delay: number) => {
    const timer = setTimeout(() => {
      timers.delete(timer);
      work();
    }, delay);
    timers.add(timer);
  };
  const emit = (event: DirectEvent) => {
    for (const listener of listeners) listener(event);
  };

  function responder(events: HostSocketEvents, origin: string, alive = () => true): HostSocket {
    const channel = new ConnectChannel({
      role: 'responder',
      route: origin.startsWith('http:') ? 'lan' : 'connect',
      staticKey: hostKey,
      ephemeralKey: randomBytes(32),
      hostKey: noisePublicKey(hostKey),
      hostId,
    });
    let open = true;
    const streams = new Map<string, HostSocket>();
    const dropRelay = () => {
      close();
      events.closed('relay-closed');
    };
    const close = () => {
      open = false;
      relays.delete(dropRelay);
      channel.close();
      for (const stream of streams.values()) stream.close();
      streams.clear();
      links.delete(close);
    };
    links.add(close);
    if (alive === alwaysAlive) relays.add(dropRelay);
    const send = (wire: string) => queueMicrotask(() => open && alive() && events.message(wire));
    const reply = (value: unknown) => {
      if (!open || !alive()) return;
      for (const frame of channel.send(JSON.stringify(value))) send(frame);
    };
    queueMicrotask(() => open && alive() && events.open());
    return {
      send(wire) {
        if (!open) throw new Error('closed');
        const result = channel.receive(wire);
        if (result.reply) send(result.reply);
        if (!result.message) return;
        const value = JSON.parse(result.message);
        if (typeof value.credit === 'number') reply({ type: 'ack', credit: value.credit });
        if (value.type === 'admit') {
          expect(value.credential).toBe(credential);
          const admit = () => reply({ type: 'admitted', directIce });
          if (timing.admit && alive !== alwaysAlive) later(admit, timing.admit);
          else admit();
        } else if (value.type === 'ping') reply({ type: 'pong' });
        else if (value.type === 'open' && application) {
          const id = String(value.id);
          streams.set(
            id,
            application.carrier.openSocket(
              origin.replace(/^https/u, 'wss') + value.path,
              {
                open: () => reply({ type: 'opened', id }),
                message: (text) => reply({ type: 'message', id, text }),
                closed: () => reply({ type: 'closed', id }),
              },
              { authorization: 'Device ' + application.credential },
            ),
          );
        } else if (value.type === 'send') streams.get(String(value.id))?.send(value.text);
        else if (value.type === 'close') {
          streams.get(String(value.id))?.close();
          streams.delete(String(value.id));
        } else if (value.type === 'request') {
          const respond = (body: unknown) =>
            reply({
              type: 'response',
              id: value.id,
              status: 200,
              body: btoa(JSON.stringify(body)),
            });
          if (value.path !== '/botharness-device/direct') {
            if (application) {
              void application.carrier
                .request(origin + value.path, {
                  method: value.method,
                  headers: { authorization: 'Device ' + application.credential },
                  signal: new AbortController().signal,
                  ...(typeof value.body === 'string' ? { body: value.body } : {}),
                })
                .then(async (response) => {
                  reply({
                    type: 'response',
                    id: value.id,
                    status: response.status,
                    body: btoa(await response.text()),
                  });
                })
                .catch(() =>
                  reply({ type: 'response', id: value.id, status: 503, body: btoa('{}') }),
                );
              return;
            }
            if (timing.response) later(() => respond({}), timing.response);
            else respond({});
            return;
          }
          const { offer } = JSON.parse(value.body);
          const id = String(offer).slice(4);
          log('offer', id);
          if (active) peers.get(active)?.close('replaced');
          active = id;
          later(() => {
            log('answered', id);
            respond({ ok: true, answer: 'v=0 answer' });
          }, timing.answer);
        }
      },
      close,
    };
  }

  function alwaysAlive() {
    return true;
  }

  const native: DirectNative = {
    async directOffer(id) {
      peers.set(id, {
        close(cause) {
          const peer = peers.get(id);
          if (!peer) return;
          peers.delete(id);
          peer.socket?.close();
          if (active === id) active = undefined;
          log(cause, id);
          emit({ id, kind: 'closed' });
        },
      });
      if (timing.gather) await new Promise<void>((resolve) => later(resolve, timing.gather));
      return 'v=0 ' + id;
    },
    async directAnswer(id) {
      later(() => {
        const peer = peers.get(id);
        if (!peer) return;
        peer.socket = responder(
          {
            open() {
              log('open', id);
              emit({ id, kind: 'open' });
              if (timing.drop) later(() => peers.get(id)?.close('dropped'), timing.drop);
            },
            message: (text) => emit({ id, kind: 'message', text }),
            closed: () => undefined,
          },
          routes[0],
          () => peers.has(id),
        );
      }, timing.open);
    },
    directSend(id, wire) {
      const socket = peers.get(id)?.socket;
      if (!socket) return false;
      socket.send(wire);
      return true;
    },
    directClose: (id) => peers.get(id)?.close('client-close'),
    addListener(_event, listener) {
      listeners.add(listener);
      return { remove: () => listeners.delete(listener) };
    },
  };
  const raw: HostCarrier = {
    openSocket: (url, events) =>
      responder(events, new URL(url.replace(/^ws/u, 'http')).origin, alwaysAlive),
    request: async () => {
      throw new Error('fixture requires encryption');
    },
    openDirect: (signal, iceServers, lifetime) =>
      openDirectChannel({ native, id: String(++next), signal, iceServers, lifetime }),
  };
  return {
    timing,
    trace,
    raw,
    resources: () => [peers.size, links.size, listeners.size],
    dropDirect() {
      if (active) peers.get(active)?.close('dropped');
    },
    restartHost() {
      for (const drop of relays) drop();
      for (const peer of peers.values()) peer.close('dropped');
    },
    opens: (start = 0, end = Infinity) =>
      trace.filter((event) => event.phase === 'open' && event.at >= start && event.at < end).length,
    create() {
      const carrier = encryptedCarrier({ raw, credential, hostId, encryption });
      carriers.add(carrier);
      return {
        request: (origin = routes[0]) =>
          carrier.request(origin + '/botharness-device/api/ping', {
            method: 'POST',
            signal: new AbortController().signal,
          }),
        close: () => carrier.close?.(),
      };
    },
    dispose() {
      for (const carrier of carriers) carrier.close?.();
      for (const peer of peers.values()) peer.close('fixture-dispose');
      for (const close of links) close();
      for (const timer of timers) clearTimeout(timer);
      expect([peers.size, links.size, listeners.size]).toEqual([0, 0, 0]);
    },
  };
}

it('slows two live carriers for one paired device after repeated short-lived peers', async () => {
  const host = fixture();
  try {
    await host.create().request();
    await vi.advanceTimersByTimeAsync(14 * 60_000);
    expect(host.opens()).toBe(1);
    const onset = Date.now();
    await host.create().request();
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    const counts = Array.from({ length: 60 }, (_, minute) =>
      host.opens(onset + minute * 60_000, onset + (minute + 1) * 60_000),
    );
    expect(counts.slice(0, 15).reduce((sum, count) => sum + count, 0)).toBeLessThanOrEqual(16);
    expect(counts.slice(15).reduce((sum, count) => sum + count, 0)).toBeLessThanOrEqual(20);
    expect(host.trace.some(({ phase }) => phase === 'replaced')).toBe(true);
  } finally {
    host.dispose();
  }
});

it('backs off a single peer that drops shortly after opening, then permits one expedited retry', async () => {
  const host = fixture();
  try {
    host.timing.drop = 3_000;
    const target = host.create();
    await target.request();
    await vi.advanceTimersByTimeAsync(15 * 60_000);
    expect(host.opens()).toBeLessThanOrEqual(12);
    expect(host.trace.some(({ phase }) => phase === 'replaced')).toBe(false);
  } finally {
    host.dispose();
  }
});

it('closes an in-flight native offer when the transport closes during gathering', async () => {
  const host = fixture();
  try {
    host.timing.gather = 3_000;
    const target = host.create();
    await target.request();
    await vi.advanceTimersByTimeAsync(100);
    expect(host.resources()).toEqual([1, 1, 1]);
    target.close();
    expect(host.resources()).toEqual([0, 0, 0]);
    await vi.advanceTimersByTimeAsync(15 * 60_000);
    expect(host.opens()).toBe(0);
    await vi.advanceTimersByTimeAsync(0);
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    host.dispose();
  }
});

it('stops retries on an unretained background transition and opens once on foreground', async () => {
  const host = fixture();
  let pending: Promise<unknown> | undefined;
  try {
    let client = host.create();
    const lifetime = createConnectionLifetime(true);
    lifetime.add({
      start() {
        pending = client.request();
      },
      stop() {
        client.close();
        client = host.create();
      },
    });
    await pending;
    await vi.advanceTimersByTimeAsync(500);
    expect(host.opens()).toBe(1);

    lifetime.foreground(false);
    await vi.advanceTimersByTimeAsync(15 * 60_000);
    expect(host.opens()).toBe(1);
    expect(host.trace.at(-1)?.phase).toBe('client-close');

    lifetime.foreground(true);
    await pending;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(host.opens()).toBe(2);
  } finally {
    host.dispose();
  }
});

it('keeps temporary push and Live Activity requests on their relay and closes it', async () => {
  const host = fixture();
  try {
    const main = host.create();
    await main.request();
    await vi.advanceTimersByTimeAsync(500);
    const saved = {
      hostId,
      hostName: 'Fixture',
      deviceId: 'fixture',
      routes: [routes[0]],
      credential,
      encryption,
    };
    host.timing.response = 100;
    const push = createHostPush(host.raw).settings(saved);
    const activity = createHostActivity(host.raw).request(saved, 'capability');
    await vi.advanceTimersByTimeAsync(15 * 60_000);
    await Promise.all([push, activity]);
    expect(host.opens()).toBe(1);
    expect(host.resources()).toEqual([1, 2, 1]);
    main.close();
    expect(host.resources()).toEqual([0, 0, 0]);
    await vi.advanceTimersByTimeAsync(0);
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    host.dispose();
  }
});

it('runs the real HostClient through a healthy network event and an explicit route preference change', async () => {
  const application = new FakeHost(hostId);
  const host = fixture(application);
  const target = createHostClient({
    hostId,
    routes: [routes[0]],
    carrier: host.raw,
    credential,
    encryption,
    timeoutMs: 700,
    direct: true,
  });
  try {
    target.start();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(target.getSnapshot().connection).toMatchObject({
      status: 'connected',
      route: routes[0],
    });
    expect(host.opens()).toBe(1);

    target.networkChanged?.();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(host.opens()).toBe(1);
    expect(target.getSnapshot().connection.status).toBe('connected');

    for (const notifyFirst of [true, false]) {
      if (notifyFirst) {
        target.networkChanged?.();
        await vi.advanceTimersByTimeAsync(20);
        host.dropDirect();
      } else {
        host.dropDirect();
        target.networkChanged?.();
      }
      const switchAt = Date.now();
      const previous = host.opens();
      await vi.advanceTimersByTimeAsync(250);
      expect(host.opens()).toBe(previous + 1);
      expect((host.trace.findLast((event) => event.phase === 'open')?.at ?? 0) - switchAt).toBe(
        201,
      );
    }

    const restartAt = Date.now();
    host.restartHost();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(target.getSnapshot().connection.status).toBe('connected');
    expect(host.opens()).toBe(4);
    expect(
      (host.trace.findLast((event) => event.phase === 'open')?.at ?? 0) - restartAt,
    ).toBeLessThanOrEqual(750);

    target.updateRoutes?.(routes, undefined, { routePreference: routes[1] });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(target.getSnapshot().connection).toMatchObject({
      status: 'connected',
      route: routes[1],
    });
    expect(host.trace.some((event) => event.phase === 'client-close')).toBe(true);
    expect(host.opens()).toBe(5);

    const lifetime = createConnectionLifetime(true);
    lifetime.add(target);
    lifetime.foreground(false);
    expect(target.getSnapshot().connection.status).toBe('stopped');
    await vi.advanceTimersByTimeAsync(15 * 60_000);
    lifetime.foreground(true);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(target.getSnapshot().connection.status).toBe('connected');
    expect(host.opens()).toBe(6);
  } finally {
    target.stop();
    host.dispose();
  }
});

it.each(['https://fixture.trycloudflare.com', 'http://192.168.0.2:39100'])(
  'a completed background catch-up via %s creates at most one extra open in 15 min',
  async (route) => {
    const host = fixture(new FakeHost(hostId));
    const quick = 'https://fixture.trycloudflare.com';
    const saved = {
      hostId,
      routes: [quick],
      credential,
      encryption: { ...encryption, privateRelay: { origin: quick, token: 'a'.repeat(64) } },
    };
    const main = createHostClient({ ...saved, carrier: host.raw, direct: true });
    try {
      main.start();
      await vi.advanceTimersByTimeAsync(14 * 60_000);
      expect(main.getSnapshot().connection.status).toBe('connected');
      expect(host.opens()).toBe(1);

      const sync = vi.fn(async () => {});
      const result = runBackgroundCatchUp({
        hosts: async () => [{ ...saved, routes: [route] }],
        open(savedHost, route, signal) {
          const client = createHostClient({
            ...savedHost,
            routes: [route],
            carrier: host.raw,
            timeoutMs: 5000,
          });
          return {
            call: (method, args) => client.call(method, args, { signal }),
            close: () => client.stop(),
          };
        },
        refused: () => false,
        sync,
        liveKeys: () => [],
        constrained: async () => false,
      });
      await vi.advanceTimersByTimeAsync(25_000);
      expect(await result).toBe('synced');
      expect(sync).toHaveBeenCalledTimes(1);
      expect(host.resources()).toEqual([1, 2, 1]);
      await vi.advanceTimersByTimeAsync(15 * 60_000 - 25_000);
      expect(host.opens(14 * 60_000)).toBeLessThanOrEqual(1);
      main.stop();
      expect(host.resources()).toEqual([0, 0, 0]);
      await vi.advanceTimersByTimeAsync(0);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      main.stop();
      host.dispose();
    }
  },
);

it('disposes a queued native offer that allocates after cancellation', async () => {
  const lifetime = new AbortController();
  const peers = new Set<string>();
  const directAnswer = vi.fn(async () => {});
  const sendOffer = vi.fn(async () => 'v=0 answer');
  const remove = vi.fn();
  const pending = openDirectChannel({
    lifetime: lifetime.signal,
    id: 'fixture',
    iceServers: [],
    signal: sendOffer,
    native: {
      async directOffer(id) {
        await new Promise((resolve) => setTimeout(resolve, 50));
        peers.add(id);
        return 'v=0 offer';
      },
      directAnswer,
      directSend: () => false,
      directClose: (id) => peers.delete(id),
      addListener: () => ({ remove }),
    },
  });
  const rejected = expect(pending).rejects.toThrow();
  lifetime.abort();
  await rejected;
  await vi.advanceTimersByTimeAsync(50);
  expect(peers.size).toBe(0);
  expect(remove).toHaveBeenCalledTimes(1);
  expect(sendOffer).not.toHaveBeenCalled();
  expect(directAnswer).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});
