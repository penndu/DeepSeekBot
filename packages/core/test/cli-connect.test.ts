import { describe, expect, it, vi } from 'vitest';
import { runConnectCommand } from '../src/cli/cli-connect.js';
import { CliLiveError } from '../src/cli/cli-live-error.js';
import { createDirectIceSettings, directIceForRoute } from '../src/devices/direct-ice.js';
import { createDevicesHttp } from '../src/devices/http.js';
import { createDevicePairing } from '../src/devices/pairing.js';
import { createPrivateTunnel } from '../src/devices/private-tunnel.js';
import { credentialKey } from '@deepseek-ai/dsh-credentials';
import { memoryCredentials, tunnels } from './private-tunnel-fixtures.js';
import { attachOperationalModule, mountOperationalDatabase } from '../src/database/owner.js';
import { BOT_HARNESS_SCHEMA_PLAN } from '../src/database/schema-plan.js';
import { createTempRoot, trackTestOwner } from './helpers.js';
import { PUBLIC_DIRECT_STUN } from '@botharness/host-protocol/direct-ice';
const reply = (value: unknown) => ({
  bytes: new TextEncoder().encode(JSON.stringify(value)),
});
it('enables and disables only public direct with explicit confirmation', async () => {
  const credentials = memoryCredentials();
  const phoneToken = 'ab'.repeat(32);
  await credentials.modifyRecord(credentialKey('botharness-core', 'private-tunnel'), async () => ({
    kind: 'grant',
    payload: {
      version: 2,
      phoneToken,
      routes: [
        {
          id: 'custom',
          enabled: false,
          configuration: {
            mode: 'ingress',
            origin: 'https://private.example.com',
            originPort: 0,
            phoneToken,
          },
        },
      ],
    },
  }));
  const stopEdge = vi.fn(async () => undefined);
  const startDirectEdge = vi.fn(() => stopEdge);
  const privateTunnel = createPrivateTunnel({
    credentials: () => credentials,
    port: () => 1,
    startDirectEdge,
  });
  tunnels.push(privateTunnel);
  await privateTunnel.restore();
  const sibling = privateTunnel.statuses();
  expect(sibling).toMatchObject([{ id: 'custom', enabled: false }]);
  const database = trackTestOwner(
    mountOperationalDatabase({
      dshHome: createTempRoot('public-direct-cli-'),
      schemaPlan: BOT_HARNESS_SCHEMA_PLAN,
    }),
  );
  const hostHttp = createDevicesHttp({
    privateTunnel,
    pairing: createDevicePairing({
      database: attachOperationalModule(database, 'device-pairing'),
      hostName: 'Test Host',
    }),
    routes: async () => ({ routes: [], tailscale: 'missing', serveCommand: '' }),
  });
  const http = vi.fn(async (path: string, body?: Record<string, unknown>) => {
    const response = await hostHttp(
      new Request('http://localhost' + path, { method: 'POST', body: JSON.stringify(body) }),
    );
    expect(response.status).toBe(200);
    return { bytes: new Uint8Array(await response.arrayBuffer()) };
  });
  const connect = vi.fn(async () => ({ http }));
  for (const command of ['private-direct-enable', 'private-direct-disable']) {
    await expect(runConnectCommand(command, [], {}, {}, connect)).rejects.toMatchObject({
      code: 'usage',
    });
  }
  expect(connect).not.toHaveBeenCalled();
  await runConnectCommand('private-direct-enable', [], { confirm: true }, {}, connect);
  expect(http).toHaveBeenLastCalledWith('/api/botharness/devices/private-tunnel', {
    action: 'add',
    mode: 'direct',
    routeId: 'direct',
    confirm: true,
  });
  expect(startDirectEdge).toHaveBeenCalledOnce();
  expect(privateTunnel.statuses()).toMatchObject([...sibling, { id: 'direct', enabled: true }]);
  await runConnectCommand('private-direct-disable', [], { confirm: true }, {}, connect);
  expect(http).toHaveBeenLastCalledWith('/api/botharness/devices/private-tunnel', {
    action: 'remove',
    routeId: 'direct',
    confirm: true,
  });
  expect(stopEdge).toHaveBeenCalledOnce();
  expect(privateTunnel.statuses()).toEqual(sibling);
});

