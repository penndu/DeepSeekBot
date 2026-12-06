import {
  createServer as createHttpServer,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
import { createServer as createTcpServer, connect, type Socket } from 'node:net';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import type { CredentialProvider, CredentialRecord } from '@deepseek-ai/dsh-credentials';
import { WebSocket } from 'ws';
import { createPrivateRelay } from '../../../deploy/private-relay/server.mjs';
import { createPrivateConnection } from '../src/devices/private-relay.js';
import { createEncryptedGateway } from '../src/devices/encrypted-gateway.js';
import { createDevicePairing } from '../src/devices/pairing.js';
import { createDevicesHttp, DEVICES_PATH } from '../src/devices/http.js';
import { noisePublicKey } from '@botharness/host-protocol/noise/xk';
import { attachOperationalModule, mountOperationalDatabase } from '../src/database/owner.js';
import { BOT_HARNESS_SCHEMA_PLAN } from '../src/database/schema-plan.js';
import { createTempRoot, trackTestOwner } from './helpers.js';
import { redeemPairing } from '@botharness/host-client/pairing';
import { encryptedCarrier } from '@botharness/host-client/encrypted-carrier';
import type { HostCarrier } from '@botharness/host-protocol/carrier';

export interface LinkShape {
  bytesPerSecond: number;
  latencyMs: number;
}

export async function shapedProxy(target: { host: string; port: number }, down: LinkShape) {
  const sockets = new Set<Socket>();
  const BUFFER = 128 * 1024;
  const server = createTcpServer((phone) => {
    const relay = connect(target.port, target.host);
    sockets.add(phone).add(relay);
    const queue: Buffer[] = [];
    let queued = 0;
    let closed = false;
    const end = () => {
      if (closed) return;
      closed = true;
      clearInterval(pump);
      phone.destroy();
      relay.destroy();
    };
    const TICK = 10;
    const pump = setInterval(() => {
      let budget = Math.ceil((down.bytesPerSecond * TICK) / 1000);
      while (budget > 0 && queue.length > 0) {
        const head = queue[0]!;
        const part = head.subarray(0, budget);
        budget -= part.length;
        queued -= part.length;
        if (part.length === head.length) queue.shift();
        else queue[0] = head.subarray(part.length);
        const copy = Buffer.from(part);
        setTimeout(() => closed || phone.write(copy), down.latencyMs);
      }
      if (queued < BUFFER / 2 && relay.isPaused()) relay.resume();
    }, TICK);
    relay.on('data', (chunk: Buffer) => {
      queue.push(chunk);
      queued += chunk.length;
      if (queued > BUFFER) relay.pause();
    });
    phone.on('data', (chunk: Buffer) => {
      setTimeout(() => closed || relay.write(chunk), down.latencyMs);
    });
    phone.on('close', end).on('error', end);
    relay.on('close', end).on('error', end);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    port: (server.address() as AddressInfo).port,
    close: async () => {
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

async function startRelay(binary: string | undefined) {
  const directory = createTempRoot('relay-load-');
  if (!binary) {
    const relay = createPrivateRelay({ directory, bootstrap: 'a'.repeat(64) });
    relay.server.listen(0, '127.0.0.1');
    await once(relay.server, 'listening');
    return {
      origin: `http://127.0.0.1:${(relay.server.address() as AddressInfo).port}`,
      close: () => relay.close(),
    };
  }
  writeFileSync(join(directory, 'bootstrap.secret'), 'a'.repeat(64), { mode: 0o600 });
  const child = spawn(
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
  let startup = '';
  const address = await new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Go relay did not start')), 10_000);
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
      startup = (startup + chunk).slice(-4096);
      const found = /relay listening on (127\.0\.0\.1:[1-9]\d*) \(/u.exec(startup)?.[1];
      if (found) {
        clearTimeout(timer);
        resolve(found);
      }
    });
    child.once('exit', () => reject(new Error(`Go relay exited: ${startup}`)));
  });
  return {
    origin: `http://${address}`,
    close: async () => {
      if (child.exitCode !== null) return;
      const closed = once(child, 'close');
      child.kill();
      await closed;
    },
  };
}

export async function relayPhoneFixture(options: {
  binary?: string;
  handler(request: IncomingMessage, body: string, response: ServerResponse): void;
  phoneLink: LinkShape;
  mapRelay(url: string): void;
  stubFetch(map: (url: string) => string): void;
}) {
  const owner = trackTestOwner(
    mountOperationalDatabase({
      dshHome: createTempRoot('relay-load-host-'),
      schemaPlan: BOT_HARNESS_SCHEMA_PLAN,
    }),
  );
  let connection: ReturnType<typeof createPrivateConnection> | undefined;
  const events: string[] = [];
  const pairing = createDevicePairing({
    database: attachOperationalModule(owner, 'device-pairing'),
    hostName: 'Relay load Host',
    onPaired: () => void connection?.syncAdmissions(),
    onRelayCapabilityChanged: () => void connection?.syncAdmissions(),
  });
  const relay = await startRelay(options.binary);
  const hostKey = randomBytes(32);
  const http = createHttpServer((request, response) => {
    let body = '';
    request.setEncoding('utf8');
    request.on('data', (chunk: string) => (body += chunk));
    request.on('end', () => options.handler(request, body, response));
  });
  http.listen(0, '127.0.0.1');
  await once(http, 'listening');
  const port = (http.address() as AddressInfo).port;
  const gateway = createEncryptedGateway({
    pairing,
    key: async () => Uint8Array.from(hostKey),
    port: () => port,
  });
  http.on('upgrade', (request, socket, head) => void gateway.upgrade(request, socket, head));
  options.mapRelay(relay.origin.replace('http', 'ws'));
  options.stubFetch((url) => url.replace('https://relay.example.com', relay.origin));
  const relayUrl = new URL(relay.origin);
  const proxy = await shapedProxy(
    { host: relayUrl.hostname, port: Number(relayUrl.port) },
    options.phoneLink,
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
  connection = createPrivateConnection({
    credentials: () => credentials,
    port: () => port,
    log: (event: string) => {
      events.push(event);
      if (process.env.BOTHARNESS_RELAY_PROBE_LOG) process.stderr.write(`[host] ${event}\n`);
    },
    deviceTokens: pairing.relayTokens,
    relayBlockers: pairing.relayBlockers,
    clearRelayOffers: pairing.clearRelayOffers,
    pauseRelayOffers: pairing.pauseRelayOffers,
  });
  const origin = 'https://relay.example.com';
  const management = createDevicesHttp({
    pairing,
    routes: async () => ({ routes: [], tailscale: 'missing', serveCommand: '' }),
    privateConnection: connection,
  });
  const claimed = await management(
    new Request('http://localhost' + DEVICES_PATH + '/private', {
      method: 'POST',
      body: JSON.stringify({ origin, bootstrap: 'a'.repeat(64), confirm: true }),
    }),
  );
  if (claimed.status !== 200) throw new Error(`claim failed: ${await claimed.text()}`);
  for (let tries = 0; connection.status().state !== 'connected'; tries++) {
    if (tries > 100) throw new Error('private relay never connected');
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  const publicKey = Buffer.from(noisePublicKey(hostKey)).toString('hex');
  const sockets = new Set<WebSocket>();
  const raw: HostCarrier = {
    randomBytes: () => randomBytes(32),
    request: async () => {
      throw new Error('No plaintext requests');
    },
    openSocket: (url, events, headers) => {
      const shaped = url.replace('wss://relay.example.com', `ws://127.0.0.1:${proxy.port}`);
      const socket = new WebSocket(shaped, { headers });
      sockets.add(socket);
      socket.on('open', events.open);
      socket.on('message', (data) => events.message(data.toString()));
      socket.on('close', () => events.closed('closed'));
      socket.on('error', () => events.closed('error'));
      return { send: (text) => socket.send(text), close: () => socket.terminate() };
    },
  };
  const offer = pairing.createOffer({ relayOrigin: origin });
  const invitation = await connection.pairingAdmission(offer.expiresAt);
  if (!invitation) throw new Error('no relay invitation');
  const redeemed = await redeemPairing({
    deviceName: 'Relay load phone',
    carrier: raw,
    payload: {
      host: pairing.host(),
      routes: [invitation.origin],
      offer: offer.offer,
      expiresAt: offer.expiresAt,
      encryption: { protocol: 'connect-noise-xk-v1', publicKey, privateRelay: invitation },
    },
    confirmFingerprint: async () => true,
    onPending: () => {
      const pending = pairing.pendingKeys().find((p) => p.receipt === offer.receipt);
      if (pending) pairing.approveKey(pending.receipt, pending.publicKey);
    },
  });
  if (!redeemed.ok) throw new Error(redeemed.code);
  const carriers = new Set<HostCarrier>();
  const dial = () => {
    const carrier = encryptedCarrier({
      raw,
      hostId: redeemed.host.hostId,
      credential: redeemed.host.credential,
      encryption: redeemed.host.encryption!,
    });
    carriers.add(carrier);
    return carrier;
  };
  return {
    origin: invitation.origin,
    dial,
    events,
    async close() {
      for (const carrier of carriers) carrier.close?.();
      for (const socket of sockets) socket.terminate();
      connection?.close();
      gateway.close();
      http.closeAllConnections();
      await Promise.all([
        proxy.close(),
        relay.close(),
        new Promise<void>((resolve) => http.close(() => resolve())),
      ]);
    },
  };
}
