import { expect, it, vi } from 'vitest';
import { createHostClient } from '@botharness/host-client/client';
import { decideFromPush } from '../src/host/push-actions';
import { decideApproval } from '@botharness/host-client/requests';
import { redeemPairing } from '@botharness/host-client/pairing';
import { encryptedCarrier } from '@botharness/host-client/encrypted-carrier';
import { parsePairingLink } from '@botharness/host-client/pairing';
import { PRIVATE_RELAY_V3 } from '@botharness/host-protocol/private-relay';

it.each([
  [403, true, 'refused', undefined],
  [403, false, 'unreachable', 'refused'],
  [429, false, 'unreachable', undefined],
  [503, false, 'unreachable', 'computer-offline'],
] as const)(
  'handles a saved v3 pairing rejected with HTTP %i (confirmed: %s) as %s',
  async (status, confirmed, expected, reason) => {
    const origin = 'https://private.example';
    const openSocket = vi.fn<import('@botharness/host-protocol/carrier').HostCarrier['openSocket']>(
      (_url, events) => {
        queueMicrotask(() => events.closed(`Expected HTTP 101 response but was '${status}'`));
        return { send: vi.fn(), close: vi.fn() };
      },
    );
    const client = createHostClient({
      hostId: 'host',
      routes: [origin],
      credential: 'a'.repeat(22) + '.' + 'b'.repeat(43),
      encryption: {
        protocol: 'connect-noise-xk-v1',
        hostKey: '11'.repeat(32),
        deviceKey: '22'.repeat(32),
        privateRelay: { origin, token: '33'.repeat(32), protocol: PRIVATE_RELAY_V3 },
      },
      carrier: {
        request: vi.fn(async () => ({
          status: confirmed ? 403 : 404,
          text: async () => (confirmed ? '{"code":"private-relay-admission-refused"}' : ''),
        })),
        openSocket,
      },
      backoff: () => 60_000,
    });
    client.start();
    try {
      await vi.waitFor(() =>
        expect(client.getSnapshot().connection).toMatchObject({ status: expected }),
      );
      expect(await client.testRoute!(origin)).toBe(false);
      expect(client.getSnapshot().routes).toEqual([
        { url: origin, status: expected, ...(reason ? { reason } : {}) },
      ]);
      if (expected === 'refused') {
        expect(client.getSnapshot().connection).toMatchObject({ code: 'device-unknown' });
        client.retryNow();
        expect(client.getSnapshot().connection.status).toBe('refused');
      } else {
        expect(client.getSnapshot().connection).toMatchObject({ retryDelay: 60_000 });
      }
    } finally {
      client.stop();
    }
  },
);

it('accepts only a pinned single-loopback SSH v2 pairing without legacy fallback', () => {
  const payload = {
    v: 2,
    host: { id: 'host', name: 'Linux' },
    offer: 'private',
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    routes: ['http://127.0.0.1:32451'],
    encryption: {
      protocol: 'connect-noise-xk-v1',
      publicKey: 'ab'.repeat(32),
      loopback: 'encrypted',
    },
  };
  const link = (value: unknown) =>
    `deepseekbot://pair?p=${Buffer.from(JSON.stringify(value)).toString('base64url')}`;
  expect(parsePairingLink(link(payload))).toMatchObject({
    ok: true,
    payload: { encryption: { loopback: 'encrypted' } },
  });
  expect(parsePairingLink(link({ ...payload, encryption: { loopback: 'encrypted' } }))).toEqual({
    ok: false,
    code: 'link-invalid',
  });
  expect(parsePairingLink(link({ ...payload, routes: ['https://other.tailnet.ts.net'] }))).toEqual({
    ok: false,
    code: 'link-invalid',
  });
});