it('sets, reads, disables and clears the persisted self-hosted peer policy through the CLI', async () => {
  const dshHome = createTempRoot('private-peer-cli-');
  const database = trackTestOwner(
    mountOperationalDatabase({ dshHome, schemaPlan: BOT_HARNESS_SCHEMA_PLAN }),
  );
  const onReadError = vi.fn();
  const directIce = createDirectIceSettings(dshHome, onReadError);
  const http = createDevicesHttp({
    directIce,
    pairing: createDevicePairing({
      database: attachOperationalModule(database, 'device-pairing'),
      hostName: 'Test Host',
    }),
    routes: async () => ({ routes: [], tailscale: 'missing', serveCommand: '' }),
  });
  const connect = async () => ({
    async http(path: string, body?: Record<string, unknown>) {
      const response = await http(
        new Request(
          'http://localhost' + path,
          body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body) },
        ),
      );
      expect(response.status).toBe(200);
      return { bytes: new Uint8Array(await response.arrayBuffer()) };
    },
  });
  const run = (args: string[], confirm = false) =>
    runConnectCommand('private-peer', args, { confirm }, {}, connect);
  const defaults = { kind: 'enabled', stunServers: [] };
  expect(await run(['show'])).toEqual(defaults);
  const servers = ['stun:ice.example.net:3480', 'stun:backup.example.net'];
  await expect(run(['set-stun', ...servers])).rejects.toMatchObject({ code: 'confirm-required' });
  for (const invalid of [
    'turn:ice.example.net',
    'stun:user@ice.example.net',
    'stun:ice.example.net:70000',
  ])
    await expect(run(['set-stun', invalid], true)).rejects.toMatchObject({ code: 'usage' });
  expect(await run(['set-stun', ...servers], true)).toEqual({
    kind: 'enabled',
    stunServers: servers,
  });
  const saved = createDirectIceSettings(dshHome, onReadError).get();
  expect(saved).toEqual({ kind: 'enabled', stunServers: servers });
  for (const route of ['relay', 'ingress', 'direct'] as const) {
    expect(directIceForRoute(route, { kind: 'enabled', stunServers: [] })).toEqual(defaults);
    expect(directIceForRoute(route, saved)).toEqual(saved);
    expect(directIceForRoute(route, { kind: 'disabled' })).toEqual({ kind: 'disabled' });
  }
  for (const route of ['connect', 'quick', 'named'] as const)
    expect(directIceForRoute(route, { kind: 'disabled' })).toEqual({
      kind: 'enabled',
      stunServers: PUBLIC_DIRECT_STUN,
    });
  expect(await run(['disable'], true)).toEqual({ kind: 'disabled' });
  expect(await run(['show'])).toEqual({ kind: 'disabled' });
  expect(await run(['clear-stun'], true)).toEqual(defaults);
  expect(createDirectIceSettings(dshHome, onReadError).get()).toEqual(defaults);
  expect(onReadError).not.toHaveBeenCalled();
});
it('supports conditional direct private stop while retaining the explicit unconditional owner command', async () => {
  const http = vi.fn(async () => reply({ ok: true }));
  const connect = vi.fn(async () => ({ http }));
  await runConnectCommand(
    'private-route',
    ['stop', 'custom'],
    { confirm: true, 'expected-route-revision': 'revision-a' },
    {},
    connect,
  );
  expect(http).toHaveBeenLastCalledWith('/api/botharness/devices/private-tunnel', {
    action: 'stop',
    routeId: 'custom',
    confirm: true,
    expectedRevision: 'revision-a',
  });
  await runConnectCommand('private-route', ['stop', 'custom'], { confirm: true }, {}, connect);
  expect(http).toHaveBeenLastCalledWith('/api/botharness/devices/private-tunnel', {
    action: 'stop',
    routeId: 'custom',
    confirm: true,
  });
  for (const action of ['start', 'remove', 'list'])
    await expect(
      runConnectCommand(
        'private-route',
        [action, 'custom'],
        { confirm: true, 'expected-route-revision': 'revision-a' },
        {},
        connect,
      ),
    ).rejects.toMatchObject({ code: 'usage' });
  await expect(
    runConnectCommand(
      'private-route',
      ['stop', 'custom'],
      { confirm: true, 'expected-route-revision': '' },
      {},
      connect,
    ),
  ).rejects.toMatchObject({ code: 'usage' });
});
describe('connect CLI', () => {
  it('lists affected devices and applies only a confirmed migration tied to that preview', async () => {
    const affectedDevices = [{ id: 'old-device', name: 'Old phone' }];
    const preview = { ok: true, affectedDevices, revision: 'preview-revision' };
    const migrated = { ok: true, affectedDevices, status: { admissionMode: 'per-device' } };
    const http = vi.fn(async (_path, body) => reply(body.confirm ? migrated : preview));
    const run = (confirm: boolean, revision?: string) =>
      runConnectCommand(
        'private-connect',
        [],
        { 'relay-admission': 'v3', confirm, ...(revision ? { revision } : {}) },
        {},
        async () => ({ http }),
      );
    expect(await run(false)).toEqual(preview);
    expect(http).toHaveBeenCalledExactlyOnceWith('/api/botharness/devices/private', {
      action: 'admission-v3',
      confirm: false,
    });
    await expect(run(true)).rejects.toMatchObject({ code: 'usage' });
    http.mockClear();
    expect(await run(true, preview.revision)).toEqual(migrated);
    expect(http).toHaveBeenCalledExactlyOnceWith('/api/botharness/devices/private', {
      action: 'admission-v3',
      confirm: true,
      revision: preview.revision,
    });
  });
  it('surfaces the Host refusal when the reviewed device list has changed', async () => {
    const code = 'private-relay-migration-devices-changed';
    const http = vi.fn().mockRejectedValue(new CliLiveError(code, 'Refused'));
    await expect(
      runConnectCommand(
        'private-connect',
        [],
        { 'relay-admission': 'v3', confirm: true, revision: 'reviewed-revision' },
        {},
        async () => ({ http }),
      ),
    ).rejects.toMatchObject({ code });
    expect(http).toHaveBeenCalledExactlyOnceWith('/api/botharness/devices/private', {
      action: 'admission-v3',
      confirm: true,
      revision: 'reviewed-revision',
    });
  });
  it('claims a Docker relay with a code from stdin and requires an unambiguous confirmation', async () => {
    const http = vi.fn(async () => reply({ ok: true, status: { state: 'connecting' } }));
    const connect = vi.fn(async () => ({ http }));
    const code = `tobs-relay-v1:https://relay.example.com#default.${'a'.repeat(64)}`;
    const readStdin = vi.fn(async () => code + '\n');
    for (const values of [
      { 'code-stdin': true },
      { 'code-stdin': true, 'relay-admission': 'v3', confirm: true },
      { 'code-stdin': true, 'token-stdin': true, confirm: true },
      { 'code-stdin': true, hostname: 'https://relay.example.com', confirm: true },
    ]) {
      await expect(
        runConnectCommand('private-connect', [], values, { readStdin }, connect),
      ).rejects.toMatchObject({ code: 'usage' });
    }
    expect(readStdin).not.toHaveBeenCalled();
    expect(connect).not.toHaveBeenCalled();
    const result = await runConnectCommand(
      'private-connect',
      [],
      { 'code-stdin': true, confirm: true },
      { readStdin },
      connect,
    );
    expect(http).toHaveBeenCalledWith('/api/botharness/devices/private', { code, confirm: true });
    expect(JSON.stringify(result)).not.toContain(code);
  });

  it('claims private connectivity only with explicit confirmation and a stdin setup key', async () => {
    const http = vi.fn(async () => reply({ ok: true, status: { state: 'connecting' } }));
    const connect = vi.fn(async () => ({ http }));
    await expect(
      runConnectCommand(
        'private-connect',
        [],
        { hostname: 'https://relay.example.com', 'token-stdin': true },
        {},
        connect,
      ),
    ).rejects.toMatchObject({ code: 'usage' });
    expect(connect).not.toHaveBeenCalled();
    const result = await runConnectCommand(
      'private-connect',
      [],
      { hostname: 'https://relay.example.com', 'token-stdin': true, confirm: true },
      { readStdin: async () => 'a'.repeat(64) },
      connect,
    );
    expect(http).toHaveBeenCalledWith('/api/botharness/devices/private', {
      origin: 'https://relay.example.com',
      bootstrap: 'a'.repeat(64),
      confirm: true,
    });
    expect(JSON.stringify(result)).not.toContain('a'.repeat(64));
  });
  it('can wait for the private relay control connection and return its coded refusal', async () => {
    const origin = 'https://relay.example.com';
    const status = { state: 'error', origin, issue: 'private-relay-busy' };
    const http = vi
      .fn()
      .mockResolvedValueOnce(reply({ ok: true, status: { state: 'connecting', origin } }))
      .mockResolvedValueOnce(reply({ privateRelay: { state: 'connecting', origin } }))
      .mockResolvedValueOnce(reply({ privateRelay: status }));
    const result = await runConnectCommand(
      'private-connect',
      [],
      { hostname: origin, 'token-stdin': true, confirm: true, wait: true },
      { readStdin: async () => 'a'.repeat(64) },
      async () => ({ http }),
      async () => {},
    );
    expect(result).toEqual({ ok: true, status });
    expect(http.mock.calls.slice(1)).toEqual([
      ['/api/botharness/devices'],
      ['/api/botharness/devices'],
    ]);
  });
  it('enables a Quick or Named private tunnel only with --confirm and reads the token from stdin', async () => {
    const http = vi.fn(async () => reply({ ok: true, status: { state: 'starting' } }));
    const connect = vi.fn(async () => ({ http }));
    for (const values of [
      { quick: true },
      { quick: true, hostname: 'bot.example.com', confirm: true },
      { hostname: 'bot.example.com', confirm: true },
      { confirm: true },
    ])
      await expect(
        runConnectCommand('private-tunnel-enable', [], values, {}, connect),
      ).rejects.toMatchObject({ code: 'usage' });
    expect(connect).not.toHaveBeenCalled();
    await runConnectCommand(
      'private-tunnel-enable',
      [],
      { quick: true, confirm: true },
      {},
      connect,
    );
    expect(http).toHaveBeenLastCalledWith('/api/botharness/devices/private-tunnel', {
      action: 'enable',
      mode: 'quick',
      confirm: true,
    });
    const result = await runConnectCommand(
      'private-tunnel-enable',
      [],
      { hostname: 'bot.example.com', 'token-stdin': true, confirm: true },
      { readStdin: async () => ' connector-token \n' },
      connect,
    );
    expect(http).toHaveBeenLastCalledWith('/api/botharness/devices/private-tunnel', {
      action: 'enable',
      mode: 'named',
      hostname: 'bot.example.com',
      token: 'connector-token',
      confirm: true,
    });
    expect(JSON.stringify(result)).not.toContain('connector-token');
    await runConnectCommand('private-tunnel-disable', [], { confirm: true }, {}, connect);
    expect(http).toHaveBeenLastCalledWith('/api/botharness/devices/private-tunnel', {
      action: 'disable',
      confirm: true,
    });
  });
  it('registers a bring-your-own ingress origin only with --origin and --confirm', async () => {
    const http = vi.fn(async () => reply({ ok: true, status: { state: 'verifying' } }));
    const connect = vi.fn(async () => ({ http }));
    for (const [command, values] of [
      ['private-ingress-enable', { confirm: true }],
      ['private-ingress-enable', { origin: 'https://bot.example.com' }],
      ['private-ingress-enable', { origin: 'https://bot.example.com', quick: true, confirm: true }],
      ['private-ingress-disable', { confirm: true, lan: true }],
    ] as const)
      await expect(runConnectCommand(command, [], values, {}, connect)).rejects.toMatchObject({
        code: 'usage',
      });
    expect(connect).not.toHaveBeenCalled();
    await runConnectCommand(
      'private-ingress-enable',
      [],
      { origin: 'https://bot.example.com', lan: true, confirm: true },
      {},
      connect,
    );
    expect(http).toHaveBeenLastCalledWith('/api/botharness/devices/private-tunnel', {
      action: 'enable',
      mode: 'ingress',
      origin: 'https://bot.example.com',
      lan: true,
      confirm: true,
    });
    await runConnectCommand('private-ingress-disable', [], { confirm: true }, {}, connect);
    expect(http).toHaveBeenLastCalledWith('/api/botharness/devices/private-tunnel', {
      action: 'disable',
      confirm: true,
    });
  });
  it('lists linked computers through the on-demand route', async () => {
    const http = vi.fn(async () => reply({ hosts: [] }));
    expect(
      await runConnectCommand('connect-account-hosts', [], {}, {}, async () => ({ http })),
    ).toEqual({ hosts: [] });
    expect(http).toHaveBeenCalledWith('/api/botharness/devices/account-hosts');
  });
  it('requires explicit confirmation before connecting and uses the same owner route', async () => {
    const http = vi.fn(async () => reply({ ok: true, status: { state: 'signed-in' } }));
    const connect = vi.fn(async () => ({ http }));
    await expect(
      runConnectCommand('connect-account-revoke', ['hother'], {}, {}, connect),
    ).rejects.toMatchObject({ code: 'confirm-required' });
    expect(connect).not.toHaveBeenCalled();
    await runConnectCommand('connect-account-revoke', ['hother'], { confirm: true }, {}, connect);
    expect(http).toHaveBeenCalledWith('/api/botharness/devices/account-hosts/revoke', {
      hostId: 'hother',
      confirm: true,
    });
  });
  it('enables with the token from stdin and never puts it in arguments', async () => {
    const http = vi.fn(async () =>
      reply({ state: 'starting', hostname: 'studio.deepseekbot.dev' }),
    );
    expect(
      await runConnectCommand(
        'connect-enable',
        [],
        { hostname: 'studio.deepseekbot.dev', 'token-stdin': true },
        { readStdin: async () => ' tok3n\n' },
        async () => ({ http }),
      ),
    ).toEqual({ state: 'starting', hostname: 'studio.deepseekbot.dev' });
    expect(http.mock.calls[0]).toEqual([
      '/api/botharness/devices/connect',
      { action: 'enable', hostname: 'studio.deepseekbot.dev', token: 'tok3n' },
    ]);
  });
  it('reads status from the devices snapshot without the device list', async () => {
    const http = vi.fn(async () =>
      reply({
        host: {},
        devices: [{ id: 'd' }],
        routes: { routes: [] },
        connect: {
          state: 'off',
          account: { state: 'error', issue: 'relay-unavailable', recovery: 'sign-in' },
          encryption: {
            protocol: 'connect-noise-xk-v1',
            required: true,
            state: 'disconnected',
            fingerprint: 'public-fingerprint',
          },
        },
      }),
    );
    expect(
      await runConnectCommand('connect-status', [], {}, {}, async () => ({
        http,
      })),
    ).toEqual({
      connect: {
        state: 'off',
        account: { state: 'error', issue: 'relay-unavailable', recovery: 'sign-in' },
        encryption: {
          protocol: 'connect-noise-xk-v1',
          required: true,
          state: 'disconnected',
          fingerprint: 'public-fingerprint',
        },
      },
      routes: { routes: [] },
    });
    expect(http.mock.calls[0]).toEqual(['/api/botharness/devices']);
  });
  it('disables through the same route', async () => {
    const http = vi.fn(async () => reply({ state: 'off' }));
    await runConnectCommand('connect-disable', [], {}, {}, async () => ({
      http,
    }));
    expect(http.mock.calls[0]).toEqual(['/api/botharness/devices/connect', { action: 'disable' }]);
  });
  it('refuses incomplete input before connecting', async () => {
    const connect = vi.fn();
    for (const [command, values] of [
      ['connect-enable', { hostname: 'studio.deepseekbot.dev' }],
      ['connect-enable', { 'token-stdin': true }],
      ['connect-status', { hostname: 'studio.deepseekbot.dev' }],
    ] as const)
      await expect(
        runConnectCommand(command, [], values, { readStdin: async () => 't' }, connect),
      ).rejects.toMatchObject({ code: 'usage' });
    await expect(
      runConnectCommand(
        'connect-enable',
        [],
        { hostname: 'studio.deepseekbot.dev', 'token-stdin': true },
        { readStdin: async () => '  ' },
        connect,
      ),
    ).rejects.toMatchObject({ code: 'usage' });
    expect(connect).not.toHaveBeenCalled();
  });
});

