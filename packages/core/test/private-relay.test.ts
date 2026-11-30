import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { execFile, spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { promisify } from 'node:util';
import type { CredentialProvider, CredentialRecord } from '@deepseek-ai/dsh-credentials';
import { expect, it, vi } from 'vitest';
import { WebSocket, WebSocketServer } from 'ws';
import { createPrivateRelay } from '../../../deploy/private-relay/server.mjs';
import { createPrivateConnection } from '../src/devices/private-relay.js';
import { createEncryptedGateway } from '../src/devices/encrypted-gateway.js';
import { createDevicePairing } from '../src/devices/pairing.js';
import { noisePublicKey } from '@botharness/host-protocol/noise/xk';
import { attachOperationalModule, mountOperationalDatabase } from '../src/database/owner.js';
import { BOT_HARNESS_SCHEMA_PLAN } from '../src/database/schema-plan.js';
import { createTempRoot, trackTestOwner } from './helpers.js';
import { redeemPairing, revokePairing } from '@botharness/host-client/pairing';
import { encryptedCarrier } from '@botharness/host-client/encrypted-carrier';
import type { HostCarrier } from '@botharness/host-protocol/carrier';
import { requestListener } from './async-listener.js';
import { createDevicesHttp, DEVICES_PATH } from '../src/devices/http.js';
import { deviceRelayToken, PRIVATE_RELAY_V3 } from '@botharness/host-protocol/private-relay';
import { runDeviceClientCommand } from '../src/cli/cli-device-client.js';

const mapping = vi.hoisted((): { relay: string; control?: WebSocket } => ({ relay: '' }));

it('claims with the code bearer after verifying HTTPS and reports code-specific refusals', async () => {
  const modifyRecord = vi.fn(async () => undefined);
  const deleteRecord = vi.fn(async () => {});
  const connection = createPrivateConnection({
    credentials: () => ({ readRecord: async () => undefined, modifyRecord, deleteRecord }),
    port: () => 1,
    log: () => {},
    relayBlockers: () => [],
  });
  const credential = `office.${'b'.repeat(64)}`;
  const origin = 'https://relay.example.com';
  const code = `tobs-relay-v1:${origin}#${credential}`;
  const fetch = vi.fn<typeof globalThis.fetch>();
  vi.stubGlobal('fetch', fetch);
  try {
    for (const address of ['http://relay.example.com', origin + '/a', origin + '@another.test']) {
      expect(await connection.claimCode(`tobs-relay-v1:${address}#${credential}`)).toMatchObject({
        ok: false,
        code: 'private-relay-input-invalid',
      });
    }
    expect(fetch).not.toHaveBeenCalled();
    fetch.mockRejectedValueOnce(new Error('certificate error'));
    expect(await connection.claimCode(code)).toMatchObject({ code: 'private-relay-unreachable' });
    expect(modifyRecord).not.toHaveBeenCalled();
    for (const [status, remote, local] of [
      [410, 'connect-code-expired', 'private-relay-code-expired'],
      [409, 'connect-code-used', 'private-relay-code-used'],
    ] as const) {
      fetch.mockClear();
      fetch.mockResolvedValueOnce(Response.json({ protocol: 'botharness-private-v1' }));
      fetch.mockResolvedValueOnce(Response.json({ code: remote }, { status }));
      expect(await connection.claimCode(code + '\r\n')).toMatchObject({
        ok: false,
        code: local,
        host: 'office',
        error: expect.stringContaining('tobs-relay add-host --reissue office'),
      });
      expect(fetch).toHaveBeenNthCalledWith(
        1,
        origin + '/health',
        expect.objectContaining({ redirect: 'error' }),
      );
      expect(fetch).toHaveBeenNthCalledWith(
        2,
        origin + '/claim',
        expect.objectContaining({
          redirect: 'error',
          headers: { Authorization: `Bearer ${credential}`, 'Content-Type': 'application/json' },
        }),
      );
    }
    expect(deleteRecord).toHaveBeenCalledTimes(2);
  } finally {
    connection.close();
    vi.unstubAllGlobals();
  }
});

it('keeps a damaged private configuration in error rather than exposing default pairing routes', async () => {
  const credentials: Pick<CredentialProvider, 'readRecord' | 'modifyRecord' | 'deleteRecord'> = {
    readRecord: async () => ({ kind: 'grant', payload: { origin: 'https://relay.example.com' } }),
    modifyRecord: async () => undefined,
    deleteRecord: async () => {},
  };
  const connection = createPrivateConnection({
    credentials: () => credentials,
    port: () => 1,
    log: () => {},
    relayBlockers: () => [],
  });
  try {
    await connection.restore();
    expect(connection.status()).toMatchObject({
      state: 'error',
      issue: 'private-relay-credential-invalid',
    });
    expect(connection.admission()).toBeUndefined();
  } finally {
    connection.close();
  }
});
vi.mock('ws', async (original) => {
  const actual = await original<typeof import('ws')>();
  return {
    ...actual,
    WebSocket: class extends actual.WebSocket {
      constructor(url: string | URL, options?: import('ws').ClientOptions) {
        super(String(url).replace('wss://relay.example.com', mapping.relay), options);
        if (String(url) === 'wss://relay.example.com/host') mapping.control = this;
      }
    },
  };
});

it('reports an occupied control socket, recovers when it closes, and identifies a released claim', async () => {
  const relay = createPrivateRelay({
    directory: createTempRoot('private-relay-refusals-'),
    bootstrap: 'a'.repeat(64),
  });
  relay.server.listen(0, '127.0.0.1');
  await once(relay.server, 'listening');
  const relayHttp = `http://127.0.0.1:${(relay.server.address() as AddressInfo).port}`;
  mapping.relay = relayHttp.replace('http', 'ws');
  const origin = 'https://relay.example.com';
  const ownerToken = 'b'.repeat(64);
  const phoneToken = 'c'.repeat(64);
  const headers = { Authorization: `Bearer ${ownerToken}` };
  const realFetch = globalThis.fetch;
  const fetchRelay = vi.fn((url: string, init: RequestInit) =>
    realFetch(url.replace(origin, relayHttp), init),
  );
  vi.stubGlobal('fetch', fetchRelay);
  const credentials: Pick<CredentialProvider, 'readRecord' | 'modifyRecord' | 'deleteRecord'> = {
    readRecord: async () => ({ kind: 'grant', payload: { origin, ownerToken, phoneToken } }),
    modifyRecord: async () => undefined,
    deleteRecord: async () => {},
  };
  const log = vi.fn();
  const connection = createPrivateConnection({
    credentials: () => credentials,
    port: () => 1,
    log,
    relayBlockers: () => [],
  });
  const released = createPrivateConnection({
    credentials: () => credentials,
    port: () => 1,
    log,
    relayBlockers: () => [],
  });
  let occupied: WebSocket | undefined;
  try {
    const claim = await realFetch(`${relayHttp}/claim`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${'a'.repeat(64)}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ownerToken, phoneToken }),
    });
    expect(claim.ok).toBe(true);
    occupied = new WebSocket(`${mapping.relay}/host`, { headers });
    await once(occupied, 'open');

    await connection.restore();
    await vi.waitFor(() =>
      expect(connection.status()).toEqual({
        state: 'error',
        origin,
        admissionMode: 'shared',
        issue: 'private-relay-busy',
      }),
    );
    expect(log).toHaveBeenCalledWith('private-relay-busy');
    expect(connection.admission()).toBeUndefined();
    occupied.close();
    await once(occupied, 'close');
    await vi.waitFor(
      () =>
        expect(connection.status()).toEqual({
          state: 'connected',
          origin,
          admissionMode: 'shared',
        }),
      {
        timeout: 6500,
      },
    );
    expect(fetchRelay).toHaveBeenCalledTimes(3);
    connection.close();

    const release = await realFetch(`${relayHttp}/claim`, { method: 'DELETE', headers });
    expect(release.ok).toBe(true);
    await released.restore();
    await vi.waitFor(() =>
      expect(released.status()).toEqual({
        state: 'error',
        origin,
        issue: 'private-relay-owner-refused',
      }),
    );
    expect(log).toHaveBeenCalledWith('private-relay-owner-refused');
  } finally {
    occupied?.terminate();
    connection.close();
    released.close();
    relay.close();
    vi.unstubAllGlobals();
  }
}, 10_000);

