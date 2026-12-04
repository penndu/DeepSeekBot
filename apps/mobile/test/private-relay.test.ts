import { describe, expect, it, vi } from 'vitest';
import { checkRoute } from '@botharness/host-protocol/route';
import {
  parseEncryption,
  parseSavedHost,
  parsePrivateAdmission,
} from '@botharness/host-client/hosts';
import { parsePairingLink, pairingLinkMode, redeemPairing } from '@botharness/host-client/pairing';
import { encryptedCarrier } from '@botharness/host-client/encrypted-carrier';
import { learnedRoutes } from '@botharness/host-client/learned-routes';
import { createHash, createHmac } from 'node:crypto';
import { deviceRelayToken, PRIVATE_RELAY_V3 } from '@botharness/host-protocol/private-relay';
import { pairingDiagnostics } from '@botharness/host-protocol/pairing-detail';
import type { HostCarrier } from '@botharness/host-protocol/carrier';

const admission = { origin: 'https://relay.example.com', token: 'ab'.repeat(32) };
const encryption = {
  protocol: 'connect-noise-xk-v1' as const,
  hostKey: 'cd'.repeat(32),
  deviceKey: 'ef'.repeat(32),
  privateRelay: admission,
};
describe('private relay trust boundary', () => {
  it.each([
    ['Received bad response code from server: 403.', 'private-relay-admission-refused'],
    ["Expected HTTP 101 response but was '429 Too Many Requests'", 'private-relay-channel-limit'],
    ['Received bad response code from server: 503.', 'private-relay-computer-offline'],
  ])('maps a private upgrade refusal on pairing and reconnect: %s', async (reason, code) => {
    const openSocket = vi.fn<HostCarrier['openSocket']>((_url, events) => {
      queueMicrotask(() => events.closed(reason));
      return { send: vi.fn(), close: vi.fn() };
    });
    const carrier = { request: vi.fn(), openSocket, transportFailure: vi.fn() };
    const result = await redeemPairing({
      carrier,
      deviceName: 'Phone',
      confirmFingerprint: async () => true,
      payload: {
        host: { id: 'host', name: 'Home' },
        routes: [admission.origin],
        offer: 'offer',
        expiresAt: '2099-01-01',
        encryption: {
          protocol: encryption.protocol,
          publicKey: encryption.hostKey,
          privateRelay: admission,
        },
      },
    });
    expect(result).toMatchObject({ ok: false, code });
    expect(carrier.transportFailure).not.toHaveBeenCalled();
    openSocket.mockClear();
    const reconnect = encryptedCarrier({
      raw: carrier,
      hostId: 'host',
      credential: `${'A'.repeat(22)}.${'b'.repeat(43)}`,
      encryption,
    });
    await expect(
      reconnect.request(admission.origin + '/botharness-device/api/botharness/devices', {
        method: 'GET',
        signal: AbortSignal.timeout(1000),
      }),
    ).rejects.toThrow(code);
    expect(openSocket).toHaveBeenNthCalledWith(
      1,
      expect.any(String),
      expect.anything(),
      expect.objectContaining({ Authorization: 'Bearer ' + admission.token }),
    );
    if (code === 'private-relay-admission-refused') {
      const token = deviceRelayToken(admission.origin, `${'A'.repeat(22)}.${'b'.repeat(43)}`);
      expect(openSocket).toHaveBeenNthCalledWith(
        2,
        expect.any(String),
        expect.anything(),
        expect.objectContaining({ Authorization: 'Bearer ' + token }),
      );
    }
    expect(openSocket).toHaveBeenCalledTimes(code === 'private-relay-admission-refused' ? 2 : 1);
    reconnect.close?.();
  });
  it('derives different relay credentials from existing saved pairings without another scan', () => {
    const id = 'A'.repeat(22);
    const secret = 'z'.repeat(42) + 'A';
    const credential = id + '.' + secret;
    const expected = createHmac('sha256', createHash('sha256').update(secret).digest())
      .update(JSON.stringify([PRIVATE_RELAY_V3, admission.origin, id]))
      .digest('hex');
    expect(deviceRelayToken(admission.origin, credential)).toBe(expected);
    expect(deviceRelayToken(admission.origin, 'B'.repeat(22) + '.' + secret)).not.toBe(expected);
    expect(deviceRelayToken('https://other.example', credential)).not.toBe(expected);
    expect(
      parseEncryption({
        ...encryption,
        privateRelay: { ...admission, protocol: PRIVATE_RELAY_V3 },
      })?.privateRelay,
    ).toEqual({ ...admission, protocol: PRIVATE_RELAY_V3 });
  });
  it.each([
    ["Expected HTTP 101 response but was '403 Forbidden'", true, 'private-relay-admission-refused'],
    ['Received bad response code from server: 403.', true, 'private-relay-admission-refused'],
    ['Received bad response code from server: 401.', true, 'private-relay-admission-refused'],
    ['Connection refused', true, 'private-relay-unreachable'],
    ["Expected HTTP 101 response but was '403 Forbidden'", false, 'unreachable'],
  ])(
    'reports a native WebSocket failure %s (private route: %s)',
    async (reason, privateRoute, code) => {
      const transportFailure = vi.fn(async () => 'socket-error');
      const raw: HostCarrier = {
        randomBytes: () => new Uint8Array(32).fill(1),
        request: vi.fn(),
        transportFailure,
        openSocket: (_url, events) => {
          queueMicrotask(() => events.closed(reason));
          return { send: vi.fn(), close: vi.fn() };
        },
      };
      const result = await redeemPairing({
        carrier: raw,
        deviceName: 'Phone',
        confirmFingerprint: async () => true,
        payload: {
          host: { id: 'host', name: 'Home' },
          offer: 'offer',
          expiresAt: '2099-01-01',
          routes: [privateRoute ? admission.origin : 'https://computer.example.ts.net'],
          encryption: {
            protocol: encryption.protocol,
            publicKey: encryption.hostKey,
            ...(privateRoute ? { privateRelay: admission } : {}),
          },
        },
      });
      expect(result).toMatchObject({ ok: false, code });
      if (code !== 'private-relay-admission-refused' || result.ok) return;
      expect(transportFailure).not.toHaveBeenCalled();
      expect(pairingDiagnostics({ ...result, method: 'qr', platform: 'android' })).toContain(
        `reason: private-relay-admission-refused\ndetail: relay:private-relay-admission-refused:http-${reason.includes('401') ? 401 : 403}`,
      );
    },
  );

  it('persists two explicitly admitted private origins without learning a third route', () => {
    const second = 'https://second.example.com';
    const privateRelay = { ...admission, additionalOrigins: [second] };
    const host = {
      hostId: 'host',
      hostName: 'Home',
      deviceId: 'phone',
      credential: 'credential',
      encryption: { ...encryption, privateRelay },
      routes: [admission.origin, second],
    };
    expect(parseSavedHost(JSON.parse(JSON.stringify(host)))).toEqual(host);
    expect(checkRoute(second, privateRelay).ok).toBe(true);
    expect(checkRoute('https://third.example.com', privateRelay).ok).toBe(false);
    expect(
      parseSavedHost({ ...host, routes: [...host.routes, 'https://third.example.com'] }),
    ).toEqual(host);
    expect(parseSavedHost({ ...host, routes: [second, second] })).toEqual({
      ...host,
      routes: [second],
    });
    expect(
      learnedRoutes(host, {
        host: { id: 'host' },
        connect: { encryption: { publicKey: encryption.hostKey } },
        routes: { routes: [{ url: 'https://fallback.deepseekbot.dev', ready: true }] },
      }),
    ).toEqual(host.routes);
  });
  it.each([
    ['https://second.example.com', 'https://third.example.com'],
    [admission.origin],
    ['http://second.example.com'],
    ['https://second.example.com/path'],
    ['https://user:password@second.example.com'],
    ['https://fallback.deepseekbot.dev'],
  ])('refuses malformed or overbroad additional origins: %j', (...additionalOrigins) => {
    const privateRelay = { ...admission, additionalOrigins };
    expect(parsePrivateAdmission(privateRelay)).toBeUndefined();
    expect(
      parseSavedHost({
        hostId: 'host',
        hostName: 'Home',
        deviceId: 'phone',
        credential: 'credential',
        encryption: { ...encryption, privateRelay },
        routes: [admission.origin],
      }),
    ).toBeUndefined();
  });
  it('drops an unsupported official fallback from a private pairing', () => {
    expect(
      parseSavedHost({
        hostId: 'host',
        hostName: 'Home',
        deviceId: 'phone',
        credential: 'credential',
        encryption,
        routes: [admission.origin, 'https://fallback.deepseekbot.dev'],
      }),
    ).toMatchObject({ routes: [admission.origin], encryption });
  });
  it('admits only the explicit paired endpoint and preserves it through secure persistence', () => {
    expect(checkRoute(admission.origin).ok).toBe(false);
    expect(checkRoute(admission.origin, admission.origin).ok).toBe(true);
    expect(checkRoute('https://other.example', admission.origin).ok).toBe(false);
    expect(checkRoute(admission.origin + '/unexpected', admission.origin).ok).toBe(false);
    expect(parseEncryption(JSON.parse(JSON.stringify(encryption)))).toEqual(encryption);
  });
  it('parses a private QR only with valid relay admission and Host identity', () => {
    const payload = {
      v: 1,
      host: { id: 'host', name: 'Home' },
      routes: [admission.origin],
      offer: 'offer',
      expiresAt: '2099-01-01',
      encryption: {
        protocol: encryption.protocol,
        publicKey: encryption.hostKey,
        privateRelay: admission,
      },
    };
    const link = (value: unknown) =>
      'deepseekbot://pair?p=' + Buffer.from(JSON.stringify(value)).toString('base64url');
    const valid = parsePairingLink(link(payload));
    expect(pairingLinkMode(new URL(link(payload)).searchParams.get('p')!)).toBe('private');
    expect(valid.ok && valid.payload.encryption?.privateRelay).toEqual(admission);
    expect(
      parsePairingLink(
        link({
          ...payload,
          encryption: { ...payload.encryption, privateRelay: { ...admission, token: 'bad' } },
        }),
      ),
    ).toMatchObject({ ok: false, code: 'no-route' });
  });
  it('does not send secrets or contact a different endpoint', async () => {
    const raw = { request: vi.fn(), openSocket: vi.fn() };
    const carrier = encryptedCarrier({
      raw,
      hostId: 'host',
      credential: 'device-secret',
      encryption,
    });
    await expect(
      carrier.request('https://other.example/botharness-device/api/botharness/devices', {
        method: 'GET',
        signal: new AbortController().signal,
      }),
    ).rejects.toMatchObject({ code: 'route-invalid' });
    expect(raw.request).not.toHaveBeenCalled();
    expect(raw.openSocket).not.toHaveBeenCalled();
    carrier.close?.();
  });
  it('requires Host fingerprint approval before opening a private connection', async () => {
    const raw = { request: vi.fn(), openSocket: vi.fn() };
    const result = await redeemPairing({
      carrier: raw,
      deviceName: 'Phone',
      confirmFingerprint: async () => false,
      payload: {
        host: { id: 'host', name: 'Home' },
        offer: 'offer',
        expiresAt: '2099-01-01',
        routes: [admission.origin],
        encryption: {
          protocol: encryption.protocol,
          publicKey: encryption.hostKey,
          privateRelay: admission,
        },
      },
    });
    expect(result).toMatchObject({ ok: false, code: 'host-key-confirmation-required' });
    expect(raw.openSocket).not.toHaveBeenCalled();
  });
  it('never learns an official fallback from a private Host snapshot', () => {
    const routes = [admission.origin];
    expect(
      learnedRoutes(
        { hostId: 'host', routes, encryption },
        {
          host: { id: 'host' },
          connect: { encryption: { publicKey: encryption.hostKey } },
          routes: { routes: [{ url: 'https://fallback.deepseekbot.dev', ready: true }] },
        },
      ),
    ).toEqual(routes);
  });
});
