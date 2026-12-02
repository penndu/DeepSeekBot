import { createServer, request } from 'node:http';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { WebSocket } from 'ws';
import { expect, it, vi } from 'vitest';
import {
  createDeviceLan,
  lanPreferencePayload,
  parseLanPreference,
  type LanPreference,
} from '../src/devices/lan.js';
import { createEncryptedGateway } from '../src/devices/encrypted-gateway.js';
import { createDevicePairing } from '../src/devices/pairing.js';
import { createDevicesHttp } from '../src/devices/http.js';
import { noisePublicKey } from '@botharness/host-protocol/noise/xk';
import { attachOperationalModule, mountOperationalDatabase } from '../src/database/owner.js';
import { BOT_HARNESS_SCHEMA_PLAN } from '../src/database/schema-plan.js';
import { createTempRoot, trackTestOwner } from './helpers.js';
import { createDeviceGateway } from '../src/features/environments/gateway.js';
import { pairHost, revokePairing } from '@botharness/host-client/pairing';
import { encryptedCarrier } from '@botharness/host-client/encrypted-carrier';
import type { SavedHost } from '@botharness/host-client/hosts';
import type { HostCarrier } from '@botharness/host-protocol/carrier';

it('opens only after opt-in, never serves operator HTTP, persists its port and releases it on disable', async () => {
  let saved: LanPreference | undefined;
  let closed = 0;
  const log = vi.fn();
  const lan = createDeviceLan({
    log,
    read: async () => saved,
    write: async (preference) => {
      saved = preference;
    },
    gateway: () => ({
      upgrade: (_request, socket) => socket.destroy(),
      close: () => {
        closed++;
      },
    }),
    addresses: () => ['192.168.1.20'],
  });
  try {
    await lan.start();
    expect(lan.status()).toEqual({ state: 'off' });
    expect(lan.routes()).toEqual([]);
    const enabled = await lan.enable();
    expect(enabled.ok).toBe(true);
    const port = lan.status().port;
    expect(port).toBeGreaterThan(0);
    expect(saved).toEqual({ enabled: true, port });
    expect(lan.routes()).toEqual([
      { kind: 'lan', ready: true, url: `http://192.168.1.20:${port}` },
    ]);
    for (const path of ['/', '/api', '/botharness-device/pair', '/botharness-device/channel']) {
      const status = await new Promise<number | undefined>((resolve, reject) => {
        const req = request({ host: '127.0.0.1', port, path }, (res) => {
          res.resume();
          resolve(res.statusCode);
        });
        req.on('error', reject);
        req.end();
      });
      expect(status).toBe(404);
    }
    expect((await lan.disable()).ok).toBe(true);
    expect(saved).toEqual({ enabled: false, port });
    expect(closed).toBe(1);
    expect(lan.routes()).toEqual([]);
    expect(log.mock.calls.map(([event]) => event)).toEqual([
      { initiator: 'startup', phase: 'restore', durationMs: expect.any(Number) },
      { initiator: 'operator', phase: 'enable', durationMs: expect.any(Number) },
      { initiator: 'operator', phase: 'disable', durationMs: expect.any(Number) },
    ]);
  } finally {
    await lan.close();
  }
});

