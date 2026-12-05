import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import type { CredentialProvider, CredentialRecord } from '@deepseek-ai/dsh-credentials';
import { expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { RTCPeerConnection, StunProtocol } from 'werift';
import { createPrivateRelay } from '../../../deploy/private-relay/server.mjs';
import { createPrivateConnection } from '../src/devices/private-relay.js';
import { createPrivateTunnel } from '../src/devices/private-tunnel.js';
import { createEncryptedGateway } from '../src/devices/encrypted-gateway.js';
import { createDirectPeers, DIRECT_LABEL } from '../src/devices/direct.js';
import { directIceForRoute } from '../src/devices/direct-ice.js';
import { DEFAULT_PRIVATE_ICE, type DirectIceConfig } from '@botharness/host-protocol/direct-ice';
import { createDevicePairing } from '../src/devices/pairing.js';
import { noisePublicKey } from '@botharness/host-protocol/noise/xk';
import { attachOperationalModule, mountOperationalDatabase } from '../src/database/owner.js';
import { BOT_HARNESS_SCHEMA_PLAN } from '../src/database/schema-plan.js';
import { createTempRoot, trackTestOwner } from './helpers.js';
import { redeemPairing } from '@botharness/host-client/pairing';
import { encryptedCarrier } from '@botharness/host-client/encrypted-carrier';
import type { SavedHost } from '@botharness/host-client/hosts';
import type { HostCarrier } from '@botharness/host-protocol/carrier';
import { requestListener } from './async-listener.js';
import { memoryCredentials } from './private-tunnel-fixtures.js';

const mapping = vi.hoisted(() => ({ relay: '' }));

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

it(
  'ends direct peers with their private route run without closing peers on another route',
  { timeout: 60_000 },
  async () => {
    const owner = trackTestOwner(
      mountOperationalDatabase({
        dshHome: createTempRoot('private-host-'),
        schemaPlan: BOT_HARNESS_SCHEMA_PLAN,
      }),
    );
    const pairing = createDevicePairing({
      database: attachOperationalModule(owner, 'device-pairing'),
      hostName: 'Private Host',
    });
    const hostKey = randomBytes(32);
    const http = createServer(
      requestListener(async (request, response) => {
        let text = '';
        for await (const chunk of request) text += String(chunk);
        response.end(text);
      }),
    );
    http.listen(0, '127.0.0.1');
    await once(http, 'listening');
    const port = (http.address() as AddressInfo).port;
    const opened: string[] = [];
    const diagnostics: string[] = [];
    const directPeers = createDirectPeers({
      port: () => port,
      log: (phase, detail) => {
        diagnostics.push(phase + ' ' + detail);
        if (phase === 'open') opened.push(phase);
      },
    });
    let ice: DirectIceConfig = DEFAULT_PRIVATE_ICE;
    const answerDirect = vi.fn(directPeers.answer);
    const gateway = createEncryptedGateway({
      pairing,
      key: async () => Uint8Array.from(hostKey),
      port: () => port,
      direct: answerDirect,
      directIce: (route) => directIceForRoute(route, ice),
    });
    http.on('upgrade', (request, socket, head) => {
      void gateway.upgrade(request, socket, head);
    });
    const relay = createPrivateRelay({
      directory: createTempRoot('private-relay-'),
      bootstrap: 'a'.repeat(64),
    });
    relay.server.listen(0, '127.0.0.1');
    await once(relay.server, 'listening');
    const relayHttp = `http://127.0.0.1:${(relay.server.address() as AddressInfo).port}`;
    mapping.relay = relayHttp.replace('http', 'ws');
    const realFetch = globalThis.fetch;
    vi.stubGlobal('fetch', (url: string, init: RequestInit) =>
      realFetch(url.replace('https://relay.example.com', relayHttp), init),
    );
    const records = new Map<string, CredentialRecord>();
    const credentials: Pick<CredentialProvider, 'readRecord' | 'modifyRecord' | 'deleteRecord'> = {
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
    const connectionOptions = {
      credentials: () => credentials,
      port: () => port,
      log: () => {},
      relayBlockers: () => [],
    };
    const connection = createPrivateConnection(connectionOptions);
    const restarted = createPrivateConnection(connectionOptions);
    const customOrigin = 'https://private.example.com';
    const customCredentials = memoryCredentials();
    const customTunnel = createPrivateTunnel({
      credentials: () => customCredentials,
      port: () => port,
      fetch: (input, init) => {
        const { pathname } = new URL(String(input));
        return realFetch(`${customUpstream().replace('ws:', 'http:')}${pathname}`, init);
      },
    });
    const customUpstream = () => {
      const originPort = customTunnel.statuses().find((route) => route.id === 'custom')?.originPort;
      if (!originPort) throw new Error('missing-custom-origin-port');
      return `ws://127.0.0.1:${originPort}`;
    };
    let carrier: HostCarrier | undefined;
    let directCarrier: HostCarrier | undefined;
    let directCarrier2: HostCarrier | undefined;
    let customCarrier: HostCarrier | undefined;
    let resumedCarrier: HostCarrier | undefined;
    const peers: RTCPeerConnection[] = [];
    const originalRequest = StunProtocol.prototype.request;
    const stun = vi.spyOn(StunProtocol.prototype, 'request').mockImplementation(function (
      this: StunProtocol,
      message,
      address,
      ...rest
    ) {
      if (address[0].startsWith('stun.')) return Promise.reject(new Error('test STUN unavailable'));
      return originalRequest.call(this, message, address, ...rest);
    });
    const phoneOffer = async (phone: RTCPeerConnection) => {
      const offer = await phone.createOffer();
      for (const transport of phone.iceTransports) delete transport.connection.stunServer;
      await phone.setLocalDescription(offer);
      if (phone.iceGatheringState !== 'complete')
        await phone.iceGatheringStateChange.watch((state) => state === 'complete', 5000);
    };
    try {
      expect(await connection.claim('https://relay.example.com', 'a'.repeat(64))).toMatchObject({
        ok: true,
      });
      await vi.waitFor(() => expect(connection.status().state).toBe('connected'));
      const admission = connection.admission()!;
      const rawFor = (
        { origin, token }: { origin: string; token: string },
        upstream = () => origin.replace('https:', 'wss:'),
      ): HostCarrier => ({
        randomBytes: () => randomBytes(32),
        request: async () => {
          throw new Error('No plaintext or official requests permitted');
        },
        openSocket: (url, events, headers) => {
          const remote = origin.replace('https:', 'wss:');
          expect(url).toBe(remote + '/botharness-device/channel');
          expect(headers).toEqual({
            Authorization: 'Bearer ' + token,
            'X-BotHarness-Admission': token,
          });
          const socket = new WebSocket(url.replace(remote, upstream()), { headers });
          socket.on('open', events.open);
          socket.on('message', (data) => events.message(data.toString()));
          socket.on('close', () => events.closed('closed'));
          socket.on('error', () => events.closed('error'));
          return { send: (text) => socket.send(text), close: () => socket.terminate() };
        },
      });
      const raw = rawFor(admission);
      const pairPhone = async (
        privateRelay: { origin: string; token: string },
        carrier: HostCarrier,
        deviceName: string,
      ) => {
        const offer = pairing.createOffer();
        const result = await redeemPairing({
          deviceName,
          carrier,
          payload: {
            host: pairing.host(),
            routes: [privateRelay.origin],
            offer: offer.offer,
            expiresAt: offer.expiresAt,
            encryption: {
              protocol: 'connect-noise-xk-v1',
              publicKey: Buffer.from(noisePublicKey(hostKey)).toString('hex'),
              privateRelay,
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
      const relayPhone = await pairPhone(admission, raw, 'Relay phone');
      carrier = encryptedCarrier({
        raw,
        hostId: relayPhone.hostId,
        credential: relayPhone.credential,
        encryption: relayPhone.encryption!,
      });
      const request = () =>
        carrier!.request(
          admission.origin + '/botharness-device/api/botharness/privateInputSubmit',
          {
            method: 'POST',
            body: 'private-sentinel',
            signal: AbortSignal.timeout(3000),
          },
        );
      expect(await (await request()).text()).toBe('private-sentinel');
      const phone = new RTCPeerConnection({ iceServers: [] });
      peers.push(phone);
      const channel = phone.createDataChannel(DIRECT_LABEL, { ordered: true });
      await phoneOffer(phone);
      const signaled = await carrier.request(admission.origin + '/botharness-device/direct', {
        method: 'POST',
        body: JSON.stringify({ offer: phone.localDescription!.sdp }),
        signal: AbortSignal.timeout(10_000),
      });
      const answer = JSON.parse(await signaled.text()) as { ok: boolean; answer: string };
      expect(answer.ok).toBe(true);
      expect(answerDirect).toHaveBeenLastCalledWith(expect.objectContaining({ iceServers: [] }));
      expect(stun.mock.calls.filter(([, address]) => address[0].startsWith('stun.'))).toEqual([]);
      await phone.setRemoteDescription({ type: 'answer', sdp: answer.answer });
      if (channel.readyState !== 'open')
        await channel.stateChanged.watch((state) => state === 'open', 10_000);
      await vi.waitFor(() => expect(directPeers.status()).toMatchObject({ peers: 1, open: 1 }));
      const direct: HostCarrier = {
        ...raw,
        openSocket: (_url, events) => {
          const unsubscribe = channel.onMessage.subscribe((data) => events.message(String(data)));
          channel.stateChanged.subscribe((state) => {
            if (state === 'closed') events.closed('direct-closed');
          });
          queueMicrotask(events.open);
          return {
            send: (text) => channel.send(text),
            close: () => unsubscribe.unSubscribe(),
          };
        },
      };
      directCarrier = encryptedCarrier({
        raw: direct,
        hostId: relayPhone.hostId,
        credential: relayPhone.credential,
        encryption: relayPhone.encryption!,
      });
      const viaDirect = () =>
        directCarrier!.request(
          admission.origin + '/botharness-device/api/botharness/privateInputSubmit',
          { method: 'POST', body: 'direct-sentinel', signal: AbortSignal.timeout(3000) },
        );
      expect(await (await viaDirect()).text()).toBe('direct-sentinel');
      const refused = await carrier.request(admission.origin + '/botharness-device/direct', {
        method: 'POST',
        body: JSON.stringify({ offer: 'not-sdp' }),
        signal: AbortSignal.timeout(3000),
      });
      expect(JSON.parse(await refused.text())).toEqual({ ok: false, code: 'direct-invalid' });
      ice = { kind: 'enabled', stunServers: ['stun:stun.example.com:3480'] };
      const upgrade = (phone: SavedHost, raw: HostCarrier, stunServers: string[]) =>
        encryptedCarrier({
          raw: {
            ...raw,
            openDirect: async (signal, iceServers) => {
              expect(iceServers).toEqual(stunServers);
              const pc = new RTCPeerConnection({ iceServers: [] });
              peers.push(pc);
              const dc = pc.createDataChannel(DIRECT_LABEL, { ordered: true });
              await phoneOffer(pc);
              await pc.setRemoteDescription({
                type: 'answer',
                sdp: await signal(pc.localDescription!.sdp),
              });
              if (dc.readyState !== 'open')
                await dc.stateChanged.watch((state) => state === 'open', 10_000);
              return (events) => {
                dc.onMessage.subscribe((data) => events.message(String(data)));
                dc.stateChanged.subscribe((state) => {
                  if (state === 'closed') events.closed('direct-closed');
                });
                queueMicrotask(events.open);
                return { send: (text) => dc.send(text), close: () => dc.close() };
              };
            },
          },
          hostId: phone.hostId,
          credential: phone.credential,
          encryption: phone.encryption!,
        });
      const upgraded = upgrade(relayPhone, raw, ['stun:stun.example.com:3480']);
      directCarrier2 = upgraded;
      const viaUpgraded = () =>
        upgraded.request(
          admission.origin + '/botharness-device/api/botharness/privateInputSubmit',
          {
            method: 'POST',
            body: 'upgraded-sentinel',
            signal: AbortSignal.timeout(3000),
          },
        );
      expect(await (await viaUpgraded()).text()).toBe('upgraded-sentinel');
      await vi.waitFor(() => expect(opened).toHaveLength(2), { timeout: 15_000 });
      expect(diagnostics).toEqual([
        expect.stringMatching(/^answered peer=1 elapsedMs=\d+$/u),
        expect.stringMatching(/^open peer=1 elapsedMs=\d+$/u),
        expect.stringMatching(
          /^closed peer=1 cause=replaced initiator=host prior=open elapsedMs=\d+ replacing=2$/u,
        ),
        expect.stringMatching(/^answered peer=2 elapsedMs=\d+$/u),
        expect.stringMatching(/^open peer=2 elapsedMs=\d+$/u),
      ]);
      expect(answerDirect).toHaveBeenLastCalledWith(
        expect.objectContaining({ iceServers: ['stun:stun.example.com:3480'] }),
      );
      expect(
        new Set(
          stun.mock.calls
            .map(([, address]) => address[0])
            .filter((host) => host.startsWith('stun.')),
        ),
      ).toEqual(new Set(['stun.example.com']));
      await vi.waitFor(() => expect(directPeers.status()).toMatchObject({ peers: 1, open: 1 }));
      expect(await (await viaUpgraded()).text()).toBe('upgraded-sentinel');

      expect(await customTunnel.add({ mode: 'ingress', origin: customOrigin })).toMatchObject({
        ok: true,
      });
      await vi.waitFor(() => expect(customTunnel.admissions()).toHaveLength(1));
      const customAdmission = customTunnel.admissions()[0]!;
      const customRaw = rawFor(customAdmission, customUpstream);
      const customPhone = await pairPhone(customAdmission, customRaw, 'Custom route phone');
      customCarrier = upgrade(customPhone, customRaw, ['stun:stun.example.com:3480']);
      const marker = (transport: HostCarrier, origin: string) =>
        transport.request(origin + '/botharness-device/api/botharness/privateInputSubmit', {
          method: 'POST',
          body: 'route-sentinel',
          signal: AbortSignal.timeout(3000),
        });
      expect(await (await marker(customCarrier, customOrigin)).text()).toBe('route-sentinel');
      await vi.waitFor(() =>
        expect(directPeers.status().devices).toEqual([relayPhone.deviceId, customPhone.deviceId]),
      );
      const original = answerDirect.mock.calls.find(
        ([input]) => input.deviceId === relayPhone.deviceId && input.iceServers.length !== 0,
      )?.[0];
      const stoppedAt = performance.now();
      connection.close();
      await vi.waitFor(() => {
        expect(
          directPeers.status().devices,
          JSON.stringify({
            elapsedMs: Math.round(performance.now() - stoppedAt),
            diagnostics,
          }),
        ).toEqual([customPhone.deviceId]);
      });
      expect(diagnostics.at(-1)).toMatch(
        /^closed peer=2 cause=route-stopped initiator=host prior=open /u,
      );
      expect(await (await marker(customCarrier, customOrigin)).text()).toBe('route-sentinel');

      await restarted.restore();
      await vi.waitFor(() => expect(restarted.status().state).toBe('connected'));
      expect(directPeers.status().devices).toEqual([customPhone.deviceId]);
      resumedCarrier = upgrade(relayPhone, raw, ['stun:stun.example.com:3480']);
      expect(await (await marker(resumedCarrier, admission.origin)).text()).toBe('route-sentinel');
      await vi.waitFor(() =>
        expect(directPeers.status().devices).toEqual([customPhone.deviceId, relayPhone.deviceId]),
      );
      if (!original?.route) throw new Error('missing-original-route-run');
      expect(await directPeers.answer({ ...original })).toEqual({
        ok: false,
        code: 'direct-failed',
      });

      expect(await customTunnel.stop('custom')).toMatchObject({ ok: true });
      expect(directPeers.status().devices).toEqual([relayPhone.deviceId]);
      expect(await (await marker(resumedCarrier, admission.origin)).text()).toBe('route-sentinel');
      pairing.revoke(relayPhone.deviceId);
      await expect(marker(resumedCarrier, admission.origin)).rejects.toThrow();
      await vi.waitFor(() => expect(directPeers.status().open).toBe(0));
    } finally {
      stun.mockRestore();
      directCarrier?.close?.();
      directCarrier2?.close?.();
      customCarrier?.close?.();
      resumedCarrier?.close?.();
      for (const peer of peers) await peer.close();
      directPeers.close();
      carrier?.close?.();
      connection.close();
      restarted.close();
      await customTunnel.close();
      gateway.close();
      relay.close();
      http.closeAllConnections();
      http.close();
      vi.unstubAllGlobals();
    }
  },
);