it('never sends an SSH pairing credential over raw loopback after a local port is replaced', async () => {
  const raw = {
    request: vi.fn(),
    openSocket: vi.fn(
      (_url: string, events: import('@botharness/host-protocol/carrier').HostSocketEvents) => {
        queueMicrotask(() => events.closed('channel-disconnected'));
        return { send: vi.fn(), close: vi.fn() };
      },
    ),
  };
  const saved = parseSavedHost({
    hostId: 'host',
    hostName: 'Linux',
    deviceId: 'device',
    routes: ['http://127.0.0.1:32451'],
    credential: 'ssh-device-secret',
    encryption: {
      protocol: 'connect-noise-xk-v1',
      hostKey: 'ab'.repeat(32),
      deviceKey: 'cd'.repeat(32),
      loopback: 'encrypted',
    },
  });
  expect(saved?.encryption?.loopback).toBe('encrypted');
  if (!saved) throw new Error('missing fixture');
  const persisted = serializeSavedHost(saved);
  expect(persisted.routes).toEqual([]);
  expect(parseSavedHost(JSON.parse(JSON.stringify(persisted)))).toEqual(saved);
  expect(parseSavedHost({ ...persisted, routes: ['http://127.0.0.1:32451'] })).toBeUndefined();
  expect(
    parseSavedHost({ ...saved, encryption: { ...saved.encryption, hostKey: 'invalid' } }),
  ).toBeUndefined();
  const carrier = encryptedCarrier({ ...saved, raw });
  try {
    await expect(
      carrier.request('http://127.0.0.1:32451/botharness-device/push', {
        method: 'GET',
        signal: new AbortController().signal,
        headers: { authorization: 'Device ssh-device-secret' },
      }),
    ).rejects.toThrow();
    expect(raw.request).not.toHaveBeenCalled();
    expect(raw.openSocket.mock.calls[0]?.[0]).toBe(
      'ws://127.0.0.1:32451/botharness-device/channel',
    );
    expect(JSON.stringify(raw.openSocket.mock.calls)).not.toContain('ssh-device-secret');
  } finally {
    carrier.close?.();
  }
});

it.each(['https://host.deepseekbot.dev', 'http://192.168.1.20:39101'])(
  'refuses a legacy pairing at %s before any credential reaches the raw carrier',
  async (origin) => {
    const request = vi.fn(),
      openSocket = vi.fn();
    const carrier = encryptedCarrier({
      raw: { request, openSocket },
      hostId: 'host',
      credential: 'private-credential',
    });
    await expect(
      carrier.request(`${origin}/botharness-device/api/botharness/list`, {
        method: 'POST',
        signal: new AbortController().signal,
        headers: { authorization: 'Device private-credential' },
        body: '{}',
      }),
    ).rejects.toThrow('host-key-required');
    expect(request).not.toHaveBeenCalled();
    expect(openSocket).not.toHaveBeenCalled();
  },
);

import { parseSavedHost, serializeSavedHost, withHost } from '@botharness/host-client/hosts';
it('persists the complete trust record and refuses a silent pin change or removal', () => {
  const host = {
    hostId: 'host',
    hostName: 'Host',
    routes: ['https://host.deepseekbot.dev'],
    deviceId: 'device',
    credential: 'test-bearer',
    encryption: {
      protocol: 'connect-noise-xk-v1' as const,
      hostKey: 'ab'.repeat(32),
      deviceKey: 'cd'.repeat(32),
    },
  };
  expect(parseSavedHost(JSON.parse(JSON.stringify(host)))).toEqual(host);
  expect(() =>
    withHost(
      { hosts: [host] },
      { ...host, encryption: { ...host.encryption, hostKey: 'ef'.repeat(32) } },
    ),
  ).toThrow('host-key-mismatch');
  const { encryption: _removed, ...withoutPin } = host;
  expect(() => withHost({ hosts: [host] }, withoutPin)).toThrow('host-key-mismatch');
});

import { openNoiseSocket } from '@botharness/host-client/encrypted-carrier';
import { ConnectChannel } from '@botharness/host-protocol/noise/channel';
import { noisePublicKey } from '@botharness/host-protocol/noise/xk';
import { randomBytes } from 'node:crypto';
import { createHostPush } from '@botharness/host-client/push';
import { revokePairing, removeDevice } from '@botharness/host-client/pairing';

