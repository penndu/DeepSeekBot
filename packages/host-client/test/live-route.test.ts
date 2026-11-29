import { randomBytes } from 'node:crypto';
import type { HostCarrier, HostSocket } from '@botharness/host-protocol/carrier';
import { ConnectChannel, CONNECT_CHANNEL_PATH } from '@botharness/host-protocol/noise/channel';
import { noisePublicKey } from '@botharness/host-protocol/noise/xk';
import { expect, it, vi } from 'vitest';
import { createHostClient } from '../src/client';
import { record } from '../src/client-wire';
import { watchLiveRoute } from '../src/resume-probe';
import { FakeHost } from './fake-host';

const lan = 'http://192.168.1.8:48000';
const tailscale = 'https://studio.tail.ts.net';

it('sends no liveness traffic while the live socket is receiving frames', async () => {
  vi.useFakeTimers();
  const send = vi.fn();
  const watch = watchLiveRoute({
    socket: { send },
    streams: new Map(),
    timeoutMs: 10_000,
    watchIdle: true,
    lost: vi.fn(),
  });
  try {
    for (let frame = 0; frame < 3; frame++) {
      await vi.advanceTimersByTimeAsync(4_000);
      watch.received();
    }
    expect(send).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(send).toHaveBeenCalledTimes(1);
  } finally {
    watch.stop();
    vi.useRealTimers();
  }
});

function liveRoutes(host: FakeHost) {
  const staticKey = randomBytes(32);
  const hostKey = Buffer.from(noisePublicKey(staticKey)).toString('hex');
  let silent = false;
  const carrier: HostCarrier = {
    ...host.carrier,
    request(url, init) {
      if (url === tailscale + CONNECT_CHANNEL_PATH) {
        expect(init.headers?.['authorization']).toBeUndefined();
        return Promise.resolve({
          status: 200,
          text: async () =>
            JSON.stringify({ host: { id: host.hostId }, encryption: { publicKey: hostKey } }),
        });
      }
      return host.carrier.request(url, init);
    },
    openSocket(url, events, headers) {
      if (!url.startsWith('ws://192.168.1.8:'))
        return host.carrier.openSocket(url, events, headers);
      expect(headers?.['authorization']).toBeUndefined();
      const peer = new ConnectChannel({
        role: 'responder',
        hostId: host.hostId,
        staticKey,
        ephemeralKey: randomBytes(32),
        hostKey: noisePublicKey(staticKey),
        route: 'lan',
      });
      let mux: HostSocket | undefined;
      const reply = (frame: unknown) => {
        if (silent) return;
        for (const text of peer.send(JSON.stringify(frame)))
          queueMicrotask(() => events.message(text));
      };
      if (!silent) queueMicrotask(events.open);
      return {
        send(wire) {
          if (silent) return;
          const result = peer.receive(wire);
          const answer = result.reply;
          if (answer !== undefined) queueMicrotask(() => events.message(answer));
          if (!result.message) return;
          const frame = record(JSON.parse(result.message));
          const { type, id, path, credit } = frame;
          if (type === 'admit') reply({ type: 'admitted' });
          if (type === 'ping') reply({ type: 'pong' });
          if (type === 'request' && typeof path === 'string') {
            if (frame['method'] === 'GET' || path === '/botharness-device/api/computer/video') {
              reply({ type: 'response', id, status: 404, body: 'e30=' });
              reply({ type: 'ack', credit });
              return;
            }
            void host.carrier
              .request(lan + path, {
                method: 'POST',
                headers: { authorization: 'Device ' + host.credential },
                ...(typeof frame['body'] === 'string' ? { body: frame['body'] } : {}),
                signal: new AbortController().signal,
              })
              .then(async (response) =>
                reply({
                  type: 'response',
                  id,
                  status: response.status,
                  body: Buffer.from(await response.text()).toString('base64'),
                }),
              );
          }
          if (type === 'open' && typeof path === 'string') {
            mux = host.carrier.openSocket(
              'ws://192.168.1.8:48000' + path,
              {
                open: () => reply({ type: 'opened', id }),
                message: (text) => reply({ type: 'message', id, text }),
                closed: () => reply({ type: 'closed', id }),
              },
              { authorization: 'Device ' + host.credential },
            );
          }
          if (type === 'send' && typeof frame['text'] === 'string') mux?.send(frame['text']);
          if (type === 'close') mux?.close();
          reply({ type: 'ack', credit });
        },
        close() {
          mux?.close();
          peer.close();
        },
      };
    },
  };
  return {
    carrier,
    encryption: {
      protocol: 'connect-noise-xk-v1' as const,
      hostKey,
      deviceKey: randomBytes(32).toString('hex'),
    },
    dropLan: () => {
      silent = true;
    },
  };
}

it.each([false, true])(
  'restores the live Feed when the LAN falls silent (in-flight write: %s)',
  async (writing) => {
    vi.useFakeTimers();
    const host = new FakeHost();
    const { carrier, encryption, dropLan } = liveRoutes(host);
    host.methods.set('save-example', () => new Promise(() => {}));
    const client = createHostClient({
      hostId: host.hostId,
      credential: host.credential,
      routes: [lan, tailscale],
      encryption,
      carrier,
    });
    const states: {
      connection: ReturnType<typeof client.getSnapshot>['connection'];
      time: number;
    }[] = [];
    const start = Date.now();
    const unsubscribe = client.subscribe(() =>
      states.push({ connection: client.getSnapshot().connection, time: Date.now() - start }),
    );
    try {
      client.start();
      await vi.advanceTimersByTimeAsync(0);
      expect(client.getSnapshot().connection).toEqual({ status: 'connected', route: lan });
      const write = writing
        ? client.call('save-example').catch((error: unknown) => error)
        : undefined;
      await vi.advanceTimersByTimeAsync(0);
      dropLan();
      await vi.advanceTimersByTimeAsync(7_999);
      expect(states.find(({ connection }) => connection.status === 'reconnecting')).toMatchObject({
        connection: { route: lan, cause: 'live-route-lost' },
        time: 6_500,
      });
      if (writing) {
        expect(client.getSnapshot().connection).toMatchObject({
          status: 'reconnecting',
          route: lan,
        });
        await vi.advanceTimersByTimeAsync(3_000);
        expect(await write).toBeInstanceOf(Error);
        expect(host.calls.filter(({ method }) => method === 'save-example')).toHaveLength(1);
      } else {
        expect(
          states.find(
            ({ connection }) => connection.status === 'connected' && connection.route === tailscale,
          )?.time,
        ).toBe(7_000);
      }
      expect(client.getSnapshot().connection).toEqual({ status: 'connected', route: tailscale });
      const live = vi.fn();
      const stopLive = client.onLive(live);
      host.push('botharness/followRoster', { type: 'changed' });
      expect(live).toHaveBeenCalledWith('roster');
      stopLive();
    } finally {
      unsubscribe();
      client.stop();
      vi.useRealTimers();
    }
  },
);