async function testRelay(binary: string | undefined, useCode: boolean | undefined) {
  const directory = createTempRoot('private-relay-');
  if (binary) {
    const code = useCode
      ? (
          await promisify(execFile)(
            binary,
            ['setup', '--config-dir', directory, 'relay.example.com'],
            {
              encoding: 'utf8',
              timeout: 3000,
              killSignal: 'SIGKILL',
              windowsHide: true,
            },
          )
        ).stdout.trim()
      : undefined;
    if (!code) writeFileSync(join(directory, 'bootstrap.secret'), 'a'.repeat(64), { mode: 0o600 });
    const relay = spawn(
      binary,
      [
        'serve',
        '--tls=off',
        '--listen=127.0.0.1:0',
        '--config-dir',
        directory,
        '--data',
        join(directory, 'data'),
      ],
      { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] },
    );
    const exited = once(relay, 'exit');
    void exited.catch(() => {});
    let address: string | undefined;
    let startup = '';
    relay.stderr.setEncoding('utf8').on('data', (chunk: string) => {
      if (address) return;
      startup = (startup + chunk).slice(-4096);
      address = /relay listening on (127\.0\.0\.1:[1-9]\d*) \(/u.exec(startup)?.[1];
    });
    const stopRelay = async () => {
      if (!relay.pid || relay.exitCode !== null || relay.signalCode !== null) return;
      const closed = once(relay, 'close', { signal: AbortSignal.timeout(3000) });
      relay.kill();
      await closed;
    };
    try {
      const origin = await Promise.race([
        exited.then(() => {
          throw new Error('Go relay exited before listening');
        }),
        vi.waitFor(
          async () => {
            if (!address) throw new Error('Go relay has not reported its listener address');
            const origin = 'http://' + address;
            const response = await fetch(origin + '/health', { signal: AbortSignal.timeout(1000) });
            expect(await response.json()).toMatchObject({
              protocols: expect.arrayContaining(['botharness-private-v3']),
            });
            return origin;
          },
          { timeout: 10_000 },
        ),
      ]);
      return {
        origin,
        code,
        close: stopRelay,
      };
    } catch (error) {
      await stopRelay();
      throw error;
    }
  }
  const relay = createPrivateRelay({ directory, bootstrap: 'a'.repeat(64) });
  relay.server.listen(0, '127.0.0.1');
  await once(relay.server, 'listening');
  return {
    origin: `http://127.0.0.1:${(relay.server.address() as AddressInfo).port}`,
    code: undefined,
    close: () => relay.close(),
  };
}