it('bounds unacknowledged native output even when bufferedAmount is absent', async () => {
  const hostKey = randomBytes(32);
  const peer = new ConnectChannel({
    role: 'responder',
    hostId: 'host',
    staticKey: hostKey,
    ephemeralKey: randomBytes(32),
    hostKey: noisePublicKey(hostKey),
  });
  const closed = vi.fn();
  const socket = openNoiseSocket({
    origin: 'https://host.deepseekbot.dev',
    hostId: 'host',
    encryption: {
      protocol: 'connect-noise-xk-v1',
      hostKey: Buffer.from(noisePublicKey(hostKey)).toString('hex'),
      deviceKey: randomBytes(32).toString('hex'),
    },
    message: vi.fn(),
    closed,
    raw: {
      request: vi.fn(),
      openSocket(_url, events) {
        queueMicrotask(events.open);
        return {
          send(wire) {
            const result = peer.receive(wire);
            if (result.reply) queueMicrotask(() => events.message(result.reply!));
          },
          close: vi.fn(),
        };
      },
    },
  });
  await socket.ready;
  expect(() => {
    for (let n = 0; n < 12; n++) socket.send({ type: 'send', text: 'x'.repeat(1024 * 1024) });
  }).toThrow('channel-busy');
  expect(closed).toHaveBeenCalledOnce();
  peer.close();
  socket.close();
});

it('never retries push or removal over another route after a missing Connect pin', async () => {
  const raw = { request: vi.fn(), openSocket: vi.fn() };
  const host = {
    hostId: 'host',
    hostName: 'Host',
    deviceId: 'device',
    credential: 'test-secret',
    routes: ['https://host.deepseekbot.dev', 'http://localhost:3333'],
  };
  await expect(createHostPush(raw).settings(host)).rejects.toThrow('host-key-required');
  expect(await revokePairing({ host, carrier: raw })).toBe('unreachable');
  expect(await removeDevice({ host, deviceId: 'other', carrier: raw })).toBe('unreachable');
  expect(raw.request).not.toHaveBeenCalled();
  expect(raw.openSocket).not.toHaveBeenCalled();
});

it.each([400, 500, 502, 503])(
  'never retries an authenticated Connect HTTP %i over a plaintext route',
  async (status) => {
    const hostKey = randomBytes(32);
    const requests: string[] = [];
    const raw = {
      request: vi.fn(async () => ({
        status: 200,
        text: async () => '{}',
        bytes: async () => new Uint8Array(),
      })),
      openSocket(
        _url: string,
        events: import('@botharness/host-protocol/carrier').HostSocketEvents,
      ) {
        const peer = new ConnectChannel({
          role: 'responder',
          hostId: 'host',
          staticKey: hostKey,
          ephemeralKey: randomBytes(32),
          hostKey: noisePublicKey(hostKey),
        });
        const reply = (value: unknown) => {
          for (const frame of peer.send(JSON.stringify(value)))
            queueMicrotask(() => events.message(frame));
        };
        queueMicrotask(events.open);
        return {
          send(wire: string) {
            const result = peer.receive(wire);
            if (result.reply) queueMicrotask(() => events.message(result.reply!));
            if (result.message) {
              const value = JSON.parse(result.message);
              if (value.type === 'admit') reply({ type: 'admitted' });
              else if (value.type === 'request') {
                requests.push(value.path);
                reply({ type: 'response', id: value.id, status, body: btoa('{}') });
              }
              reply({ type: 'ack', credit: value.credit });
            }
          },
          close: () => peer.close(),
        };
      },
    };
    const host = {
      hostId: 'host',
      hostName: 'Host',
      deviceId: 'device',
      credential: 'test-secret',
      routes: ['https://host.deepseekbot.dev', 'http://localhost:3333'],
      encryption: {
        protocol: 'connect-noise-xk-v1' as const,
        hostKey: Buffer.from(noisePublicKey(hostKey)).toString('hex'),
        deviceKey: randomBytes(32).toString('hex'),
      },
    };
    await expect(createHostPush(raw).settings(host)).rejects.toThrow();
    expect(await revokePairing({ host, carrier: raw })).toBe('unreachable');
    expect(await removeDevice({ host, deviceId: 'other', carrier: raw })).toBe('unreachable');
    expect(
      await decideFromPush(
        [host],
        {
          hostId: host.hostId,
          kind: 'tool-approval',
          botSlug: 'bot',
          channelId: 'channel',
          messageId: 'message',
        },
        'approve',
        async (saved, route, ref, outcome) => {
          const client = createHostClient({ ...saved, routes: [route], carrier: raw });
          try {
            return await decideApproval(client, ref, outcome);
          } finally {
            client.stop();
          }
        },
      ),
    ).toBe('failed');
    expect(requests).toEqual([
      '/botharness-device/push',
      '/botharness-device/unpair',
      '/botharness-device/devices/remove',
      '/botharness-device/api/botharness/toolApprovalDecide',
    ]);
    expect(raw.request).not.toHaveBeenCalled();
  },
);