it('manages a named private route with explicit identity and never includes its token in output', async () => {
  const http = vi.fn(async () => reply({ ok: true, routeId: 'custom' }));
  const connect = vi.fn(async () => ({ http }));
  const result = await runConnectCommand(
    'private-route',
    ['replace', 'custom'],
    { hostname: 'bot.example.com', 'token-stdin': true, confirm: true },
    { readStdin: async () => 'private-test-token' },
    connect,
  );
  expect(http).toHaveBeenLastCalledWith('/api/botharness/devices/private-tunnel', {
    action: 'replace',
    routeId: 'custom',
    confirm: true,
    mode: 'named',
    hostname: 'bot.example.com',
    token: 'private-test-token',
  });
  expect(JSON.stringify(result)).not.toContain('private-test-token');
  for (const action of ['start', 'stop', 'remove']) {
    await runConnectCommand('private-route', [action, 'quick'], { confirm: true }, {}, connect);
    expect(http).toHaveBeenLastCalledWith('/api/botharness/devices/private-tunnel', {
      action,
      routeId: 'quick',
      confirm: true,
    });
  }
});

it('refuses ambiguous route mutations before opening a Host connection', async () => {
  const connect = vi.fn();
  for (const args of [[], ['stop'], ['remove', 'unknown'], ['add', 'custom']]) {
    await expect(
      runConnectCommand('private-route', args, { confirm: true }, {}, connect),
    ).rejects.toMatchObject({ code: 'usage' });
  }
  await expect(
    runConnectCommand('private-route', ['stop', 'quick'], {}, {}, connect),
  ).rejects.toMatchObject({ code: 'usage' });
  expect(connect).not.toHaveBeenCalled();
});

