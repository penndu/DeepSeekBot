import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHostClient } from '@botharness/host-client/client';
import { PRIVATE_RELAY_V3 } from '@botharness/host-protocol/private-relay';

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

  it('reports a saved v3 device as revoked when Android supplies its 403 on close', async () => {
    class RefusedSocket {
      onerror?: (event: Event) => void;
      onclose?: (event: { reason: string }) => void;

      constructor() {
        queueMicrotask(() => {
          this.onerror?.(new Event('error'));
          this.onclose?.({ reason: "Expected HTTP 101 response but was '403 Forbidden'" });
        });
      }

      close() {}
    }

    vi.stubGlobal('WebSocket', RefusedSocket);
    const origin = 'https://relay.example.com';
    const client = createHostClient({
      hostId: 'host',
      routes: [origin],
      credential: `${'A'.repeat(22)}.${'B'.repeat(43)}`,
      encryption: {
        protocol: 'connect-noise-xk-v1',
        hostKey: '11'.repeat(32),
        deviceKey: '22'.repeat(32),
        privateRelay: { origin, token: '33'.repeat(32), protocol: PRIVATE_RELAY_V3 },
      },
      carrier: nativeCarrier(),
      backoff: () => 60_000,
    });
    client.start();
    try {
      await vi.waitFor(() =>
        expect(client.getSnapshot().connection).toMatchObject({
          status: 'refused',
          code: 'device-revoked',
        }),
      );
      expect(await client.testRoute!(origin)).toBe(false);
      expect(client.getSnapshot().routes).toEqual([{ url: origin, status: 'refused' }]);
    } finally {
      client.stop();
    }
  });
});
