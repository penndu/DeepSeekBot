import { Agent, createServer, request as httpRequest } from 'node:http';
import { once } from 'node:events';
import { afterEach, describe, it, expect, vi } from 'vitest';
import {
  APPEARANCE_CONTROL_PATH,
  createAppearanceControl,
  type AppearanceAuthority,
} from '../src/appearance/control.js';
const request = (body: unknown) =>
  new Request('http://localhost/api/botharness/appearance-control', {
    method: 'POST',
    body: JSON.stringify(body),
  });
function createTestHost() {
  const controller = new AbortController();
  const authority = {
    key: 'owner',
    signal: controller.signal,
    isCurrent: () => !controller.signal.aborted,
  };
  const control = createAppearanceControl();
  return {
    dispose: control.dispose,
    fetch: (req: Request, caller: AppearanceAuthority = authority) => control.fetch(req, caller),
  };
}

afterEach(() => vi.useRealTimers());
describe('explicit Client appearance delivery', () => {
  it('forwards notification choices only to the named Client without persisting them', async () => {
    const host = createTestHost();
    const lease = await (
      await host.fetch(request({ action: 'register', hold: false, platform: 'web' }))
    ).json();
    const notifications = { hostId: 'remote', patch: { enabled: false } };
    const response = host.fetch(
      request({
        action: 'request',
        clientId: lease.clientId,
        notifications,
        expectedRevision: 'before',
      }),
    );
    const { command } = await (await host.fetch(request({ action: 'poll', ...lease }))).json();
    expect(command).toMatchObject({ notifications, expectedRevision: 'before' });
    await host.fetch(
      request({
        action: 'reply',
        ...lease,
        requestId: command.id,
        result: { error: { code: 'notification-revision-stale' } },
      }),
    );
    expect((await response).status).toBe(409);
    host.dispose();
  });
  it('delivers only to the selected leased Client, relays storage refusal, and drops targets on disposal', async () => {
    const host = createTestHost();
    const a = await (
      await host.fetch(request({ action: 'register', hold: false, platform: 'web' }))
    ).json();
    const b = await (
      await host.fetch(request({ action: 'register', hold: false, platform: 'desktop' }))
    ).json();
    const result = host.fetch(
      request({
        action: 'request',
        clientId: a.clientId,
        patch: { preference: 'dark' },
        expectedRevision: 'initial',
      }),
    );
    const { command } = await (await host.fetch(request({ action: 'poll', ...a }))).json();
    expect(command.patch).toEqual({ preference: 'dark' });
    await host.fetch(
      request({
        action: 'reply',
        ...a,
        requestId: command.id,
        result: { error: { code: 'appearance-storage-unavailable' } },
      }),
    );
    expect((await result).status).toBe(409);
    expect(await (await host.fetch(request({ action: 'poll', ...b }))).json()).toEqual({
      command: null,
    });
    host.dispose();
    expect(await (await host.fetch(new Request('http://localhost'))).json()).toEqual({
      clients: [],
    });
  });
  it('refuses missing, stale, unavailable and wrong-token targets', async () => {
    const host = createTestHost();
    expect((await host.fetch(request({ action: 'request' }))).status).toBe(400);
    expect((await host.fetch(request({ action: 'request', clientId: 'old' }))).status).toBe(404);
    const a = await (await host.fetch(request({ action: 'register', platform: 'web' }))).json();
    expect((await host.fetch(request({ action: 'request', clientId: a.clientId }))).status).toBe(
      409,
    );
    expect((await host.fetch(request({ action: 'poll', ...a, token: 'wrong' }))).status).toBe(403);
    expect(
      (
        await host.fetch(
          request({ action: 'request', clientId: a.clientId, patch: { preference: 'dark' } }),
        )
      ).status,
    ).toBe(400);
    host.dispose();
  });
  it('expires unacknowledged commands and rejects late replies without replaying', async () => {
    vi.useFakeTimers();
    const host = createTestHost();
    const a = await (
      await host.fetch(request({ action: 'register', hold: false, platform: 'web' }))
    ).json();
    const result = host.fetch(request({ action: 'request', clientId: a.clientId }));
    const { command } = await (await host.fetch(request({ action: 'poll', ...a }))).json();
    expect(await (await host.fetch(request({ action: 'poll', ...a }))).json()).toEqual({
      command: null,
    });
    await vi.advanceTimersByTimeAsync(8001);
    expect((await (await result).json()).error.code).toBe('appearance-client-timeout');
    expect(
      (
        await host.fetch(
          request({ action: 'reply', ...a, requestId: command.id, result: { snapshot: {} } }),
        )
      ).status,
    ).toBe(409);
    await vi.advanceTimersByTimeAsync(30000);
    expect(await (await host.fetch(new Request('http://localhost'))).json()).toEqual({
      clients: [],
    });
    host.dispose();
  });
  it('transports one bounded media chunk only to its explicit Client and refuses mixed or oversized writes', async () => {
    const host = createTestHost();
    const client = await (
      await host.fetch(request({ action: 'register', hold: false, platform: 'web' }))
    ).json();
    const wallpaper = { action: 'append', uploadId: 'upload', offset: 0, data: 'A'.repeat(262144) };
    for (const body of [
      {
        action: 'request',
        clientId: client.clientId,
        wallpaper: { ...wallpaper, data: 'A'.repeat(280000) },
      },
      {
        action: 'request',
        clientId: client.clientId,
        wallpaper: { action: 'remove' },
        patch: { preference: 'dark' },
        expectedRevision: 'empty',
      },
      {
        action: 'request',
        clientId: client.clientId,
        patch: { invalid: 'A'.repeat(5000) },
        expectedRevision: 'empty',
      },
    ])
      expect((await host.fetch(request(body))).status).toBe(400);
    const result = host.fetch(
      request({
        action: 'request',
        clientId: client.clientId,
        wallpaper,
        expectedRevision: 'empty',
      }),
    );
    const { command } = await (await host.fetch(request({ action: 'poll', ...client }))).json();
    expect(command.wallpaper).toEqual(wallpaper);
    expect(command.expectedRevision).toBe('empty');
    await host.fetch(
      request({ action: 'reply', ...client, requestId: command.id, result: { offset: 196608 } }),
    );
    expect(await (await result).json()).toEqual({ offset: 196608 });
    host.dispose();
  });
  it('returns empty polls promptly across independent Clients', async () => {
    const host = createTestHost();
    const clients = await Promise.all(
      Array.from({ length: 10 }, async () =>
        (await host.fetch(request({ action: 'register', hold: false, platform: 'web' }))).json(),
      ),
    );
    const responses = await Promise.all(
      clients.map(async (client) =>
        (await host.fetch(request({ action: 'poll', ...client }))).json(),
      ),
    );
    expect(responses).toEqual(clients.map(() => ({ command: null })));
    host.dispose();
  });

  it('keeps HTTP requests responsive with three tabs in a six-connection pool', async () => {
    const host = createTestHost();
    const agent = new Agent({ keepAlive: true, maxSockets: 6 });
    const server = createServer((incoming, outgoing) => {
      if (incoming.url === '/plugins/events') {
        outgoing.writeHead(200, { 'content-type': 'text/event-stream' });
        outgoing.flushHeaders();
      } else if (incoming.method === 'POST') {
        const chunks: Buffer[] = [];
        incoming.on('data', (chunk: Buffer) => chunks.push(chunk));
        incoming.on('end', () => {
          void host
            .fetch(request(JSON.parse(Buffer.concat(chunks).toString())))
            .then(async (result) => {
              outgoing.writeHead(result.status);
              outgoing.end(await result.text());
            });
        });
      } else outgoing.end('ok');
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    try {
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('Expected a loopback listener');
      const send = (path: string, body?: unknown) =>
        new Promise<string>((resolve, reject) => {
          const outgoing = httpRequest(
            {
              host: address.address,
              port: address.port,
              path,
              agent,
              method: body === undefined ? 'GET' : 'POST',
              signal: path === '/plugins/events' ? undefined : AbortSignal.timeout(1500),
            },
            (incoming) => {
              incoming.on('error', reject);
              if (path === '/plugins/events') {
                resolve('streaming');
                return;
              }
              incoming.setEncoding('utf8');
              let text = '';
              incoming.on('data', (chunk: string) => {
                text += chunk;
              });
              incoming.on('end', () => resolve(text));
            },
          );
          outgoing.on('error', reject);
          outgoing.end(body === undefined ? undefined : JSON.stringify(body));
        });
      const registrations = await Promise.all(
        Array.from({ length: 3 }, async () =>
          JSON.parse(
            await send(APPEARANCE_CONTROL_PATH, {
              action: 'register',
              hold: false,
              platform: 'web',
            }),
          ),
        ),
      );
      await Promise.all(registrations.map(() => send('/plugins/events')));
      const polls = registrations.map((client) =>
        send(APPEARANCE_CONTROL_PATH, { action: 'poll', ...client }),
      );
      expect(await Promise.all([...polls, send('/probe')])).toEqual([
        '{"command":null}',
        '{"command":null}',
        '{"command":null}',
        'ok',
      ]);
    } finally {
      host.dispose();
      agent.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('rechecks the Client authority at delivery and removes pending work', async () => {
    const host = createTestHost();
    const controller = new AbortController();
    let current = true;
    const peer = { key: 'recipient', signal: controller.signal, isCurrent: () => current };
    const client = await (
      await host.fetch(request({ action: 'register', hold: false, platform: 'web' }), peer)
    ).json();
    const requestResult = host.fetch(request({ action: 'request', clientId: client.clientId }));
    expect(
      await (await host.fetch(request({ action: 'request', clientId: client.clientId }))).json(),
    ).toMatchObject({ error: { code: 'appearance-client-busy' } });
    const poll = host.fetch(request({ action: 'poll', ...client }), peer);
    current = false;
    controller.abort();
    expect(await (await requestResult).json()).toMatchObject({
      error: { code: 'appearance-client-unavailable' },
    });
    expect((await poll).status).not.toBe(200);
    host.dispose();
  });

  it('expires outstanding work when the requesting authority is no longer current', async () => {
    const host = createTestHost();
    const controller = new AbortController();
    const caller = {
      key: 'caller',
      signal: controller.signal,
      isCurrent: () => !controller.signal.aborted,
    };
    const client = await (
      await host.fetch(request({ action: 'register', hold: false, platform: 'web' }))
    ).json();
    const body = { action: 'request', clientId: client.clientId };
    const result = host.fetch(request(body), caller);
    expect(await (await host.fetch(request(body))).json()).toMatchObject({
      error: { code: 'appearance-client-busy' },
    });
    controller.abort();
    expect((await result).status).toBe(401);
    expect(await (await host.fetch(request({ action: 'poll', ...client }))).json()).toEqual({
      command: null,
    });
    host.dispose();
  });

  it('completes a legacy wait without offering a command', async () => {
    const host = createTestHost();
    const controller = new AbortController();
    const peer = {
      key: 'recipient',
      signal: controller.signal,
      isCurrent: () => !controller.signal.aborted,
    };
    const client = await (
      await host.fetch(request({ action: 'register', platform: 'web' }), peer)
    ).json();
    const poll = host.fetch(request({ action: 'poll', ...client }), peer);
    expect(
      await (await host.fetch(request({ action: 'request', clientId: client.clientId }))).json(),
    ).toMatchObject({ error: { code: 'appearance-client-unavailable' } });
    controller.abort();
    expect(await (await poll).json()).toEqual({ command: null });
    host.dispose();
  });
});
