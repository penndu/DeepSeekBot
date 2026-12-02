import { randomBytes } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { ConnectChannel } from '@botharness/host-protocol/noise/channel';
import { noisePublicKey } from '@botharness/host-protocol/noise/xk';
import { pairHost, updatePairedRoutes } from '@botharness/host-client/pairing';
import { encryptedCarrier } from '@botharness/host-client/encrypted-carrier';
import type { HostCarrier } from '@botharness/host-protocol/carrier';
import { parseSavedHost, serializeSavedHost, type SavedHost } from '@botharness/host-client/hosts';
import { deviceRelayToken, PRIVATE_RELAY_V3 } from '@botharness/host-protocol/private-relay';
import { isLanRoute } from '@botharness/host-protocol/route';

it('updates scanned Tailscale addresses over pinned encryption with the existing device credential', async () => {
  const key = randomBytes(32);
  const host: SavedHost = {
    hostId: 'host',
    hostName: 'Studio',
    deviceId: 'existing',
    credential: 'existing.secret',
    routes: ['https://old.ts.net'],
    encryption: {
      protocol: 'connect-noise-xk-v1',
      hostKey: Buffer.from(noisePublicKey(key)).toString('hex'),
      deviceKey: randomBytes(32).toString('hex'),
    },
  };
  const payload = {
    host: { id: 'host', name: 'Studio' },
    offer: 'unused',
    routes: ['https://new.ts.net:8443'],
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    encryption: { protocol: 'connect-noise-xk-v1' as const, publicKey: host.encryption!.hostKey },
  };
  const admitted: string[] = [];
  const raw: HostCarrier = {
    request: vi.fn(),
    openSocket(_url, events) {
      const peer = new ConnectChannel({
        role: 'responder',
        hostId: 'host',
        staticKey: key,
        ephemeralKey: randomBytes(32),
        hostKey: noisePublicKey(key),
      });
      const reply = (value: unknown) => {
        for (const frame of peer.send(JSON.stringify(value)))
          queueMicrotask(() => events.message(frame));
      };
      queueMicrotask(events.open);
      return {
        send(wire) {
          const result = peer.receive(wire);
          if (result.reply) queueMicrotask(() => events.message(result.reply!));
          if (!result.message) return;
          const value = JSON.parse(result.message);
          if (value.type === 'admit') {
            admitted.push(value.credential);
            reply({ type: 'admitted' });
          }
          if (value.type === 'request') {
            expect(value.path).toBe('/botharness-device/api/botharness/devices');
            reply({
              type: 'response',
              id: value.id,
              status: 200,
              body: btoa(
                JSON.stringify({
                  host: payload.host,
                  connect: { encryption: payload.encryption },
                  routes: { routes: [] },
                }),
              ),
            });
          }
          reply({ type: 'ack', credit: value.credit });
        },
        close: () => peer.close(),
      };
    },
  };
  const result = await updatePairedRoutes(host, payload, raw);
  expect(result).toMatchObject({
    ok: true,
    host: {
      deviceId: host.deviceId,
      credential: host.credential,
      encryption: host.encryption,
      routes: ['https://new.ts.net:8443', 'https://old.ts.net'],
    },
  });
  expect(admitted).toEqual([host.credential]);
  expect(raw.request).not.toHaveBeenCalled();
  expect(
    await updatePairedRoutes(
      host,
      { ...payload, encryption: { ...payload.encryption, publicKey: 'ff'.repeat(32) } },
      raw,
    ),
  ).toEqual({ ok: false, code: 'host-key-changed', detail: 'link:host-key-changed' });
  expect(host.routes).toEqual(['https://old.ts.net']);
});