const relayImplementations: {
  name: string;
  binary?: string;
  migration?: 'auto' | 'explicit';
  useCode?: boolean;
}[] = [{ name: 'legacy Node' }];
const binary = process.env.BOTHARNESS_TEST_GO_RELAY;
if (binary)
  relayImplementations.push(
    { name: 'v3 Go (legacy key, automatic)', binary, migration: 'auto' },
    { name: 'v3 Go (legacy key, confirmed)', binary, migration: 'explicit' },
    { name: 'v3 Go (connect code, automatic)', binary, migration: 'auto', useCode: true },
  );

it.each(relayImplementations)(
  'pairs, exchanges encrypted data and enforces revoke through $name',
  async ({ binary, migration, useCode }) => {
    const owner = trackTestOwner(
      mountOperationalDatabase({
        dshHome: createTempRoot('private-host-'),
        schemaPlan: BOT_HARNESS_SCHEMA_PLAN,
      }),
    );
    let connection: ReturnType<typeof createPrivateConnection> | undefined;
    const pairing = createDevicePairing({
      database: attachOperationalModule(owner, 'device-pairing'),
      hostName: 'Private Host',
      onPaired: () => void connection?.syncAdmissions(),
      onRevoked: (_deviceId, departed) => {
        if (departed) void departed.then(() => connection?.invalidateInvites());
        else void connection?.invalidateInvites();
      },
      onRelayCapabilityChanged: () => void connection?.syncAdmissions(),
    });
    const relay = await testRelay(binary, useCode);
    const hostKey = randomBytes(32);
    const http = createServer(
      requestListener(async (request, response) => {
        let text = '';
        for await (const chunk of request) text += String(chunk);
        response.end(text);
      }),
    );
    let closeGateway: (() => void) | undefined;
    const carriers = new Set<HostCarrier>();
    try {
      http.listen(0, '127.0.0.1');
      await once(http, 'listening', { signal: AbortSignal.timeout(3000) });
      const port = (http.address() as AddressInfo).port;
      const gateway = createEncryptedGateway({
        pairing,
        key: async () => Uint8Array.from(hostKey),
        port: () => port,
      });
      closeGateway = () => gateway.close();
      http.on('upgrade', (request, socket, head) => {
        void gateway.upgrade(request, socket, head);
      });
      const relayHttp = relay.origin;
      mapping.relay = relayHttp.replace('http', 'ws');
      const realFetch = globalThis.fetch;
      vi.stubGlobal('fetch', (url: string, init: RequestInit) =>
        realFetch(url.replace('https://relay.example.com', relayHttp), init),
      );
      const records = new Map<string, CredentialRecord>();
      const credentials: Pick<CredentialProvider, 'readRecord' | 'modifyRecord' | 'deleteRecord'> =
        {
          readRecord: async (key) => records.get(key),
          modifyRecord: async (key, mutate) => {
            const next = await mutate(records.get(key));
            if (next) records.set(key, next);
            else records.delete(key);
            return next;
          },
          deleteRecord: async (key) => {
            records.delete(key);
          },
        };
      const createConnection = () =>
        createPrivateConnection({
          credentials: () => credentials,
          port: () => port,
          log: () => {},
          deviceTokens: pairing.relayTokens,
          relayBlockers: pairing.relayBlockers,
          clearRelayOffers: pairing.clearRelayOffers,
          pauseRelayOffers: pairing.pauseRelayOffers,
        });
      connection = createConnection();
      const origin = 'https://relay.example.com';
      const publicKey = Buffer.from(noisePublicKey(hostKey)).toString('hex');
      const initialKey = randomBytes(32);
      const legacyKey = Buffer.from(noisePublicKey(initialKey)).toString('hex');
      const registerLegacy = (relayOrigin?: string, name = 'Legacy phone') => {
        const offer = pairing.createOffer(relayOrigin === undefined ? undefined : { relayOrigin });
        expect(pairing.requestKey({ offer: offer.offer, publicKey: legacyKey, name }).ok).toBe(
          true,
        );
        expect(pairing.approveKey(offer.receipt, legacyKey)).toBe(true);
        const device = pairing.redeem({ offer: offer.offer, publicKey: legacyKey });
        if (!device.ok) throw new Error(device.code);
        return device;
      };
      const legacy = migration ? registerLegacy() : undefined;
      if (migration) registerLegacy('', 'Local-only phone');
      const management = createDevicesHttp({
        pairing,
        routes: async () => ({ routes: [], tailscale: 'missing', serveCommand: '' }),
        privateConnection: connection,
      });
      const migrate = (input: Record<string, unknown>) =>
        management(
          new Request('http://localhost' + DEVICES_PATH + '/private', {
            method: 'POST',
            body: JSON.stringify({ action: 'admission-v3', ...input }),
          }),
        );
      const claim = relay.code ? { code: relay.code } : { origin, bootstrap: 'a'.repeat(64) };
      const claimed = await management(
        new Request('http://localhost' + DEVICES_PATH + '/private', {
          method: 'POST',
          body: JSON.stringify({ ...claim, confirm: true }),
        }),
      );
      expect(claimed.status).toBe(200);
      expect(await claimed.json()).toMatchObject({ ok: true });
      await vi.waitFor(() => expect(connection?.status().state).toBe('connected'));
      expect(connection.status().admissionMode).toBe('shared');
      const admission = connection.admission()!;
      expect(
        await connection.pairingAdmission(new Date(Date.now() + 60_000).toISOString()),
      ).toEqual(admission);
      const raw: HostCarrier = {
        randomBytes: () => randomBytes(32),
        request: async () => {
          throw new Error('No plaintext or official requests permitted');
        },
        openSocket: (url, events, headers) => {
          expect(url).toBe('wss://relay.example.com/botharness-device/channel');
          if (!binary)
            expect(headers).toEqual({
              Authorization: 'Bearer ' + admission.token,
              'X-BotHarness-Admission': admission.token,
            });
          const socket = new WebSocket(url, { headers });
          socket.on('open', events.open);
          socket.on('message', (data) => events.message(data.toString()));
          socket.on('close', () => events.closed('closed'));
          socket.on('error', () => events.closed('error'));
          return { send: (text) => socket.send(text), close: () => socket.terminate() };
        },
      };
      const request = (carrier: HostCarrier) =>
        carrier.request(admission.origin + '/botharness-device/api/botharness/privateInputSubmit', {
          method: 'POST',
          body: 'private-sentinel',
          signal: AbortSignal.timeout(3000),
        });
      let legacyCarrier: HostCarrier | undefined;
      if (legacy) {
        const preview = await (await migrate({ confirm: false })).json();
        expect(preview).toMatchObject({
          ok: true,
          affectedDevices: [{ id: legacy.device.id, name: legacy.device.name }],
        });
        expect(connection.status().admissionMode).toBe('shared');
        const savedCarrier = encryptedCarrier({
          raw,
          hostId: pairing.host().id,
          credential: legacy.credential,
          encryption: {
            protocol: 'connect-noise-xk-v1',
            hostKey: publicKey,
            deviceKey: initialKey.toString('hex'),
            privateRelay: admission,
          },
        });
        carriers.add(savedCarrier);
        legacyCarrier = savedCarrier;
        if (migration === 'explicit') {
          expect((await migrate({ revision: preview.revision })).status).toBe(400);
          const added = registerLegacy(origin, 'Another legacy phone');
          const stale = await migrate({ confirm: true, revision: preview.revision });
          expect(stale.status).toBe(409);
          expect(await stale.json()).toMatchObject({
            code: 'private-relay-migration-devices-changed',
            affectedDevices: expect.arrayContaining([
              { id: added.device.id, name: added.device.name },
            ]),
          });
          expect(connection.status().admissionMode).toBe('shared');
          pairing.revoke(added.device.id);
          expect(
            await (await migrate({ confirm: true, revision: preview.revision })).json(),
          ).toMatchObject({
            ok: true,
            affectedDevices: preview.affectedDevices,
            status: { admissionMode: 'per-device' },
          });
        } else {
          expect(await (await request(savedCarrier)).text()).toBe('private-sentinel');
        }
        await vi.waitFor(
          () =>
            expect(connection?.status()).toMatchObject({
              state: 'connected',
              admissionMode: 'per-device',
            }),
          { timeout: 8000 },
        );
        if (migration === 'auto') {
          expect(await (await request(savedCarrier)).text()).toBe('private-sentinel');
          savedCarrier.close?.();
        }
        expect(
          await (await management(new Request('http://localhost' + DEVICES_PATH))).json(),
        ).toMatchObject({ privateRelay: { admissionMode: 'per-device' } });
      }
      for (const input of [{ confirm: false }, { confirm: true, revision: 'stale' }]) {
        const result = await migrate(input);
        expect(result.status).toBe(binary ? 200 : 409);
        expect(await result.json()).toMatchObject(
          binary
            ? {
                ok: true,
                code: 'private-relay-already-per-device',
                status: { admissionMode: 'per-device' },
                message: 'This relay already uses per-device admission. No migration is needed.',
              }
            : {
                ok: false,
                code: 'private-relay-v3-unsupported',
                error: 'This relay does not support per-device admission. Upgrade it to v3 first.',
              },
        );
      }
      if (migration === 'explicit') {
        const [oldest] = Array.from({ length: 16 }, () => pairing.createOffer());
        const offer = () =>
          management(new Request('http://localhost' + DEVICES_PATH + '/offer', { method: 'POST' }));
        const provision = vi.spyOn(connection, 'pairingAdmission').mockResolvedValueOnce(undefined);
        try {
          expect((await offer()).status).toBe(409);
          expect(pairing.offerStatus(oldest!.receipt)).toMatchObject({ state: 'pending' });
          expect((await offer()).status).toBe(200);
          expect(pairing.offerStatus(oldest!.receipt)).toMatchObject({ state: 'superseded' });
        } finally {
          provision.mockRestore();
        }
      }
      const register = async (name: string) => {
        const offer = pairing.createOffer({ relayOrigin: origin });
        const invitation = await connection?.pairingAdmission(offer.expiresAt);
        expect(invitation).toBeDefined();
        const result = await redeemPairing({
          deviceName: name,
          carrier: raw,
          payload: {
            host: pairing.host(),
            routes: [admission.origin],
            offer: offer.offer,
            expiresAt: offer.expiresAt,
            encryption: {
              protocol: 'connect-noise-xk-v1',
              publicKey,
              privateRelay: invitation!,
            },
          },
          confirmFingerprint: async () => true,
          onPending: () => {
            const pending = pairing.pendingKeys().find((p) => p.receipt === offer.receipt);
            if (pending) pairing.approveKey(pending.receipt, pending.publicKey);
          },
        });
        if (!result.ok) throw new Error(result.code);
        return result.host;
      };
      const first = await register('Phone A');
      const second = await register('Phone B');
      expect(pairing.relayBlockers(origin)).toEqual(
        migration === 'explicit' && legacy
          ? [{ id: legacy.device.id, name: legacy.device.name }]
          : [],
      );
      const dial = (host: typeof first, existingPairing = false) => {
        const carrier = encryptedCarrier({
          raw,
          hostId: host.hostId,
          credential: host.credential,
          encryption: existingPairing
            ? { ...host.encryption!, privateRelay: admission }
            : host.encryption!,
        });
        carriers.add(carrier);
        return carrier;
      };
      expect(await (await request(dial(first))).text()).toBe('private-sentinel');
      const secondCarrier = dial(second, !!binary);
      expect(await (await request(secondCarrier)).text()).toBe('private-sentinel');
      secondCarrier.close?.();
      const result = await management(
        new Request('http://localhost' + DEVICES_PATH + '/revoke', {
          method: 'POST',
          body: JSON.stringify({ deviceId: first.deviceId }),
        }),
      );
      expect(await result.json()).toMatchObject({
        revoked: true,
        relayAdmission: binary ? 'removed' : 'legacy',
      });
      await expect(request(dial(first))).rejects.toThrow();
      expect(await (await request(dial(second, !!binary))).text()).toBe('private-sentinel');
      if (binary) {
        const deviceFile = join(createTempRoot('revoked-relay-device-'), 'device.json');
        writeFileSync(deviceFile, JSON.stringify(first), { mode: 0o600 });
        await expect(
          runDeviceClientCommand('device-probe', [], { 'device-file': deviceFile }),
        ).rejects.toMatchObject({ code: 'device-unknown' });
        for (const token of [
          admission.token,
          deviceRelayToken(admission.origin, first.credential),
        ]) {
          const socket = new WebSocket(mapping.relay + '/botharness-device/channel', {
            headers: { Authorization: 'Bearer ' + token },
            handshakeTimeout: 3000,
          });
          socket.on('error', () => {});
          try {
            const status = await new Promise<number | undefined>((resolve, reject) => {
              socket.once('open', () => reject(new Error('Unexpected relay admission')));
              socket.once('error', reject);
              socket.once('unexpected-response', (_request, refusal) => {
                refusal.resume();
                resolve(refusal.statusCode);
              });
            });
            expect(status).toBe(403);
          } finally {
            socket.terminate();
          }
        }
      }
      const leaving = await register('Phone C');
      expect(await revokePairing({ host: leaving, carrier: raw })).toBe('revoked');
      const leavingToken = deviceRelayToken(origin, leaving.credential)!;
      await vi.waitFor(() => expect(pairing.relayTokens(origin)).not.toContain(leavingToken));
      expect(await connection.syncAdmissions()).toBe(binary ? true : undefined);
      if (binary) {
        const probe = await realFetch(`${relayHttp}/botharness-device/channel?admission=1`, {
          headers: { Authorization: 'Bearer ' + leavingToken },
        });
        expect(probe.status).toBe(403);
        expect(await probe.json()).toMatchObject({ code: 'private-relay-admission-refused' });
      }
      await expect(request(dial(leaving))).rejects.toThrow();
      if (migration === 'explicit') {
        connection.close();
        connection = createConnection();
        await connection.restore();
        await vi.waitFor(
          () =>
            expect(connection?.status()).toMatchObject({
              state: 'connected',
              admissionMode: 'per-device',
            }),
          { timeout: 8000 },
        );
        expect(await (await request(dial(second, true))).text()).toBe('private-sentinel');
        if (legacyCarrier)
          expect(await (await request(legacyCarrier)).text()).toBe('private-sentinel');
      }
    } finally {
      for (const carrier of carriers) carrier.close?.();
      connection?.close();
      closeGateway?.();
      http.closeAllConnections();
      await Promise.all([
        relay.close(),
        new Promise<void>((resolve) => http.close(() => resolve())),
      ]);
      vi.unstubAllGlobals();
    }
  },
);

