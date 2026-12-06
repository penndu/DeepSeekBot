import { expect, it, vi } from 'vitest';
import { createHostRequests } from '@botharness/host-client/client-requests';
import { relayPhoneFixture } from './relay-load-fixture.js';

const mapping = vi.hoisted((): { relay: string } => ({ relay: '' }));
vi.mock('ws', async (original) => {
  const actual = await original<typeof import('ws')>();
  return {
    ...actual,
    WebSocket: class extends actual.WebSocket {
      constructor(url: string | URL, options?: import('ws').ClientOptions) {
        super(String(url).replace('wss://relay.example.com', mapping.relay), options);
      }
    },
  };
});

it('keeps the Host relay link for other requests after one oversized answer', async () => {
  const realFetch = globalThis.fetch;
  const fixture = await relayPhoneFixture({
    phoneLink: { bytesPerSecond: 4_000_000, latencyMs: 5 },
    mapRelay: (url) => (mapping.relay = url),
    stubFetch: (map) =>
      vi.stubGlobal('fetch', (url: string, init: RequestInit) => realFetch(map(url), init)),
    handler: (request, body, response) => {
      const call = JSON.parse(body) as { rpcId: string };
      const big = request.url?.endsWith('/memorySnapshot') === true;
      response.setHeader('content-type', 'application/json');
      response.end(
        JSON.stringify({
          type: 'server-response',
          rpcId: call.rpcId,
          result: { ok: true, value: big ? { files: 'x'.repeat(1_900_000) } : { pong: true } },
        }),
      );
    },
  });
  const requests = () => {
    const carrier = fixture.dial();
    return createHostRequests(
      { routes: [fixture.origin], credential: 'test', carrier },
      carrier,
      {},
      { 'content-type': 'application/json' },
      20_000,
      { route: fixture.origin },
    );
  };
  try {
    await requests()
      .call('memorySnapshot')
      .catch(() => undefined);
    await expect(requests().call('ping')).resolves.toEqual({ pong: true });
    expect(fixture.events).not.toContain('private-relay-unreachable');
  } finally {
    await fixture.close();
    vi.unstubAllGlobals();
  }
}, 60_000);
