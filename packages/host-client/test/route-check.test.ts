import { expect, it, vi } from 'vitest';
import type { HostCarrier } from '@botharness/host-protocol/carrier';
import { createHostClient } from '../src/client';

const route = 'https://mac.tail.ts.net';

function clientWith(request: HostCarrier['request'], timeoutMs = 1_000) {
  return createHostClient({
    hostId: 'host',
    routes: [route],
    credential: 'a'.repeat(22) + '.' + 'b'.repeat(43),
    carrier: { request, openSocket: vi.fn() },
    backoff: () => 60_000,
    timeoutMs,
  });
}

it.each([
  [new Error('java.net.UnknownHostException: Unable to resolve host'), 'host-not-found'],
  [Object.assign(new Error('connect failed'), { code: 'ECONNREFUSED' }), 'refused'],
  [new Error('lan-unreachable:noroutetohostexception'), 'no-route'],
] as const)('settles a failed route test with the probe reason (%s)', async (error, reason) => {
  const client = clientWith(vi.fn(async () => Promise.reject(error)));
  expect(await client.testRoute!(route)).toBe(false);
  expect(client.getSnapshot().routes).toEqual([{ url: route, status: 'unreachable', reason }]);
});

it('settles a silent route as timed out instead of probing forever', async () => {
  const client = clientWith(
    vi.fn<HostCarrier['request']>(
      (_url, init) =>
        new Promise((_resolve, reject) =>
          init.signal?.addEventListener('abort', () => reject(new Error('Aborted'))),
        ),
    ),
    20,
  );
  expect(await client.testRoute!(route)).toBe(false);
  expect(client.getSnapshot().routes).toEqual([
    { url: route, status: 'unreachable', reason: 'timeout' },
  ]);
});

it('keeps an unexplained failure without a made-up reason', async () => {
  const client = clientWith(
    vi.fn(async () => Promise.reject(new TypeError('Network request failed'))),
  );
  expect(await client.testRoute!(route)).toBe(false);
  expect(client.getSnapshot().routes).toEqual([{ url: route, status: 'unreachable' }]);
});

it('reports an error answer from the Host as a Host error', async () => {
  const client = clientWith(
    vi.fn(async () => ({
      status: 502,
      contentType: 'text/plain',
      text: async () => 'bad gateway',
      bytes: async () => new Uint8Array(),
    })),
  );
  expect(await client.testRoute!(route)).toBe(false);
  expect(client.getSnapshot().routes).toEqual([
    { url: route, status: 'unreachable', reason: 'host-error' },
  ]);
});