it.each([
  'https://attacker.example',
  'https://host.deepseekbot.dev.attacker.example',
  'https://host.deepseekbot.dev.',
  'https://host.deepseekbot.dev:8443',
  'http://host.deepseekbot.dev',
  'https://user:password@host.deepseekbot.dev',
])(
  'refuses a persisted untrusted route %s before sending secrets or opening streams',
  async (route) => {
    const raw = { request: vi.fn(), openSocket: vi.fn() };
    const saved = {
      hostId: 'host',
      credential: 'synthetic-device-credential',
      encryption: {
        protocol: 'connect-noise-xk-v1' as const,
        hostKey: 'ab'.repeat(32),
        deviceKey: 'cd'.repeat(32),
      },
    };
    const client = createHostClient({ ...saved, routes: [route], carrier: raw });
    const carrier = encryptedCarrier({ ...saved, raw });
    try {
      await expect(
        client.call('privateInputSubmit', {
          channelId: 'channel',
          messageId: 'message',
          values: { password: 'synthetic-password' },
        }),
      ).rejects.toMatchObject({ code: 'route-invalid' });
      expect(client.secretInputAllowed?.()).toBe(false);
      const resource = client.resource('/api/botharness/memory/image?id=synthetic');
      expect(resource.headers).toEqual({});
      expect(resource.uri).not.toContain(route);
      await expect(resource.read!(new AbortController().signal)).rejects.toMatchObject({
        code: 'route-invalid',
      });
      expect(() =>
        carrier.openSocket(route.replace(/^http/u, 'ws') + '/botharness-device/api/remote.mux', {
          open: vi.fn(),
          message: vi.fn(),
          closed: vi.fn(),
        }),
      ).toThrow('route-invalid');
      expect(raw.request).not.toHaveBeenCalled();
      expect(raw.openSocket).not.toHaveBeenCalled();
    } finally {
      client.stop();
      carrier.close?.();
    }
  },
);

it.each(['https://studio.tailnet.ts.net', 'http://127.0.0.1:3080'])(
  'retains the explicitly selected trusted route contract for %s',
  async (route) => {
    const raw = {
      request: vi.fn(async () => ({ status: 200, text: async () => '{}' })),
      openSocket: vi.fn(),
    };
    const carrier = encryptedCarrier({
      raw,
      hostId: 'host',
      credential: 'synthetic-credential',
      encryption: {
        protocol: 'connect-noise-xk-v1',
        hostKey: 'ab'.repeat(32),
        deviceKey: 'cd'.repeat(32),
      },
    });
    try {
      await carrier.request(route + '/botharness-device/push', {
        method: 'GET',
        signal: new AbortController().signal,
      });
      expect(raw.request).toHaveBeenCalledOnce();
      expect(raw.openSocket).not.toHaveBeenCalled();
    } finally {
      carrier.close?.();
    }
  },
);