it('lists the same public route statuses exposed by the Host', async () => {
  const routes = [{ id: 'quick', enabled: true, state: 'connected' }];
  const http = vi.fn(async () => reply({ privateRoutes: routes }));
  expect(
    await runConnectCommand('private-route', ['list'], {}, {}, async () => ({ http })),
  ).toEqual({ routes });
  expect(http).toHaveBeenCalledWith('/api/botharness/devices');
});
it('runs the same Host-owned public connectivity check without publishing credentials', async () => {
  const health = {
    state: 'failed',
    stage: 'public',
    code: 'dns',
    checkedAt: '2026-11-14T00:00:00.000Z',
    elapsedMs: 10,
  };
  const http = vi.fn(async () => reply({ health }));
  expect(await runConnectCommand('connect-check', [], {}, {}, async () => ({ http }))).toEqual({
    health,
  });
  expect(http.mock.calls[0]).toEqual(['/api/botharness/devices/connect-health', {}]);
});

it('allows and denies sign-in by address on the custom route through the Host owner', async () => {
  const http = vi.fn(async () => reply({ ok: true, routeId: 'custom' }));
  const connect = vi.fn(async () => ({ http }));
  for (const [action, enabled] of [
    ['allow-address-sign-in', true],
    ['deny-address-sign-in', false],
  ] as const) {
    await runConnectCommand('private-route', [action, 'custom'], { confirm: true }, {}, connect);
    expect(http).toHaveBeenLastCalledWith('/api/botharness/devices/private-tunnel', {
      action: 'address-sign-in',
      routeId: 'custom',
      enabled,
      confirm: true,
    });
  }
  const refused = vi.fn(async () =>
    reply({ ok: false, code: 'private-route-address-sign-in-unsupported' }),
  );
  expect(
    await runConnectCommand(
      'private-route',
      ['allow-address-sign-in', 'quick'],
      { confirm: true },
      {},
      async () => ({ http: refused }),
    ),
  ).toEqual({ ok: false, code: 'private-route-address-sign-in-unsupported' });
  const unused = vi.fn();
  for (const [args, values] of [
    [['allow-address-sign-in', 'custom'], {}],
    [['allow-address-sign-in'], { confirm: true }],
    [['deny-address-sign-in', 'custom'], { confirm: true, origin: 'https://bot.example.com' }],
  ] as const)
    await expect(
      runConnectCommand('private-route', [...args], values, {}, unused),
    ).rejects.toMatchObject({ code: 'usage' });
  expect(unused).not.toHaveBeenCalled();
});