it('waits for the latest admission snapshot before reporting the control connected', async () => {
  const relay = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  const reads: { id: string; entries: unknown[] }[] = [];
  let control: WebSocket | undefined;
  relay.on('headers', (headers) =>
    headers.push('X-BotHarness-Relay-Protocol: ' + PRIVATE_RELAY_V3),
  );
  relay.on('connection', (socket) => {
    control = socket;
    socket.on('message', (data) => reads.push(JSON.parse(data.toString())));
  });
  vi.stubGlobal('fetch', async () => Response.json({ admissionMode: 'per-device' }));
  let tokens = ['first', 'second'];
  const connection = createPrivateConnection({
    credentials: () => ({
      readRecord: async () => ({
        kind: 'grant',
        payload: {
          origin: 'https://relay.example.com',
          ownerToken: 'a'.repeat(64),
          phoneToken: 'b'.repeat(64),
        },
      }),
      modifyRecord: async () => undefined,
      deleteRecord: async () => {},
    }),
    port: () => 1,
    log: () => {},
    relayBlockers: () => [],
    deviceTokens: () => tokens,
  });
  try {
    await once(relay, 'listening', { signal: AbortSignal.timeout(3000) });
    const address = relay.address();
    if (!address || typeof address === 'string') throw new Error('Missing relay address');
    mapping.relay = 'ws://127.0.0.1:' + address.port;
    await connection.restore();
    await vi.waitFor(() => expect(reads).toHaveLength(1));
    tokens = ['second'];
    const synchronized = connection.syncAdmissions();
    await vi.waitFor(() => expect(reads).toHaveLength(2));
    const [first, latest] = reads;
    if (!control || !mapping.control || !first || !latest)
      throw new Error('Missing control snapshot');
    expect(first.entries).toHaveLength(2);
    expect(latest.entries).toHaveLength(1);
    const processed = once(mapping.control, 'message', { signal: AbortSignal.timeout(3000) });
    control.send(JSON.stringify({ type: 'admissions-ack', id: first.id }));
    await processed;
    expect(connection.status().state).toBe('connecting');
    control.send(JSON.stringify({ type: 'admissions-ack', id: latest.id }));
    expect(await synchronized).toBe(true);
    await vi.waitFor(() => expect(connection.status().state).toBe('connected'));
  } finally {
    connection.close();
    for (const socket of relay.clients) socket.terminate();
    await new Promise<void>((resolve) => relay.close(() => resolve()));
    delete mapping.control;
    vi.unstubAllGlobals();
  }
});