it.each([true, false])(
  'rejects an unknown pairing origin before fingerprint confirmation or network (encrypted=%s)',
  async (encrypted) => {
    const raw = { request: vi.fn(), openSocket: vi.fn() };
    const confirmFingerprint = vi.fn(async () => true);
    expect(
      await redeemPairing({
        payload: {
          host: { id: 'host', name: 'Host' },
          offer: 'synthetic-offer',
          routes: ['https://attacker.example'],
          expiresAt: new Date(Date.now() + 60_000).toISOString(),
          ...(encrypted
            ? {
                encryption: {
                  protocol: 'connect-noise-xk-v1' as const,
                  publicKey: 'ab'.repeat(32),
                },
              }
            : {}),
        },
        deviceName: 'Phone',
        carrier: raw,
        confirmFingerprint,
      }),
    ).toEqual({ ok: false, code: 'no-route' });
    expect(confirmFingerprint).not.toHaveBeenCalled();
    expect(raw.request).not.toHaveBeenCalled();
    expect(raw.openSocket).not.toHaveBeenCalled();
  },
);

it.each([
  'host-key-required',
  'channel-authentication-failed',
  'channel-timeout',
  'channel-disconnected',
])('does not retry a notification approval after Connect refuses with %s', async (reason) => {
  const decide = vi.fn().mockRejectedValueOnce(new Error(reason)).mockResolvedValue('accepted');
  expect(
    await decideFromPush(
      [
        {
          hostId: 'host',
          hostName: 'Host',
          deviceId: 'device',
          credential: 'synthetic-credential',
          routes: ['https://host.deepseekbot.dev', 'http://127.0.0.1:3080'],
        },
      ],
      {
        hostId: 'host',
        kind: 'tool-approval',
        botSlug: 'bot',
        channelId: 'channel',
        messageId: 'message',
      },
      'approve',
      decide,
    ),
  ).toBe('failed');
  expect(decide).toHaveBeenCalledOnce();
});

it('names why the first handshake frame could not be sent', async () => {
  const closed = vi.fn();
  const socket = openNoiseSocket({
    origin: 'http://192.168.1.20:39101',
    hostId: 'host',
    encryption: {
      protocol: 'connect-noise-xk-v1',
      hostKey: Buffer.from(noisePublicKey(randomBytes(32))).toString('hex'),
      deviceKey: randomBytes(32).toString('hex'),
    },
    message: vi.fn(),
    closed,
    raw: {
      request: vi.fn(),
      openSocket(_url, events) {
        queueMicrotask(events.open);
        return {
          send() {
            throw new Error(
              'The operation couldn’t be completed. (channel-frame-invalid error 1.)',
            );
          },
          close: vi.fn(),
        };
      },
    },
  });
  await expect(socket.ready).rejects.toThrow('channel-handshake-failed:channel-frame-invalid');
  expect(closed).toHaveBeenCalledWith('channel-handshake-failed:channel-frame-invalid', true);
});