function privatePeer(
  key: Buffer,
  payload: { host: { id: string; name: string } },
  invitation?: { offer: string; token: string; deviceId: string; credential: string },
) {
  const sockets: { url: string; headers?: Record<string, string> }[] = [];
  const admitted: string[] = [];
  const raw: HostCarrier = {
    request: vi.fn(),
    openSocket(url, events, headers) {
      sockets.push({ url, ...(headers ? { headers } : {}) });
      if (invitation && headers?.Authorization !== `Bearer ${invitation.token}`) {
        queueMicrotask(() => events.closed(`Expected HTTP 101 response but was '403 Forbidden'`));
        return { send: vi.fn(), close: vi.fn() };
      }
      const peer = new ConnectChannel({
        role: 'responder',
        route: isLanRoute(url.replace(/^ws/u, 'http')) ? 'lan' : 'connect',
        hostId: 'host',
        staticKey: key,
        ephemeralKey: randomBytes(32),
        hostKey: noisePublicKey(key),
      });
      const reply = (value: unknown) => {
        for (const frame of peer.send(JSON.stringify(value)))
          queueMicrotask(() => events.message(frame));
      };
      queueMicrotask(events.open);
      return {
        send(wire) {
          let result;
          try {
            result = peer.receive(wire);
          } catch {
            queueMicrotask(() => events.closed('channel-authentication-failed'));
            return;
          }
          if (result.reply) queueMicrotask(() => events.message(result.reply!));
          if (!result.message) return;
          const value = JSON.parse(result.message);
          if (value.type === 'admit') {
            admitted.push(value.credential);
            reply({ type: 'admitted' });
          }
          if (value.type === 'pair' && invitation) {
            expect(value.offer).toBe(invitation.offer);
            reply({
              type: 'paired',
              host: payload.host,
              deviceId: invitation.deviceId,
              credential: invitation.credential,
            });
          }
          if (value.type === 'request')
            reply({
              type: 'response',
              id: value.id,
              status: 200,
              body: btoa(
                JSON.stringify({
                  host: payload.host,
                  connect: {
                    encryption: { publicKey: Buffer.from(noisePublicKey(key)).toString('hex') },
                  },
                  routes: { routes: [] },
                }),
              ),
            });
          reply({ type: 'ack', credit: value.credit });
        },
        close: () => peer.close(),
      };
    },
  };
  return { raw, sockets, admitted };
}

it('keeps readable loopback updates and refuses an update that would corrupt a local tunnel pairing', async () => {
  const key = randomBytes(32);
  const host = { id: 'host', name: 'Studio' };
  const loopback = 'http://127.0.0.1:32451';
  const publicKey = Buffer.from(noisePublicKey(key)).toString('hex');
  const protocol = 'connect-noise-xk-v1';
  const payload = {
    host,
    offer: 'unused',
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    routes: [loopback],
    encryption: { protocol, publicKey, loopback: 'encrypted' },
  } as const;
  const saved = {
    hostId: host.id,
    hostName: host.name,
    deviceId: 'existing',
    credential: 'existing.secret',
    routes: ['https://studio.example.ts.net'],
    encryption: { protocol, hostKey: publicKey, deviceKey: randomBytes(32).toString('hex') },
  } satisfies SavedHost;
  const ordinary = await updatePairedRoutes(
    saved,
    { ...payload, routes: [...payload.routes] },
    privatePeer(key, payload).raw,
  );
  expect(ordinary).toMatchObject({
    ok: true,
    host: { ...saved, routes: [loopback, ...saved.routes] },
  });

  const tunnel: SavedHost = {
    ...saved,
    routes: [loopback],
    encryption: { ...saved.encryption, loopback: 'encrypted' },
  };
  const lanCode = {
    ...payload,
    routes: ['http://192.168.1.2:32451'],
    encryption: { protocol: payload.encryption.protocol, publicKey },
  };
  expect(await updatePairedRoutes(tunnel, lanCode, privatePeer(key, payload).raw)).toEqual({
    ok: false,
    code: 'local-tunnel-route-required',
  });
  expect(
    await updatePairedRoutes(
      tunnel,
      { ...payload, routes: [loopback] },
      privatePeer(key, payload).raw,
    ),
  ).toEqual({ ok: true, host: tunnel });
});

