import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { WebSocket, WebSocketServer } from 'ws';
import { createEncryptedGateway } from '../src/devices/encrypted-gateway.js';
import { createDeviceGateway } from '../src/features/environments/gateway.js';
import { ConnectChannel } from '@botharness/host-protocol/noise/channel';
import { noisePublicKey } from '@botharness/host-protocol/noise/xk';
import { createDevicePairing } from '../src/devices/pairing.js';
import { attachOperationalModule, mountOperationalDatabase } from '../src/database/owner.js';
import { BOT_HARNESS_SCHEMA_PLAN } from '../src/database/schema-plan.js';
import { createTempRoot, trackTestOwner } from './helpers.js';
import { requestListener } from './async-listener.js';

export async function endpointFixture(
  options: Pick<
    Parameters<typeof createEncryptedGateway>[0],
    'route' | 'localVideo' | 'voiceCall' | 'changed' | 'callDiagnostic'
  > & { onRevoked?: (deviceId: string, departed?: Promise<void>) => void } = {},
) {
  const owner = trackTestOwner(
    mountOperationalDatabase({
      dshHome: createTempRoot('noise-endpoint-'),
      schemaPlan: BOT_HARNESS_SCHEMA_PLAN,
    }),
  );
  const pairing = createDevicePairing({
    database: attachOperationalModule(owner, 'device-pairing'),
    hostName: 'Host',
    ...(options.onRevoked ? { onRevoked: options.onRevoked } : {}),
  });
  const hostKey = randomBytes(32),
    deviceKey = randomBytes(32);
  const publicKey = Buffer.from(noisePublicKey(deviceKey)).toString('hex');
  const offer = pairing.createOffer();
  pairing.requestKey({ offer: offer.offer, publicKey });
  pairing.approveKey(offer.receipt, publicKey);
  const paired = pairing.redeem({ offer: offer.offer, publicKey });
  if (!paired.ok) throw new Error('pairing failed');
  const effects: string[] = [];
  const server = createServer(
    requestListener(async (request, response) => {
      if (request.url === '/botharness-device/api/voice/call')
        return direct.handle(request, response);
      let body = '';
      for await (const chunk of request) body += String(chunk);
      effects.push(body);
      if (body.startsWith('big-')) response.end('x'.repeat(4 * 1024 * 1024 + 1));
      else if (body.startsWith('part-')) response.write(body);
      else if (!body.startsWith('hold-')) response.end(body);
    }),
  );
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  const direct = createDeviceGateway({
    pairing,
    port: () => port,
    authenticatedUrl: (url) => url,
    ...(options.voiceCall ? { voiceCall: options.voiceCall } : {}),
  });
  const gateway = createEncryptedGateway({
    ...options,
    pairing,
    key: async () => Uint8Array.from(hostKey),
    port: () => port,
  });
  const streams = new WebSocketServer({ noServer: true });
  server.on('upgrade', (req, socket, head) => {
    if (req.url === '/botharness-device/api/remote.mux') {
      streams.handleUpgrade(req, socket, head, (peer) => {
        peer.on('message', (data) => peer.send(data.toString()));
      });
    } else void gateway.upgrade(req, socket, head);
  });
  const peers: { socket: WebSocket; channel: ConnectChannel }[] = [];
  const connect = async (key = deviceKey, expectedHostKey = noisePublicKey(hostKey)) => {
    const channel = new ConnectChannel({
      route: options.route ?? 'connect',
      role: 'initiator',
      hostId: pairing.host().id,
      staticKey: key,
      ephemeralKey: randomBytes(32),
      hostKey: expectedHostKey,
    });
    const socket = new WebSocket(`ws://127.0.0.1:${port}/botharness-device/channel`);
    peers.push({ socket, channel });
    const answers: Record<string, unknown>[] = [];
    const waiters: ((value: Record<string, unknown>) => void)[] = [];
    const closed = new Promise<string>((resolve) =>
      socket.once('close', (_code, reason) => resolve(reason.toString())),
    );
    const frames = (value: unknown) => channel.send(JSON.stringify(value));
    const send = (value: unknown) => {
      for (const wire of frames(value)) socket.send(wire);
    };
    socket.on('message', (data) => {
      const result = channel.receive(data.toString());
      if (result.reply) socket.send(result.reply);
      if (result.ready) send({ type: 'admit', credential: paired.credential });
      if (result.message) {
        const value = JSON.parse(result.message) as Record<string, unknown>;
        const waiter = waiters.shift();
        if (waiter) waiter(value);
        else answers.push(value);
      }
    });
    await new Promise<void>((resolve, reject) => {
      socket.once('open', resolve);
      socket.once('error', reject);
    });
    socket.send(channel.start());
    const next = () =>
      answers.length
        ? Promise.resolve(answers.shift()!)
        : new Promise<Record<string, unknown>>((resolve) => waiters.push(resolve));
    return { socket, channel, frames, send, next, closed };
  };
  return {
    effects,
    connect,
    pairing,
    deviceId: paired.device.id,
    async httpCall(kind: string) {
      const response = await fetch(`http://127.0.0.1:${port}/botharness-device/api/voice/call`, {
        method: 'POST',
        headers: {
          authorization: `Device ${paired.credential}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ kind, callId: 'call-a123', slug: 'mira' }),
      });
      return response.json();
    },
    async close() {
      for (const { socket, channel } of peers) {
        socket.terminate();
        channel.close();
      }
      gateway.close();
      for (const peer of streams.clients) peer.terminate();
      streams.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

export const endpointRequest = (id: string) => ({
  type: 'request',
  id,
  method: 'POST',
  path: '/botharness-device/api/botharness/privateInputSubmit',
  body: `effect-${id}`,
});