it('uses a different v3 device bearer at each advertised relay origin', async () => {
  const origin = 'https://primary.example.com';
  const backup = 'https://backup.example.com';
  const origins = [origin, backup];
  const credential = 'a'.repeat(22) + '.' + 'b'.repeat(43);
  const openSocket = vi.fn<HostCarrier['openSocket']>((_url, events) => {
    queueMicrotask(() => events.closed('http-503'));
    return { send() {}, close() {} };
  });
  const carrier = encryptedCarrier({
    raw: { request: vi.fn(), openSocket },
    hostId: 'private-host',
    credential,
    encryption: {
      protocol: 'connect-noise-xk-v1',
      hostKey: 'a1'.repeat(32),
      deviceKey: 'b2'.repeat(32),
      privateRelay: {
        origin,
        additionalOrigins: [backup],
        token: 'c3'.repeat(32),
        protocol: PRIVATE_RELAY_V3,
      },
    },
  });
  try {
    for (const route of origins) {
      await expect(
        carrier.request(route + '/botharness-device/api/botharness/list', {
          method: 'POST',
          signal: AbortSignal.timeout(3000),
        }),
      ).rejects.toThrow('private-relay-computer-offline');
    }
    expect(openSocket.mock.calls.map(([, , headers]) => headers?.Authorization)).toEqual(
      origins.map((route) => 'Bearer ' + deviceRelayToken(route, credential)),
    );
  } finally {
    carrier.close?.();
  }
});