it.each([undefined, PRIVATE_RELAY_V3])(
  'keeps a private pairing and its scanned LAN route after reload (relay protocol %s)',
  async (protocol) => {
    const key = randomBytes(32);
    const origin = 'https://relay.example.com';
    const lan = 'http://192.168.1.2:32451';
    const invitation = {
      offer: 'private-offer',
      token: 'cd'.repeat(32),
      deviceId: 'A'.repeat(22),
      credential: `${'A'.repeat(22)}.${'B'.repeat(43)}`,
    };
    const host = { id: 'host', name: 'Studio' };
    const encryption = {
      protocol: 'connect-noise-xk-v1' as const,
      publicKey: Buffer.from(noisePublicKey(key)).toString('hex'),
    };
    const payload = {
      v: 1,
      host,
      offer: invitation.offer,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      routes: [origin],
      encryption: {
        ...encryption,
        privateRelay: { origin, token: invitation.token, ...(protocol ? { protocol } : {}) },
      },
    };
    const link = `deepseekbot://pair?p=${Buffer.from(JSON.stringify(payload)).toString('base64url')}`;
    const peer = privatePeer(key, payload, invitation);
    const save = vi.fn<(host: SavedHost) => Promise<void>>();
    expect(
      await pairHost({
        text: link,
        method: 'qr',
        deviceName: 'Phone',
        carrier: peer.raw,
        save,
        telemetry: { pairing: () => ({ finish: vi.fn() }) },
      }),
    ).toEqual({ ok: true });
    const paired = save.mock.calls[0]![0];
    const direct = privatePeer(key, payload);
    const updated = await updatePairedRoutes(
      paired,
      { ...payload, encryption, routes: [lan] },
      direct.raw,
    );
    expect(direct.sockets).toEqual([{ url: 'ws://192.168.1.2:32451/botharness-device/channel' }]);
    expect(direct.admitted).toEqual([paired.credential]);
    expect(direct.raw.request).not.toHaveBeenCalled();
    expect(updated.ok).toBe(true);
    if (!updated.ok) throw new Error(updated.code);
    const restored = parseSavedHost(JSON.parse(JSON.stringify(serializeSavedHost(updated.host))));
    expect(restored).toMatchObject({
      hostId: paired.hostId,
      credential: paired.credential,
      encryption: paired.encryption,
      routes: expect.arrayContaining([origin, lan]),
    });
    if (!restored) throw new Error('pairing missing after reload');
    const reopened = privatePeer(key, payload);
    const carrier = encryptedCarrier({ ...restored, raw: reopened.raw });
    try {
      for (const route of restored.routes) {
        const response = await carrier.request(
          `${route}/botharness-device/api/botharness/devices`,
          {
            method: 'GET',
            signal: AbortSignal.timeout(2000),
          },
        );
        expect(response.status).toBe(200);
      }
      const privateToken =
        protocol === PRIVATE_RELAY_V3
          ? deviceRelayToken(origin, paired.credential)
          : invitation.token;
      expect(reopened.sockets).toEqual([
        { url: 'ws://192.168.1.2:32451/botharness-device/channel' },
        {
          url: 'wss://relay.example.com/botharness-device/channel',
          headers: expect.objectContaining({ Authorization: `Bearer ${privateToken}` }),
        },
      ]);
      expect(reopened.admitted).toEqual([paired.credential, paired.credential]);
      expect(reopened.raw.request).not.toHaveBeenCalled();
    } finally {
      carrier.close?.();
    }
  },
);