it('updates same-route admission on the next encrypted dial and never carries its header to a public route', async () => {
  const origin = 'https://private.example';
  const encryption = {
    protocol: 'connect-noise-xk-v1' as const,
    hostKey: '11'.repeat(32),
    deviceKey: '22'.repeat(32),
    privateRelay: { origin, token: '33'.repeat(32) },
  };
  const headers: (Record<string, string> | undefined)[] = [];
  const request = vi.fn(async () => ({
    status: 200,
    text: async () =>
      JSON.stringify({ type: 'server-response', result: { ok: true, value: { bots: [] } } }),
    bytes: async () => new Uint8Array(),
  }));
  const client = createHostClient({
    hostId: 'host',
    routes: [origin],
    credential: 'device.private',
    encryption,
    timeoutMs: 30,
    carrier: {
      request,
      openSocket(_url, events, value) {
        headers.push(value);
        queueMicrotask(() => events.closed('offline'));
        return { send() {}, close() {} };
      },
    },
  });
  try {
    await expect(client.call('list')).rejects.toThrow();
    expect(headers[0]?.['X-BotHarness-Admission']).toBe('33'.repeat(32));
    client.updateRoutes!([origin], {
      ...encryption,
      privateRelay: { origin, token: '44'.repeat(32) },
    });
    await expect(client.call('list')).rejects.toThrow();
    expect(headers.at(-1)?.['X-BotHarness-Admission']).toBe('44'.repeat(32));
    expect(request).not.toHaveBeenCalled();
    expect(() =>
      client.updateRoutes!([origin], { ...encryption, deviceKey: 'ff'.repeat(32) }),
    ).toThrow('host-key-mismatch');
    client.updateRoutes!(['https://public.example.ts.net'], {
      protocol: encryption.protocol,
      hostKey: encryption.hostKey,
      deviceKey: encryption.deviceKey,
    });
    expect(await client.testRoute!('https://public.example.ts.net')).toBe(true);
    expect(JSON.stringify(request.mock.calls)).not.toContain('44'.repeat(32));
    expect(JSON.stringify(request.mock.calls)).not.toContain('X-BotHarness-Admission');
  } finally {
    client.stop();
  }
});

it.each([
  ['answers', 'revoked'],
  ['drops the channel after the request', 'unconfirmed'],
  ['cannot take the request', 'unreachable'],
  ['refuses the channel', 'unreachable'],
] as const)('reports an unpair when the relay %s as %s', async (relay, outcome) => {
  const hostKey = randomBytes(32);
  let dials = 0;
  let admitted = false;
  const raw = {
    request: vi.fn(async () => {
      throw new Error('offline');
    }),
    openSocket(_url: string, events: import('@botharness/host-protocol/carrier').HostSocketEvents) {
      dials += 1;
      if (relay === 'refuses the channel' || dials > 1) {
        queueMicrotask(() => events.closed('http-403'));
        return { send: () => {}, close: () => {} };
      }
      const peer = new ConnectChannel({
        role: 'responder',
        hostId: 'host',
        staticKey: hostKey,
        ephemeralKey: randomBytes(32),
        hostKey: noisePublicKey(hostKey),
      });
      const reply = (value: unknown) => {
        for (const frame of peer.send(JSON.stringify(value)))
          queueMicrotask(() => events.message(frame));
      };
      queueMicrotask(events.open);
      return {
        send(wire: string) {
          if (admitted && relay === 'cannot take the request') throw new Error('not open');
          const result = peer.receive(wire);
          if (result.reply) queueMicrotask(() => events.message(result.reply!));
          if (!result.message) return;
          const value = JSON.parse(result.message);
          if (value.type === 'admit') {
            admitted = true;
            reply({ type: 'admitted' });
          } else if (value.type === 'request' && relay === 'answers')
            reply({
              type: 'response',
              id: value.id,
              status: 200,
              body: btoa(JSON.stringify({ revoked: true })),
            });
          else if (value.type === 'request') queueMicrotask(() => events.closed('closed'));
        },
        close: () => peer.close(),
      };
    },
  };
  const origin = 'https://relay.example.com';
  expect(
    await revokePairing({
      host: {
        hostId: 'host',
        hostName: 'Host',
        deviceId: 'device',
        credential: 'device.' + 'a'.repeat(64),
        routes: [origin],
        encryption: {
          protocol: 'connect-noise-xk-v1' as const,
          hostKey: Buffer.from(noisePublicKey(hostKey)).toString('hex'),
          deviceKey: randomBytes(32).toString('hex'),
          privateRelay: { origin, token: 'b'.repeat(64) },
        },
      },
      carrier: raw,
    }),
  ).toBe(outcome);
});
