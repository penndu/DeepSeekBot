import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHostClient } from '@botharness/host-client/client';
import { deviceRelayToken, PRIVATE_RELAY_V3 } from '@botharness/host-protocol/private-relay';

import { nativeCarrier } from '../src/host/native-carrier';
import { openWebSocket } from '../src/host/web-socket';

vi.mock('expo', () => ({ requireOptionalNativeModule: () => null }));
vi.mock('expo-crypto', () => ({ getRandomBytes: () => new Uint8Array(32) }));
vi.mock('expo/fetch', () => ({ fetch: vi.fn() }));
vi.mock('../src/host/app-version', () => ({ installedAppVersion: () => undefined }));
vi.mock('../src/host/noise-key-agreement', () => ({ noiseKeyAgreement: undefined }));
vi.mock('../src/host/native-lan-socket', () => ({
  localNetworkStatus: () => 'unknown',
  openLanSocket: vi.fn(),
}));

const constructed: unknown[][] = [];
class FakeSocket {
  constructor(...args: unknown[]) {
    constructed.push(args);
  }
}

afterEach(() => {
  constructed.length = 0;
  vi.unstubAllGlobals();
});

describe('phone sockets', () => {
  it('opens a socket with only its URL when there are no headers, as browsers require', () => {
    vi.stubGlobal('WebSocket', FakeSocket);
    openWebSocket('ws://127.0.0.1:4000/botharness-device/channel', {});
    expect(constructed).toEqual([['ws://127.0.0.1:4000/botharness-device/channel']]);
  });

  it('passes headers to the native socket when there are some', () => {
    vi.stubGlobal('WebSocket', FakeSocket);
    openWebSocket('wss://host.example/botharness-device/channel', { authorization: 'Device x' });
    expect(constructed).toEqual([
      [
        'wss://host.example/botharness-device/channel',
        undefined,
        { headers: { authorization: 'Device x' } },
      ],
    ]);
  });

  it.each([
    [403, 403, '{"code":"private-relay-admission-refused"}', 'refused', 'device-unknown'],
    [403, 404, '{"code":"private-route"}', 'unreachable', undefined],
    [403, 403, '<html>Forbidden</html>', 'unreachable', undefined],
    [403, 503, '{"code":"private-relay-computer-offline"}', 'unreachable', undefined],
    [503, undefined, '', 'unreachable', undefined],
  ])(
    'classifies an Android relay upgrade failure (%s, probe %s, %s)',
    async (upgrade, status, body, expected, code) => {
      class RefusedSocket {
        onerror?: (event: Event) => void;
        onclose?: (event: { reason: string }) => void;

        constructor() {
          queueMicrotask(() => {
            this.onerror?.(new Event('error'));
            this.onclose?.({ reason: `Expected HTTP 101 response but was '${upgrade}'` });
          });
        }

        close() {}
      }

      vi.stubGlobal('WebSocket', RefusedSocket);
      const origin = 'https://relay.example.com';
      const credential = `${'A'.repeat(22)}.${'B'.repeat(43)}`;
      const request = vi.fn(async () => ({ status: status ?? 500, text: async () => body }));
      const client = createHostClient({
        hostId: 'host',
        routes: [origin],
        credential,
        encryption: {
          protocol: 'connect-noise-xk-v1',
          hostKey: '11'.repeat(32),
          deviceKey: '22'.repeat(32),
          privateRelay: { origin, token: '33'.repeat(32), protocol: PRIVATE_RELAY_V3 },
        },
        carrier: { ...nativeCarrier(), request },
        backoff: () => 60_000,
      });
      client.start();
      try {
        await vi.waitFor(() =>
          expect(client.getSnapshot().connection).toMatchObject({
            status: expected,
            ...(code === undefined ? {} : { code }),
          }),
        );
        expect(client.getSnapshot().routes).toMatchObject([{ url: origin, status: expected }]);
        if (status === undefined) expect(request).not.toHaveBeenCalled();
        else {
          expect(request).toHaveBeenCalledExactlyOnceWith(
            `${origin}/botharness-device/channel?admission=1`,
            expect.objectContaining({
              method: 'GET',
              redirect: 'error',
              headers: { Authorization: `Bearer ${deviceRelayToken(origin, credential)}` },
            }),
          );
        }
      } finally {
        client.stop();
      }
    },
  );
});
