import { join } from 'node:path';
import { Context } from '@deepseek-ai/cordis';
import {
  API_PATH,
  CONNECT_PATH,
  HostConnectionService,
  apply as mountConnection,
  inject as connectionDependencies,
} from '@deepseek-ai/dsh-client-connection';
import LocalCredentialProvider from '@deepseek-ai/dsh-credentials-local';
import { expect, it, vi } from 'vitest';
import { APPEARANCE_CONTROL_PATH } from '../src/appearance/control.js';
import { mountAppearanceControlRoute } from '../src/features/appearance/plugin.js';
import { createTempRoot } from './helpers.js';

it('honors Connection admission and Peer lifetime on the mounted appearance route', async () => {
  const context = new Context();
  try {
    await context
      .plugin(LocalCredentialProvider, {
        path: join(createTempRoot('appearance-route-'), 'credentials.yaml'),
        watch: false,
      })
      .await();
    await context.plugin({ apply: mountConnection, inject: [...connectionDependencies] }).await();
    const connection = context.get('connection');
    if (!(connection instanceof HostConnectionService)) throw new Error('Connection did not mount');
    const registerRoute = vi.fn(connection.fetch.register);
    const admit = vi.fn(connection.admit.bind(connection));
    mountAppearanceControlRoute(context, { fetch: { register: registerRoute }, admit });

    const host = 'localhost';
    const entry = new URL(connection.authenticatedUrl('http://' + host));
    const issueCookie = (api: boolean) => {
      const request = {
        method: 'GET',
        url: (api ? CONNECT_PATH : '/') + entry.search,
        headers: { host },
      };
      let cookie: string | undefined;
      const response = {
        writeHead(_status: number, headers?: Readonly<Record<string, string>>) {
          cookie = headers?.['set-cookie']?.split(';', 1)[0];
        },
        end() {},
      };
      if (api) connection.authorizeConnect(request, response);
      else connection.authorizeIndex(request, response);
      if (!cookie) throw new Error('Connection did not issue a cookie');
      return cookie;
    };
    const shared = connection.createSharedFetchHandler(API_PATH);
    const route = (cookie: string, body?: unknown) =>
      new Request(entry.origin + APPEARANCE_CONTROL_PATH, {
        headers: { host, cookie },
        ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }),
      });
    const call = async (cookie: string, body?: unknown) => {
      const request = route(cookie, body);
      const admission = connection.admit({ headers: request.headers });
      if ('rejection' in admission) return new Response(null, { status: admission.rejection });
      return shared.fetch(request, admission.peer);
    };

    const owner = issueCookie(false);
    const api = issueCookie(true);
    for (const cookie of [owner, api]) {
      const first = connection.admit({ headers: route(cookie).headers });
      if ('rejection' in first) throw new Error('Connection did not admit the Peer');
      const next = connection.admit({ headers: route(cookie).headers });
      expect('peer' in next && next.peer).toBe(first.peer);
    }
    const apiAdmission = connection.admitConnection({ headers: route(api).headers });
    if ('rejection' in apiAdmission) throw new Error('Connection did not admit the API Peer');
    const register = { action: 'register', platform: 'web', hold: false };
    const response = await call(api, register);
    expect(response.status).toBe(200);
    const client = await response.json();
    expect(client).toMatchObject({
      clientId: expect.any(String),
      token: expect.any(String),
      shortPoll: true,
    });
    const poll = { action: 'poll', ...client };

    expect((await call(owner, poll)).status).toBe(404);
    expect(await (await call(api, poll)).json()).toEqual({ command: null });

    const browserClient = await (await call(owner, register)).json();
    await call(owner, { action: 'poll', ...browserClient });
    const browserRequest = { action: 'request', clientId: browserClient.clientId };
    const browserPending = call(owner, browserRequest);
    expect(await (await call(owner, browserRequest)).json()).toMatchObject({
      error: { code: 'appearance-client-busy' },
    });
    const otherBrowser = issueCookie(false) + '; unrelated=other-session';
    const { clientId } = browserClient;
    expect((await call(otherBrowser, { action: 'poll', clientId })).status).toBe(403);
    expect((await call('invalid=fixture', { action: 'poll', ...browserClient })).status).toBe(401);
    const changedCookie = owner + '; unrelated=changed';
    const delivered = await call(changedCookie, { action: 'poll', ...browserClient });
    expect(delivered.status).toBe(200);
    const { command } = await delivered.json();
    expect(command).toMatchObject({ id: expect.any(String) });
    expect(
      (
        await call(changedCookie, {
          action: 'reply',
          ...browserClient,
          requestId: command.id,
          result: { applied: true },
        })
      ).status,
    ).toBe(200);
    expect(await (await browserPending).json()).toEqual({ applied: true });
    await call(owner, { action: 'unregister', ...browserClient });

    const member = connection.createPeer({
      principal: { kind: 'botharness-member', humanId: 'member', grantId: 'fixture' },
    });
    expect((await shared.fetch(route(owner, register), member)).status).toBe(403);
    const mounted = registerRoute.mock.calls[0]?.[0];
    if (!mounted) throw new Error('Appearance route did not mount');
    admit.mockReturnValueOnce({ peer: member });
    expect((await mounted.fetch(route(owner, register))).status).toBe(403);

    const request = { action: 'request', clientId: client.clientId };
    const pending = call(owner, request);
    expect(await (await call(owner, request)).json()).toMatchObject({
      error: { code: 'appearance-client-busy' },
    });
    await apiAdmission.release();
    expect(await (await pending).json()).toMatchObject({
      error: { code: 'appearance-client-unavailable' },
    });
    expect((await call(api, poll)).status).toBe(401);
    expect(await (await call(owner)).json()).toEqual({ clients: [] });
  } finally {
    await context.fiber.dispose();
  }
});