it.each([403, 429, 503])(
  'tries the alternate pairing route after relay HTTP %s',
  async (status) => {
    const origin = 'https://primary.example.com';
    const backup = 'https://backup.example.com';
    const openSocket = vi.fn<HostCarrier['openSocket']>((url, events) => {
      queueMicrotask(() =>
        events.closed(url.startsWith('wss://primary.') ? `http-${status}` : 'offline'),
      );
      return { send() {}, close() {} };
    });
    const result = await redeemPairing({
      carrier: { request: vi.fn(), openSocket },
      payload: {
        host: { id: 'private-host', name: 'Private Host' },
        offer: 'test-offer',
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
        routes: [origin, backup],
        encryption: {
          protocol: 'connect-noise-xk-v1',
          publicKey: 'a1'.repeat(32),
          privateRelay: { origin, additionalOrigins: [backup], token: 'c3'.repeat(32) },
        },
      },
      deviceName: 'Phone',
      confirmFingerprint: async () => true,
    });
    expect(openSocket.mock.calls.map(([url]) => new URL(url).hostname)).toEqual([
      'primary.example.com',
      'backup.example.com',
    ]);
    expect(result).toMatchObject({
      ok: false,
      code: {
        403: 'private-relay-admission-refused',
        429: 'private-relay-channel-limit',
        503: 'private-relay-computer-offline',
      }[status],
    });
  },
);