it('redeems a fresh v3 code for the same Host without probing the revoked bearer', async () => {
  const key = randomBytes(32);
  const origin = 'https://relay.example.com';
  const hostKey = Buffer.from(noisePublicKey(key)).toString('hex');
  const protocol = 'connect-noise-xk-v1';
  const oldDeviceId = 'A'.repeat(22);
  const oldCredential = `${oldDeviceId}.${'B'.repeat(43)}`;
  const saved: SavedHost = {
    hostId: 'host',
    hostName: 'Studio',
    deviceId: oldDeviceId,
    credential: oldCredential,
    routes: [origin],
    encryption: {
      protocol,
      hostKey,
      deviceKey: randomBytes(32).toString('hex'),
      privateRelay: { origin, token: 'ab'.repeat(32), protocol: PRIVATE_RELAY_V3 },
    },
  };
  const newDeviceId = 'C'.repeat(22);
  const invitation = {
    offer: 'fresh-offer',
    token: 'cd'.repeat(32),
    deviceId: newDeviceId,
    credential: `${newDeviceId}.${'D'.repeat(43)}`,
  };
  const payload = {
    v: 1,
    host: { id: saved.hostId, name: saved.hostName },
    offer: invitation.offer,
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    routes: [origin],
    encryption: {
      protocol,
      publicKey: hostKey,
      privateRelay: { origin, token: invitation.token, protocol: PRIVATE_RELAY_V3 },
    },
  };
  const deviceKey = randomBytes(32).toString('hex');
  const link = (value: typeof payload) =>
    `deepseekbot://pair?p=${Buffer.from(JSON.stringify(value)).toString('base64url')}`;
  const { raw, sockets, admitted } = privatePeer(key, payload, invitation);
  const save = vi.fn<(host: SavedHost) => Promise<void>>();
  const options = {
    existing: (hostId: string) => (hostId === saved.hostId ? saved : undefined),
    method: 'qr',
    deviceName: 'Phone',
    deviceKey,
    carrier: raw,
    save,
    telemetry: { pairing: () => ({ finish: vi.fn() }) },
  } satisfies Omit<Parameters<typeof pairHost>[0], 'text'>;

  expect(
    await pairHost({
      ...options,
      text: link({ ...payload, encryption: { ...payload.encryption, publicKey: 'ff'.repeat(32) } }),
    }),
  ).toMatchObject({ ok: false, code: 'host-key-changed' });
  expect(sockets).toEqual([]);
  expect(save).not.toHaveBeenCalled();

  expect(await pairHost({ ...options, text: link(payload) })).toEqual({ ok: true });
  expect(invitation.token).not.toBe(deviceRelayToken(origin, oldCredential));
  expect(sockets.map((socket) => socket.headers?.Authorization)).toEqual([
    `Bearer ${invitation.token}`,
  ]);
  expect(admitted).toEqual([]);
  expect(save).toHaveBeenCalledExactlyOnceWith({
    ...saved,
    deviceId: invitation.deviceId,
    credential: invitation.credential,
    encryption: { hostKey, protocol, deviceKey, privateRelay: payload.encryption.privateRelay },
  });
});

it.each([false, true])(
  'moves a private-tunnel phone to bounded scanned addresses after pinned admission (two routes: %s)',
  async (twoRoutes) => {
    const additionalOrigins = twoRoutes ? ['https://custom.example.com'] : [];
    const extra = twoRoutes ? { additionalOrigins } : {};
    const key = randomBytes(32);
    const hostKey = Buffer.from(noisePublicKey(key)).toString('hex');
    const token = 'a'.repeat(64);
    const host: SavedHost = {
      hostId: 'host',
      hostName: 'Studio',
      deviceId: 'existing',
      credential: 'existing.secret',
      routes: ['https://old-quick.trycloudflare.com', ...additionalOrigins],
      encryption: {
        protocol: 'connect-noise-xk-v1',
        hostKey,
        deviceKey: randomBytes(32).toString('hex'),
        privateRelay: { origin: 'https://old-quick.trycloudflare.com', token, ...extra },
      },
    };
    const origin = 'https://new-quick.trycloudflare.com';
    const payload = {
      host: { id: 'host', name: 'Studio' },
      offer: 'unused',
      routes: [origin],
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      encryption: {
        protocol: 'connect-noise-xk-v1' as const,
        publicKey: hostKey,
        privateRelay: { origin, token, ...extra },
      },
    };
    const real = privatePeer(key, payload);
    const result = await updatePairedRoutes(host, payload, real.raw);
    expect(result).toMatchObject({
      ok: true,
      host: {
        deviceId: 'existing',
        credential: 'existing.secret',
        routes: [origin, ...additionalOrigins],
        encryption: { hostKey, privateRelay: { origin, token, ...extra } },
      },
    });
    expect(real.admitted).toEqual(['existing.secret']);
    expect(real.sockets[0]).toEqual({
      url: `${origin.replace('https', 'wss')}/botharness-device/channel`,
      headers: { Authorization: `Bearer ${token}`, 'X-BotHarness-Admission': token },
    });

    const impostor = privatePeer(randomBytes(32), payload);
    expect(await updatePairedRoutes(host, payload, impostor.raw)).toMatchObject({ ok: false });
    expect(impostor.admitted).toEqual([]);

    expect(
      await updatePairedRoutes(
        host,
        { ...payload, routes: [origin, 'https://other.example.com'] },
        real.raw,
      ),
    ).toEqual({ ok: false, code: 'no-route' });
    expect(host.routes).toEqual(['https://old-quick.trycloudflare.com', ...additionalOrigins]);
  },
);
