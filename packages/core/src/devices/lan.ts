import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { networkInterfaces } from 'node:os';
import type { Socket } from 'node:net';
import type { Duplex } from 'node:stream';
import { phoneRoute, type PhoneRoute } from './routes.js';
import { CONNECT_CHANNEL_PATH } from '@botharness/host-protocol/noise/channel';
import { isLanAddress } from '@botharness/host-protocol/lan-address';
import { BOT_LAN_PATH } from './bot-lan-bridge.js';

export interface LanStatus {
  state: 'off' | 'listening' | 'error';
  port?: number;
  issue?: 'lan-listen-failed' | 'lan-storage-unavailable' | 'lan-port-in-use';
}
export type LanResult =
  | { ok: true; status: LanStatus }
  | { ok: false; code: NonNullable<LanStatus['issue']> };
export interface LanPreference {
  enabled: boolean;
  port: number;
}

function isPort(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 65535;
}

export function parseLanPreference(payload: unknown): LanPreference | undefined {
  if (!payload || typeof payload !== 'object') return;
  if ('port' in payload && isPort(payload.port)) return { enabled: true, port: payload.port };
  if ('lastPort' in payload && isPort(payload.lastPort))
    return { enabled: false, port: payload.lastPort };
}

export function lanPreferencePayload({ enabled, port }: LanPreference) {
  return enabled ? { port } : { lastPort: port };
}

type LanListenResult =
  | { ok: true; status: { state: 'listening'; port: number } }
  | Extract<LanResult, { ok: false }>;
interface Gateway {
  upgrade(request: IncomingMessage, socket: Duplex, head: Buffer): void;
  close(): void;
}
interface LanBotEndpoint {
  start(port: number): Promise<void>;
  handle(request: IncomingMessage, response: ServerResponse): Promise<void>;
  close(): void;
}