it.each([undefined, 'http://127.0.0.1:4100', 'https://desktop.example.ts.net', 'dsh-app://app'])(
  'pairs a LAN offer from %s with exact key approval, encrypted Feed and revocation',
  async (origin) => {
    const owner = trackTestOwner(
      mountOperationalDatabase({
        dshHome: createTempRoot('lan-pair-'),
        schemaPlan: BOT_HARNESS_SCHEMA_PLAN,
      }),
    );
    const pairing = createDevicePairing({
      database: attachOperationalModule(owner, 'device-pairing'),
      hostName: 'LAN Host',
    });
    const key = randomBytes(32);
    const gateway = createDeviceGateway({ pairing, port: () => 0, authenticatedUrl: (url) => url });
    const upstream = createServer((req, res) => {
      if (req.url === '/botharness-device/unpair') {
        void gateway.handle(req, res);
        return;
      }
      expect(req.url).toBe('/botharness-device/api/botharness/list');
      expect(pairing.admit(req.headers.authorization).ok).toBe(true);
      res.end('private-host-feed');
    });
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    let preference: LanPreference | undefined;
    const lan = createDeviceLan({
      read: async () => preference,
      write: async (next) => {
        preference = next;
      },
      addresses: () => ['192.168.1.21', '192.168.1.20'],
      gateway: () =>
        createEncryptedGateway({
          pairing,
          key: async () => Uint8Array.from(key),
          port: () => (upstream.address() as AddressInfo).port,
          route: 'lan',
        }),
    });
    const http = createDevicesHttp({
      pairing,
      lan,
      encryption: async () => ({
        protocol: 'connect-noise-xk-v1',
        noise: 'Noise_XK_25519_ChaChaPoly_SHA256',
        required: true,
        publicKey: Buffer.from(noisePublicKey(key)).toString('hex'),
        fingerprint: 'test',
        state: 'disconnected',
      }),
      routes: async () => ({ routes: lan.routes(), tailscale: 'missing', serveCommand: '' }),
    });
    const wire: string[] = [];
    let saved: SavedHost | undefined;
    let carrier: HostCarrier | undefined;
    let activeSocket: WebSocket | undefined;
    const post = (path: string, body: object) =>
      http(
        new Request(`http://localhost/api/botharness/devices/${path}`, {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      );
    try {
      expect((await post('lan', { action: 'enable' })).status).toBe(400);
      expect(lan.status().state).toBe('off');
      expect((await post('lan', { action: 'enable', confirm: true })).status).toBe(200);
      const raw: HostCarrier = {
        request: async () => {
          throw new Error('plaintext forbidden');
        },
        openSocket: (url, events, headers) => {
          expect(headers).toBeUndefined();
          if (url.startsWith('ws://192.168.1.21:')) {
            queueMicrotask(() => events.closed('channel-send-failed'));
            return { send: () => {}, close: () => {} };
          }
          const ws = new WebSocket(
            `ws://127.0.0.1:${lan.status().port}/botharness-device/channel`,
            origin ? { origin } : {},
          );
          activeSocket = ws;
          ws.on('open', events.open);
          ws.on('message', (data) => {
            wire.push(data.toString());
            events.message(data.toString());
          });
          ws.on('close', () => events.closed('closed'));
          ws.on('error', () => events.closed('error'));
          return {
            send: (text) => {
              wire.push(text);
              ws.send(text);
            },
            close: () => ws.terminate(),
          };
        },
      };
      const offer = await (await post('offer', {})).json();
      expect(offer.reachable).toBe(true);
      const result = await pairHost({
        text: offer.link,
        method: 'qr',
        deviceName: 'Test phone',
        carrier: raw,
        telemetry: { pairing: () => ({ finish: () => {} }) },
        onPending: () => {
          const pending = pairing.pendingKeys()[0]!;
          expect(pairing.approveKey(pending.receipt, 'ff'.repeat(32))).toBe(false);
          expect(pairing.approveKey(pending.receipt, pending.publicKey)).toBe(true);
        },
        save: async (host) => {
          saved = host;
        },
      });
      expect(result).toEqual({ ok: true });
      expect(saved?.routes[0]).toContain('192.168.1.20');
      expect(saved?.encryption).toBeDefined();
      carrier = encryptedCarrier({ raw, ...saved! });
      const read = () =>
        carrier!.request(`${saved!.routes[0]}/botharness-device/api/botharness/list`, {
          method: 'POST',
          body: 'private-phone-input',
          signal: new AbortController().signal,
        });
      expect(await (await read()).text()).toBe('private-host-feed');
      expect(wire.join('')).not.toContain('private-host-feed');
      expect(wire.join('')).not.toContain('private-phone-input');
      expect(wire.join('')).not.toContain(saved!.credential);
      const port = lan.status().port;
      const disconnected = once(activeSocket!, 'close');
      expect((await post('lan', { action: 'disable' })).status).toBe(200);
      await disconnected;
      expect(pairing.admit(`Device ${saved!.credential}`).ok).toBe(true);
      expect((await post('lan', { action: 'enable', confirm: true })).status).toBe(200);
      expect(lan.status().port).toBe(port);
      expect(await (await read()).text()).toBe('private-host-feed');
      const unavailable: HostCarrier = {
        request: raw.request,
        openSocket: (_url, events) => {
          queueMicrotask(() => events.closed('channel-send-failed'));
          return { send: () => {}, close: () => {} };
        },
      };
      expect(await revokePairing({ host: saved!, carrier: unavailable, timeoutMs: 1000 })).toBe(
        'unreachable',
      );
      expect(pairing.admit(`Device ${saved!.credential}`).ok).toBe(true);
      expect(
        await revokePairing({
          host: { ...saved!, routes: [...saved!.routes].reverse() },
          carrier: raw,
          timeoutMs: 1000,
        }),
      ).toBe('revoked');
      expect(
        pairing.list().find((device) => device.id === saved!.deviceId)?.revokedAt,
      ).toBeDefined();
      await expect(read()).rejects.toThrow();
      await post('lan', { action: 'disable' });
      expect(lan.status()).toEqual({ state: 'off' });
    } finally {
      carrier?.close?.();
      await lan.close();
      await new Promise<void>((resolve) => upstream.close(() => resolve()));
    }
  },
);

it('refuses unrelated browser origins and ambient credentials before the encrypted gateway', async () => {
  const upgrade = vi.fn((_request, socket) => socket.destroy());
  const lan = createDeviceLan({
    read: async () => undefined,
    write: async () => {},
    gateway: () => ({ upgrade, close: () => {} }),
  });
  try {
    await lan.enable();
    for (const headers of [
      { origin: 'https://unrelated.example' },
      { origin: 'null' },
      { origin: 'dsh-app://other' },
      { origin: 'http://127.0.0.1:4100/path' },
      { origin: 'http://127.0.0.1:4100', cookie: 'operator=test' },
      { origin: 'http://127.0.0.1:4100', authorization: 'Bearer test' },
    ]) {
      await new Promise<void>((resolve, reject) => {
        const socket = new WebSocket(
          `ws://127.0.0.1:${lan.status().port}/botharness-device/channel`,
          { headers },
        );
        socket.once('error', () => resolve());
        socket.once('open', () => {
          socket.close();
          reject(new Error('Forbidden upgrade accepted'));
        });
      });
    }
    expect(upgrade).not.toHaveBeenCalled();
  } finally {
    await lan.close();
  }
});

it('reuses one port across three off/on cycles and restores the enabled or disabled preference on restart', async () => {
  let saved: LanPreference | undefined;
  const options = {
    read: async () => saved,
    write: async (preference: LanPreference) => {
      saved = preference;
    },
    gateway: () => ({ upgrade: () => {}, close: () => {} }),
  };
  const first = createDeviceLan(options);
  const second = createDeviceLan(options);
  const third = createDeviceLan(options);
  try {
    await first.enable();
    const port = first.status().port;
    expect(port).toBeGreaterThan(0);
    for (let cycle = 0; cycle < 3; cycle++) {
      expect(await first.disable()).toEqual({ ok: true, status: { state: 'off' } });
      expect(saved).toEqual({ enabled: false, port });
      expect(await first.enable()).toEqual({ ok: true, status: { state: 'listening', port } });
    }
    await first.close();
    await second.start();
    expect(second.status()).toEqual({ state: 'listening', port });
    await second.disable();
    await second.close();
    expect(await third.start()).toEqual({ ok: true, status: { state: 'off' } });
    expect(third.routes()).toEqual([]);
    expect(await third.enable()).toEqual({ ok: true, status: { state: 'listening', port } });
    await third.disable();
    const log = vi.fn();
    const failed = createDeviceLan({
      ...options,
      log,
      write: async () => {
        throw new Error('disk');
      },
    });
    try {
      expect(await failed.enable()).toEqual({ ok: false, code: 'lan-storage-unavailable' });
      expect(failed.status().state).toBe('off');
      expect(saved).toEqual({ enabled: false, port });
      expect(log).toHaveBeenCalledWith({
        initiator: 'operator',
        phase: 'enable',
        durationMs: expect.any(Number),
        refusal: 'lan-storage-unavailable',
      });
    } finally {
      await failed.close();
    }
  } finally {
    await first.close();
    await second.close();
    await third.close();
  }
});

it('keeps a busy saved port unless the owner explicitly allows a different one', async () => {
  const blocker = createServer();
  await new Promise<void>((resolve) => blocker.listen(0, '0.0.0.0', resolve));
  const port = (blocker.address() as AddressInfo).port;
  let saved: LanPreference = { enabled: false, port };
  const lan = createDeviceLan({
    read: async () => saved,
    write: async (preference) => {
      saved = preference;
    },
    gateway: () => ({ upgrade: () => {}, close: () => {} }),
  });
  try {
    expect(await lan.enable()).toEqual({ ok: false, code: 'lan-port-in-use' });
    expect(lan.routes()).toEqual([]);
    expect(saved).toEqual({ enabled: false, port });
    const result = await lan.enable({ allowNewPort: true });
    expect(result).toMatchObject({ ok: true, status: { state: 'listening' } });
    expect(saved).toEqual({ enabled: true, port: lan.status().port });
    expect(saved.port).not.toBe(port);
    await lan.disable();
    expect(saved).toEqual({ enabled: false, port: result.ok && result.status.port });
  } finally {
    await lan.close();
    await new Promise<void>((resolve) => blocker.close(() => resolve()));
  }
});

it('retries the original port after it becomes free and preserves it on other startup failures', async () => {
  const blocker = createServer();
  await new Promise<void>((resolve) => blocker.listen(0, '0.0.0.0', resolve));
  const port = (blocker.address() as AddressInfo).port;
  let saved: LanPreference = { enabled: true, port };
  const start = vi.fn(async (): Promise<void> => {
    throw Object.assign(new Error('collaboration unavailable'), { code: 'EADDRINUSE' });
  });
  const lan = createDeviceLan({
    read: async () => saved,
    write: async (preference) => {
      saved = preference;
    },
    gateway: () => ({ upgrade: () => {}, close: () => {} }),
    collaboration: () => ({ start, handle: async () => {}, close: () => {} }),
  });
  try {
    expect(await lan.start()).toEqual({ ok: false, code: 'lan-port-in-use' });
    await lan.disable();
    expect(saved).toEqual({ enabled: false, port });
    await new Promise<void>((resolve) => blocker.close(() => resolve()));
    expect(await lan.enable({ allowNewPort: true })).toEqual({
      ok: false,
      code: 'lan-listen-failed',
    });
    expect(start).toHaveBeenCalledExactlyOnceWith(port);
    expect(saved).toEqual({ enabled: false, port });
    start.mockResolvedValueOnce(undefined);
    expect(await lan.enable()).toEqual({ ok: true, status: { state: 'listening', port } });
  } finally {
    await lan.close();
    if (blocker.listening) await new Promise<void>((resolve) => blocker.close(() => resolve()));
  }
});

it('reads legacy payloads and only writes port for a preference that legacy Hosts may enable', () => {
  const port = 2942;
  expect(parseLanPreference(undefined)).toBeUndefined();
  expect(parseLanPreference({ port })).toEqual({ enabled: true, port });
  expect(lanPreferencePayload({ enabled: true, port })).toEqual({ port });
  const off = lanPreferencePayload({ enabled: false, port });
  expect(off).toEqual({ lastPort: port });
  expect(off).not.toHaveProperty('port');
  expect(parseLanPreference(off)).toEqual({ enabled: false, port });
});