export function createDeviceLan(options: {
  read(): Promise<LanPreference | undefined>;
  write(preference: LanPreference): Promise<void>;
  gateway(): Gateway;
  collaboration?(): LanBotEndpoint;
  addresses?: () => string[];
  log?: (event: {
    initiator: 'startup' | 'operator' | 'shutdown' | 'listener';
    phase: 'restore' | 'enable' | 'disable' | 'close' | 'error';
    durationMs: number;
    refusal?: NonNullable<LanStatus['issue']>;
  }) => void;
}) {
  let status: LanStatus = { state: 'off' };
  let current:
    | {
        server: ReturnType<typeof createServer>;
        gateway: Gateway;
        sockets: Set<Duplex>;
        collaboration: LanBotEndpoint | undefined;
      }
    | undefined;
  let disposed = false;
  let tail = Promise.resolve();
  function serial<T>(action: () => Promise<T>): Promise<T> {
    const result = tail.then(action);
    tail = result.then(
      () => {},
      () => {},
    );
    return result;
  }
  function transition(
    initiator: 'startup' | 'operator' | 'shutdown' | 'listener',
    phase: 'restore' | 'enable' | 'disable' | 'close' | 'error',
    action: () => Promise<LanResult>,
  ) {
    return serial(async () => {
      const started = performance.now();
      const result = await action();
      options.log?.({
        initiator,
        phase,
        durationMs: Math.round(performance.now() - started),
        ...(!result.ok ? { refusal: result.code } : {}),
      });
      return result;
    });
  }
  async function stop() {
    const previous = current;
    current = undefined;
    status = { state: 'off' };
    if (!previous) return;
    previous.gateway.close();
    previous.collaboration?.close();
    for (const socket of previous.sockets) socket.destroy();
    await new Promise<void>((resolve) => previous.server.close(() => resolve()));
  }
  async function listen(port: number): Promise<LanListenResult> {
    if (disposed) return { ok: false, code: 'lan-listen-failed' };
    const gateway = options.gateway();
    const collaboration = options.collaboration?.();
    const sockets = new Set<Duplex>();
    const server = createServer(
      { maxHeaderSize: 8192, requestTimeout: 5000, headersTimeout: 5000 },
      (request, response) => {
        if (collaboration && request.url?.startsWith(`${BOT_LAN_PATH}/`)) {
          void collaboration.handle(request, response).catch(() => response.destroy());
          return;
        }
        request.resume();
        response.writeHead(404, {
          'content-type': 'application/json',
          'cache-control': 'no-store',
          connection: 'close',
        });
        response.end('{"code":"not-found"}');
      },
    );
    server.maxConnections = 64;
    server.on('connection', (socket) => {
      sockets.add(socket);
      socket.once('close', () => sockets.delete(socket));
      socket.setTimeout(15_000, () => socket.destroy());
    });
    server.on('upgrade', (request, socket, head) => {
      const origin = request.headers.origin;
      const browserOrigin =
        origin === undefined ||
        origin === 'dsh-app://app' ||
        (/^https?:\/\//u.test(origin) && phoneRoute(origin)?.url === origin);
      if (
        request.url !== CONNECT_CHANNEL_PATH ||
        request.method !== 'GET' ||
        !browserOrigin ||
        request.headers.authorization ||
        request.headers.cookie ||
        request.headers['sec-websocket-protocol']
      ) {
        socket.destroy();
        return;
      }
      (socket as Socket).setTimeout(0);
      gateway.upgrade(request, socket, head);
    });
    current = { server, gateway, sockets, collaboration };
    let bound = false;
    try {
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, '0.0.0.0', () => {
          server.removeListener('error', reject);
          resolve();
        });
      });
      bound = true;
      server.on('error', () => {
        void transition('listener', 'error', async () => {
          if (current?.server !== server) return { ok: true, status: { ...status } };
          await stop();
          status = { state: 'error', issue: 'lan-listen-failed' };
          return { ok: false, code: 'lan-listen-failed' };
        });
      });
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('lan-address-unavailable');
      await collaboration?.start(address.port);
      const listening = { state: 'listening', port: address.port } as const;
      status = listening;
      return { ok: true, status: { ...listening } };
    } catch (error) {
      await stop();
      const code =
        !bound &&
        port !== 0 &&
        error instanceof Error &&
        'code' in error &&
        error.code === 'EADDRINUSE'
          ? 'lan-port-in-use'
          : 'lan-listen-failed';
      status = { state: 'error', issue: code };
      return { ok: false, code };
    }
  }
  return {
    status: (): LanStatus => ({ ...status }),
    routes(): PhoneRoute[] {
      if (status.state !== 'listening') return [];
      const addresses =
        options.addresses?.() ??
        Object.values(networkInterfaces()).flatMap(
          (entries) =>
            entries
              ?.filter((entry) => !entry.internal && entry.family === 'IPv4')
              .map((entry) => entry.address) ?? [],
        );
      return [...new Set(addresses)]
        .filter(isLanAddress)
        .slice(0, 8)
        .map((address) => ({ url: `http://${address}:${status.port}`, kind: 'lan', ready: true }));
    },
    start: () =>
      transition('startup', 'restore', async () => {
        if (current || disposed) return { ok: true, status: { ...status } };
        try {
          const preference = await options.read();
          if (preference?.enabled) return await listen(preference.port);
        } catch {
          status = { state: 'error', issue: 'lan-storage-unavailable' };
          return { ok: false, code: 'lan-storage-unavailable' };
        }
        return { ok: true, status: { ...status } };
      }),
    enable: ({ allowNewPort = false }: { allowNewPort?: boolean } = {}) =>
      transition('operator', 'enable', async (): Promise<LanResult> => {
        if (current) return { ok: true, status: { ...status } };
        let preference: LanPreference | undefined;
        try {
          preference = await options.read();
        } catch {
          return { ok: false, code: 'lan-storage-unavailable' };
        }
        let result = await listen(preference?.port ?? 0);
        if (!result.ok && result.code === 'lan-port-in-use' && allowNewPort)
          result = await listen(0);
        if (!result.ok) return result;
        try {
          await options.write({ enabled: true, port: result.status.port });
        } catch {
          await stop();
          return { ok: false, code: 'lan-storage-unavailable' };
        }
        return { ok: true, status: { ...status } };
      }),
    disable: () =>
      transition('operator', 'disable', async (): Promise<LanResult> => {
        await stop();
        try {
          const preference = await options.read();
          if (preference?.enabled) await options.write({ enabled: false, port: preference.port });
        } catch {
          return { ok: false, code: 'lan-storage-unavailable' };
        }
        return { ok: true, status: { ...status } };
      }),
    close: () => {
      disposed = true;
      return transition('shutdown', 'close', async () => {
        await stop();
        return { ok: true, status: { ...status } };
      });
    },
  };
}

export type DeviceLan = ReturnType<typeof createDeviceLan>;
