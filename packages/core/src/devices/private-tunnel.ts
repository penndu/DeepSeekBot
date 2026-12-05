import { createTunnelLookup } from './tunnel-dns.js';
import { spawn as spawnProcess } from 'node:child_process';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer, request as httpRequest, type IncomingMessage, type Server } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { connect as tcpConnect, type AddressInfo, type LookupFunction } from 'node:net';
import type { Duplex } from 'node:stream';
import {
  BROWSER_ADMISSION_PROTOCOL,
  privateAdmissionFromHeaders,
} from '../../../../deploy/private-relay/admission.mjs';
import { getCACertificates } from 'node:tls';

import type { CredentialProvider } from '@deepseek-ai/dsh-credentials';

import {
  createCloudflaredResolver,
  type CloudflaredResolver,
  type CloudflaredSource,
} from './cloudflared.js';
import { validTunnelToken, type SpawnTunnel, type TunnelProcess } from './connect.js';
import { CONNECT_CHANNEL_PATH } from '@botharness/host-protocol/noise/channel';
import type { PrivateRelayAdmission } from './private-relay.js';
import { isConnectZoneHost } from './routes.js';
import type { DirectEdgeIssue, StartDirectEdge } from './private-direct.js';
import {
  addressRouteHeader,
  createDeviceIceRouteRun,
  DEVICE_ICE_ROUTE_HEADER,
  DEVICE_NOISE_PEER_HEADER,
  DEVICE_ROUTE_HEADER,
} from './route-context.js';

type Credentials = Pick<CredentialProvider, 'readRecord' | 'modifyRecord' | 'deleteRecord'>;

export type PrivateTunnelMode = 'quick' | 'named' | 'ingress' | 'direct';

export type PrivateTunnelIssue =
  | DirectEdgeIssue
  | 'cloudflared-missing'
  | 'cloudflared-download-failed'
  | 'cloudflared-hash-mismatch'
  | 'cloudflared-exited'
  | 'tunnel-address-missing'
  | 'tunnel-unreachable'
  | 'origin-port-busy'
  | 'credential-unavailable'
  | 'private-tunnel-credential-invalid';

export interface PrivateTunnelStatus {
  state: 'off' | 'starting' | 'verifying' | 'connected' | 'error';
  mode?: PrivateTunnelMode;
  origin?: string;
  originPort?: number;
  lan?: boolean;
  issue?: PrivateTunnelIssue;
  probe?: string;
  cloudflared?: CloudflaredSource;
  addressChanged?: boolean;
}

export type PrivateTunnelRefusal =
  | 'private-tunnel-input-invalid'
  | 'private-tunnel-hostname-invalid'
  | 'private-tunnel-token-invalid'
  | 'private-ingress-origin-invalid'
  | 'private-route-in-use'
  | 'credential-unavailable'
  | 'private-route-origin-in-use'
  | 'private-route-id-required'
  | 'private-route-not-found'
  | 'private-route-replace-required'
  | 'private-route-changed'
  | 'private-route-limit'
  | 'private-route-address-sign-in-unsupported'
  | 'private-route-address-sign-in-lan'
  | 'private-route-address-sign-in-unavailable'
  | 'private-tunnel-credential-invalid';

export type PrivateTunnelResult =
  | {
      ok: true;
      status: PrivateTunnelStatus;
      routeId?: 'quick' | 'custom' | 'direct';
      expectedRevision?: string;
    }
  | { ok: false; code: PrivateTunnelRefusal };

export interface TunnelRecord {
  mode: PrivateTunnelMode;
  phoneToken: string;
  originPort: number;
  hostname?: string;
  token?: string;
  origin?: string;
  lan?: boolean;
}

export const PROBE_PREFIX = '/.well-known/botharness-tunnel/';
const QUICK_HOSTNAME = /https:\/\/([a-z0-9-]+\.trycloudflare\.com)/u;
const REGISTERED = /Registered tunnel connection/u;
const RESTART_MIN_MS = 5_000;
const RESTART_MAX_MS = 60_000;
const PROBE_INTERVAL_MS = 3_000;
const PROBE_WINDOW_MS = 90_000;
const REPROBE_MS = 30_000;
const SECRET = /^[a-f0-9]{64}$/u;

const digest = (value: string): Buffer => createHash('sha256').update(value).digest();

export function privateTunnelHostname(input: string): string | undefined {
  const hostname = input.trim().toLowerCase();
  if (
    hostname.length > 253 ||
    !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,62}$/u.test(hostname) ||
    isConnectZoneHost(hostname) ||
    hostname.endsWith('.ts.net') ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost')
  )
    return undefined;
  return hostname;
}

const TLS_FAILURES = new Set([
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'CERT_UNTRUSTED',
  'CERT_NOT_YET_VALID',
  'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
  'SELF_SIGNED_CERT_IN_CHAIN',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'CERT_HAS_EXPIRED',
  'ERR_TLS_CERT_ALTNAME_INVALID',
]);

export function privateIngressOrigin(input: string): string | undefined {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return undefined;
  }
  const host = url.hostname.toLowerCase();
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== '/' ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === '[::1]' ||
    /^127\./u.test(host) ||
    isConnectZoneHost(host) ||
    host.endsWith('.ts.net') ||
    /^100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+$/u.test(host)
  )
    return undefined;
  return url.origin;
}

export function parseTunnelRecord(payload: unknown): TunnelRecord | undefined {
  if (typeof payload !== 'object' || payload === null) return undefined;
  const value = payload as Record<string, unknown>;
  const mode = value['mode'];
  const originPort = value['originPort'];
  const phoneToken = value['phoneToken'];
  if (
    (mode !== 'quick' && mode !== 'named' && mode !== 'ingress' && mode !== 'direct') ||
    typeof phoneToken !== 'string' ||
    !SECRET.test(phoneToken) ||
    typeof originPort !== 'number' ||
    !Number.isInteger(originPort) ||
    originPort < 0 ||
    originPort > 65535
  )
    return undefined;
  if (mode === 'ingress') {
    const origin =
      typeof value['origin'] === 'string' ? privateIngressOrigin(value['origin']) : undefined;
    if (origin === undefined) return undefined;
    return { mode, phoneToken, originPort, origin, lan: value['lan'] === true };
  }
  const hostname =
    typeof value['hostname'] === 'string' ? privateTunnelHostname(value['hostname']) : undefined;
  if (mode === 'direct') {
    if (value['hostname'] !== undefined && hostname === undefined) return undefined;
    const origin =
      typeof value['origin'] === 'string' ? privateIngressOrigin(value['origin']) : undefined;
    if (value['origin'] !== undefined && origin === undefined) return undefined;
    return {
      mode,
      phoneToken,
      originPort,
      ...(hostname && { hostname }),
      ...(origin && { origin }),
    };
  }
  if (mode === 'named') {
    const token = value['token'];
    if (hostname === undefined || typeof token !== 'string' || !validTunnelToken(token))
      return undefined;
    return { mode, phoneToken, originPort, hostname, token };
  }
  return { mode, phoneToken, originPort, ...(hostname === undefined ? {} : { hostname }) };
}

export function addressSignInAllowed(record: TunnelRecord): boolean {
  return record.mode === 'named' || (record.mode === 'ingress' && record.lan !== true);
}

type TunnelOrigin = Server & {
  upgraded: Set<Duplex>;
  addressed: Set<Duplex>;
  retireRoute(): void;
};

const DISCOVERY_HEADERS = ['content-type', 'cache-control', 'access-control-allow-origin'];
const STRIPPED_UPGRADE_HEADERS = new Set([
  'authorization',
  'x-botharness-admission',
  DEVICE_ICE_ROUTE_HEADER,
  DEVICE_ROUTE_HEADER,
  DEVICE_NOISE_PEER_HEADER,
]);

function withoutAdmission(request: IncomingMessage): boolean {
  const protocol = request.headers['sec-websocket-protocol'];
  return (
    request.headers.authorization === undefined &&
    request.headers['x-botharness-admission'] === undefined &&
    (protocol === undefined || protocol === BROWSER_ADMISSION_PROTOCOL)
  );
}

export function createTunnelOrigin(options: {
  port: () => number;
  phoneToken: () => string;
  probe: () => string | undefined;
  routeKind?: PrivateTunnelMode;
  addressSignIn?: () => boolean;
}): TunnelOrigin {
  const upgraded = new Set<Duplex>();
  const addressed = new Set<Duplex>();
  const routeRun = createDeviceIceRouteRun(options.routeKind ?? 'ingress');
  const iceRouteHeader = Object.entries(routeRun.binding.headers)
    .map(([name, value]) => `${name}: ${value}\r\n`)
    .join('');
  const addressSignIn = () => options.addressSignIn?.() === true;
  const server = createServer((request, response) => {
    request.resume();
    const nonce = options.probe();
    if (
      request.method === 'GET' &&
      nonce !== undefined &&
      request.url === `${PROBE_PREFIX}${nonce}`
    ) {
      response.writeHead(200, { 'content-type': 'text/plain', 'cache-control': 'no-store' });
      response.end(nonce);
      return;
    }
    const discovery = request.method === 'GET' && request.url === CONNECT_CHANNEL_PATH;
    if (discovery && addressSignIn()) {
      const upstream = httpRequest(
        {
          host: '127.0.0.1',
          port: options.port(),
          method: 'GET',
          path: CONNECT_CHANNEL_PATH,
          agent: false,
          headers: {
            ...(request.headers.host === undefined ? {} : { host: request.headers.host }),
            accept: 'application/json',
          },
        },
        (reply) => {
          const headers = Object.fromEntries(
            DISCOVERY_HEADERS.flatMap((name) => {
              const value = reply.headers[name];
              return value === undefined ? [] : [[name, value]];
            }),
          );
          response.writeHead(reply.statusCode ?? 502, headers);
          reply.on('error', () => response.destroy());
          reply.pipe(response);
        },
      );
      upstream.on('error', () => {
        if (response.headersSent) response.destroy();
        else {
          response.writeHead(502, {
            'content-type': 'application/json',
            'cache-control': 'no-store',
          });
          response.end(JSON.stringify({ code: 'host-unavailable' }));
        }
      });
      response.on('close', () => upstream.destroy());
      upstream.end();
      return;
    }
    response.writeHead(404, {
      'content-type': 'application/json',
      'cache-control': 'no-store',
      ...(discovery ? { 'access-control-allow-origin': '*' } : {}),
    });
    response.end(JSON.stringify({ code: discovery ? 'private-route' : 'not-found' }));
  });
  server.on('upgrade', (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    const byAddress = withoutAdmission(request) && addressSignIn();
    const admission = byAddress
      ? undefined
      : privateAdmissionFromHeaders(
          request.headers.authorization,
          request.headers['x-botharness-admission'],
          request.headers['sec-websocket-protocol'],
        );
    if (
      routeRun.binding.signal.aborted ||
      request.method !== 'GET' ||
      request.url !== CONNECT_CHANNEL_PATH ||
      request.headers.cookie !== undefined ||
      (!byAddress &&
        (!admission || !timingSafeEqual(digest(admission.token), digest(options.phoneToken()))))
    ) {
      socket.end('HTTP/1.1 404 Not Found\r\nconnection: close\r\ncontent-length: 0\r\n\r\n');
      return;
    }
    let raw = `GET ${CONNECT_CHANNEL_PATH} HTTP/${request.httpVersion}\r\n`;
    raw += iceRouteHeader;
    if (byAddress) raw += `${addressRouteHeader()}\r\n`;
    for (let index = 0; index < request.rawHeaders.length; index += 2) {
      const name = request.rawHeaders[index] ?? '';
      const lower = name.toLowerCase();
      if (STRIPPED_UPGRADE_HEADERS.has(lower)) continue;
      if (lower === 'sec-websocket-protocol') {
        const protocol = byAddress ? BROWSER_ADMISSION_PROTOCOL : admission?.protocol;
        if (protocol) raw += `${name}: ${protocol}\r\n`;
        continue;
      }
      raw += `${name}: ${request.rawHeaders[index + 1] ?? ''}\r\n`;
    }
    const upstream = tcpConnect(options.port(), '127.0.0.1', () => {
      upstream.write(`${raw}\r\n`);
      if (head.length > 0) upstream.write(head);
      upstream.pipe(socket);
      socket.pipe(upstream);
    });
    upstream.on('error', () => socket.destroy());
    socket.on('error', () => upstream.destroy());
    upgraded.add(socket);
    if (byAddress) addressed.add(socket);
    socket.on('close', () => {
      upgraded.delete(socket);
      addressed.delete(socket);
      upstream.destroy();
    });
  });
  server.once('close', routeRun.close);
  return Object.assign(server, { upgraded, addressed, retireRoute: routeRun.close });
}

const spawnTunnel: SpawnTunnel = (binary, args, env) =>
  spawnProcess(binary, [...args], {
    windowsHide: true,
    env,
    stdio: ['ignore', 'ignore', 'pipe'],
    shell: false,
  });

export function systemTrustedCertificates(): string[] {
  try {
    return [...new Set([...getCACertificates('default'), ...getCACertificates('system')])];
  } catch {
    return [...getCACertificates('default')];
  }
}

const quickTunnelLookup = createTunnelLookup();

export const createTrustFetch = (
  certificates: () => string[],
  resolveHost: LookupFunction = quickTunnelLookup,
) =>
  ((input: string | URL, init?: RequestInit): Promise<Response> =>
    new Promise((resolve, reject) => {
      const url = new URL(String(input));
      const signal = init?.signal ?? undefined;
      const fail = (cause: unknown) => {
        const timeout =
          signal?.aborted && (signal.reason as Error | undefined)?.name === 'TimeoutError';
        const error = new Error(timeout ? 'timeout' : 'fetch failed', { cause });
        if (timeout) error.name = 'TimeoutError';
        reject(error);
      };
      const options = { method: 'GET', lookup: resolveHost, ...(signal ? { signal } : {}) };
      const done = (response: IncomingMessage) => {
        let body = '';
        response.setEncoding('utf8');
        response.on('data', (chunk: string) => {
          body += chunk;
          if (body.length > 4096) response.destroy(new Error('body-too-large'));
        });
        response.on('error', fail);
        response.on('end', () => {
          try {
            resolve(new Response(body || null, { status: response.statusCode ?? 0 }));
          } catch (error) {
            fail(error);
          }
        });
      };
      const request =
        url.protocol === 'https:'
          ? httpsRequest(url, { ...options, ca: certificates() }, done)
          : httpRequest(url, options, done);
      request.on('error', fail);
      request.end();
    })) as typeof fetch;

export const systemTrustFetch = createTrustFetch(systemTrustedCertificates);

export function probeFailure(error: unknown): string {
  if (error instanceof Error && error.name === 'TimeoutError') return 'timeout';
  const cause = (error as { cause?: { code?: unknown } }).cause;
  if (typeof cause?.code === 'string') {
    if (cause.code === 'ENOTFOUND') return 'dns';
    return TLS_FAILURES.has(cause.code) ? 'tls' : cause.code;
  }
  return error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'network';
}

export interface PrivateTunnelOptions {
  credentials: () => Credentials | undefined;
  port: () => number;
  resolveBinary?: CloudflaredResolver;
  cloudflaredCache?: string;
  packageAnchors?: readonly string[];
  spawn?: SpawnTunnel;
  startDirectEdge?: StartDirectEdge;
  fetch?: typeof fetch;
  probeIntervalMs?: number;
  probeWindowMs?: number;
  reprobeMs?: number;
  record?: (phase: string, detail?: string) => void;
  passwordSignInAvailable?: () => boolean;
}

export function createPrivateTunnelRuntime(
  options: Omit<PrivateTunnelOptions, 'credentials'> & {
    addressSignIn?: () => boolean;
    storage: {
      read(): Promise<TunnelRecord | undefined | 'unavailable' | 'invalid'>;
      persist(record: TunnelRecord): Promise<boolean>;
    };
  },
) {
  const spawn = options.spawn ?? spawnTunnel;
  const fetchImpl = options.fetch ?? systemTrustFetch;
  const record = options.record ?? (() => {});
  const probeInterval = options.probeIntervalMs ?? PROBE_INTERVAL_MS;
  const probeWindow = options.probeWindowMs ?? PROBE_WINDOW_MS;
  const reprobe = options.reprobeMs ?? REPROBE_MS;
  const resolveBinary =
    options.resolveBinary ??
    createCloudflaredResolver({
      ...(options.cloudflaredCache === undefined ? {} : { cacheDir: options.cloudflaredCache }),
      ...(options.packageAnchors === undefined ? {} : { anchors: options.packageAnchors }),
      log: record,
    });
  let status: PrivateTunnelStatus = { state: 'off' };
  let current: TunnelRecord | undefined;
  let server: TunnelOrigin | undefined;
  let tunnel: TunnelProcess | undefined;
  let closeEdge: (() => Promise<void>) | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let probeTimer: ReturnType<typeof setTimeout> | undefined;
  let probing = 0;
  let probeAbort: AbortController | undefined;
  let nonce: string | undefined;
  let backoff = RESTART_MIN_MS;
  let generation = 0;
  let queue: Promise<unknown> = Promise.resolve();

  const serial = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  const later = (work: () => void, ms: number): void => {
    clearTimeout(timer);
    timer = setTimeout(work, ms);
    timer.unref?.();
  };
  const probeLater = (work: () => void, ms: number): void => {
    clearTimeout(probeTimer);
    probeTimer = setTimeout(work, ms);
    probeTimer.unref?.();
  };

  const read = options.storage.read;
  const persist = options.storage.persist;
  const unreachable = (): PrivateTunnelIssue =>
    status.mode === 'direct' &&
    ['timeout', 'network', 'ECONNREFUSED', 'ETIMEDOUT', 'EHOSTUNREACH'].includes(status.probe ?? '')
      ? 'direct-inbound-closed'
      : 'tunnel-unreachable';

  const directFailed = (issue: DirectEdgeIssue, startedAt: number): void => {
    if (status.state === 'error' && status.issue === issue) return;
    status = { ...status, state: 'error', issue };
    record('direct-edge-failed', `issue=${issue} elapsedMs=${Date.now() - startedAt}`);
  };

  const probeUnreachable = (detail: string, startedAt: number): void => {
    const issue = unreachable();
    if (issue === 'direct-inbound-closed') {
      directFailed(issue, startedAt);
    } else {
      status = { ...status, state: 'error', issue };
      record('unreachable', detail);
    }
  };

  const verify = (
    run: number,
    session: number,
    origin: string,
    deadline: number,
    attempt = 1,
    startedAt = Date.now(),
  ): void => {
    if (run !== generation || session !== probing) return;
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      probeUnreachable(
        `probe=${status.probe ?? 'timeout'} attempts=${attempt - 1} elapsedMs=${Date.now() - startedAt}`,
        startedAt,
      );
      probeLater(() => verify(run, session, origin, Date.now() + probeWindow), reprobe);
      return;
    }
    probeAbort?.abort();
    const abort = new AbortController();
    probeAbort = abort;
    const timeoutMs = Math.min(10_000, 2_500 * 2 ** Math.min(attempt - 1, 2), remaining);
    record(
      'probe-started',
      `attempt=${attempt} elapsedMs=${Date.now() - startedAt} timeoutMs=${timeoutMs}`,
    );
    nonce = randomBytes(16).toString('hex');
    const expected = nonce;
    void fetchImpl(`${origin}${PROBE_PREFIX}${expected}`, {
      redirect: 'error',
      signal: AbortSignal.any([abort.signal, AbortSignal.timeout(timeoutMs)]),
    })
      .then(async (response) => {
        const body = await response.text();
        if (response.status !== 200) throw new Error(`http-${response.status}`);
        if (body !== expected) throw new Error('challenge-mismatch');
      })
      .then(
        () => {
          if (run !== generation || session !== probing) return;
          status = { ...status, state: 'connected' };
          delete status.issue;
          delete status.probe;
          backoff = RESTART_MIN_MS;
          record(
            'verified',
            `mode=${status.mode ?? ''} attempt=${attempt} elapsedMs=${Date.now() - startedAt}`,
          );
          probeLater(() => verify(run, session, origin, Date.now() + probeWindow), reprobe * 4);
        },
        (error: unknown) => {
          if (run !== generation || session !== probing) return;
          const probe =
            error instanceof Error &&
            (error.message.startsWith('http-') || error.message === 'challenge-mismatch')
              ? error.message
              : probeFailure(error);
          status = { ...status, probe };
          record(
            'probe-failed',
            `attempt=${attempt} elapsedMs=${Date.now() - startedAt} probe=${probe}`,
          );
          if (Date.now() < deadline) {
            probeLater(
              () => verify(run, session, origin, deadline, attempt + 1, startedAt),
              Math.min(probeInterval, 500 * 2 ** Math.min(attempt - 1, 3), deadline - Date.now()),
            );
            return;
          }
          probeUnreachable(`probe=${probe}`, startedAt);
          probeLater(() => verify(run, session, origin, Date.now() + probeWindow), reprobe);
        },
      );
  };

  const retry = (next: TunnelRecord, run: number): void =>
    later(() => void runTunnel(next, run), (backoff = Math.min(backoff * 2, RESTART_MAX_MS)));

  const runDirect = (next: TunnelRecord, run: number): void => {
    const started = Date.now();
    let origin: string | undefined;
    let fatal: DirectEdgeIssue | undefined;
    try {
      closeEdge = options.startDirectEdge?.({
        port: next.originPort,
        ...(next.hostname === undefined ? {} : { hostname: next.hostname }),
        onEvent(event) {
          if (run !== generation) return;
          if (event.phase === 'bound') {
            origin = privateIngressOrigin(event.origin);
            if (origin === undefined || !current) return;
            const changed = current.origin !== undefined && origin !== current.origin;
            status = { ...status, origin, ...(changed && { addressChanged: true }) };
            current = { ...current, origin };
            void persist(current);
            record('direct-edge-bound', `port=443 elapsedMs=${Date.now() - started}`);
          } else if (event.phase === 'failed') {
            fatal = event.issue;
            directFailed(event.issue, started);
          } else if (event.phase === 'certificate-failed') {
            probing += 1;
            probeAbort?.abort();
            clearTimeout(probeTimer);
            nonce = undefined;
            directFailed(event.issue, started);
          } else if (event.phase === 'certificate-renewal-failed') {
            record('direct-certificate-renewal-failed', `issue=${event.issue}`);
          } else if (origin !== undefined && status.state !== 'connected') {
            status = { ...status, state: 'verifying' };
            delete status.issue;
            verify(run, ++probing, origin, Date.now() + probeWindow);
          }
        },
        onExit(issue) {
          if (run !== generation) return;
          closeEdge = undefined;
          probing += 1;
          probeAbort?.abort();
          clearTimeout(probeTimer);
          nonce = undefined;
          if (!fatal) {
            directFailed(issue, started);
            if (issue === 'direct-edge-exited') retry(next, run);
          }
        },
      });
    } catch {
      directFailed('direct-edge-exited', started);
      return;
    }
    if (!closeEdge) directFailed('direct-binary-missing', started);
    else record('direct-edge-started', 'command=tobs-relay-edge port=443');
  };

  const runTunnel = async (next: TunnelRecord, run: number): Promise<void> => {
    if (run !== generation) return;
    status = { ...status, state: 'starting' };
    delete status.issue;
    if (next.mode === 'direct') {
      runDirect(next, run);
      return;
    }
    if (next.mode === 'ingress' && next.origin !== undefined) {
      status = { ...status, state: 'verifying' };
      record('ingress-started', `lan=${String(next.lan === true)}`);
      verify(run, ++probing, next.origin, Date.now() + probeWindow);
      return;
    }
    let resolved;
    try {
      resolved = await resolveBinary();
    } catch {
      resolved = {
        binary: 'cloudflared',
        source: 'path' as const,
        failure: 'cloudflared-download-failed' as const,
      };
    }
    if (run !== generation) return;
    status = { ...status, cloudflared: resolved.source };
    const args =
      next.mode === 'quick'
        ? ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${String(next.originPort)}`]
        : ['tunnel', '--no-autoupdate', 'run'];
    const env = next.mode === 'named' ? { ...process.env, TUNNEL_TOKEN: next.token } : process.env;
    let child: TunnelProcess;
    try {
      child = spawn(resolved.binary, args, env);
    } catch {
      status = { ...status, state: 'error', issue: resolved.failure ?? 'cloudflared-missing' };
      return;
    }
    tunnel = child;
    record('cloudflared-started', `mode=${next.mode} source=${resolved.source}`);
    let hostname = next.mode === 'named' ? next.hostname : undefined;
    let registered = false;
    let text = '';
    child.stderr?.setEncoding('utf8');
    child.stderr?.on('data', (chunk: string) => {
      if (run !== generation) return;
      if (hostname === undefined) {
        text = (text + chunk).slice(-8192);
        const match = QUICK_HOSTNAME.exec(text)?.[1];
        if (match !== undefined) {
          hostname = match;
          const changed = current?.hostname !== undefined && current.hostname !== match;
          status = {
            ...status,
            origin: `https://${match}`,
            ...(changed || status.addressChanged ? { addressChanged: true } : {}),
          };
          if (current !== undefined) {
            current = { ...current, hostname: match };
            void persist(current);
          }
          record('quick-address', changed ? 'changed=true' : 'changed=false');
        }
      }
      if (!registered && REGISTERED.test(chunk)) registered = true;
      if (registered && hostname !== undefined && status.state === 'starting') {
        status = { ...status, state: 'verifying' };
        verify(run, ++probing, `https://${hostname}`, Date.now() + probeWindow);
      }
    });
    const exited = (issue: PrivateTunnelIssue, detail: string): void => {
      if (tunnel === child) tunnel = undefined;
      if (run !== generation) return;
      probing += 1;
      probeAbort?.abort();
      clearTimeout(probeTimer);
      nonce = undefined;
      status = { ...status, state: 'error', issue };
      record('cloudflared-exited', `${detail} retryMs=${String(backoff)}`);
      retry(next, run);
    };
    child.on('error', (error) =>
      error.code === 'ENOENT'
        ? ((status = {
            ...status,
            state: 'error',
            issue: resolved.failure ?? 'cloudflared-missing',
          }),
          undefined)
        : exited('cloudflared-exited', `error=${String(error.code)}`),
    );
    child.on('exit', (code) => exited('cloudflared-exited', `code=${String(code)}`));
  };

  const stop = async (): Promise<void> => {
    generation += 1;
    clearTimeout(timer);
    clearTimeout(probeTimer);
    probing += 1;
    probeAbort?.abort();
    nonce = undefined;
    tunnel?.kill();
    tunnel = undefined;
    const edge = closeEdge;
    closeEdge = undefined;
    const closing = server;
    server = undefined;
    closing?.retireRoute();
    backoff = RESTART_MIN_MS;
    if (closing?.listening) {
      closing.closeAllConnections();
      for (const socket of closing.upgraded) socket.destroy();
      await new Promise<void>((done) => closing.close(() => done()));
    }
    if (edge) {
      await edge();
      record('direct-edge-stopped', 'port=443');
    }
  };

  const listen = (origin: Server, port: number, lan = false): Promise<number | undefined> =>
    new Promise((resolve) => {
      origin.once('error', () => resolve(undefined));
      origin.listen(port, lan ? '0.0.0.0' : '127.0.0.1', () =>
        resolve((origin.address() as AddressInfo).port),
      );
    });

  const run = async (next: TunnelRecord): Promise<TunnelRecord | undefined> => {
    await stop();
    const origin = createTunnelOrigin({
      port: options.port,
      routeKind: next.mode,
      phoneToken: () => next.phoneToken,
      probe: () => nonce,
      addressSignIn: () => addressSignInAllowed(next) && options.addressSignIn?.() === true,
    });
    const lan = next.mode === 'ingress' && next.lan === true;
    const bound =
      (await listen(origin, next.originPort, lan)) ??
      ((next.mode === 'quick' || next.mode === 'direct') && next.originPort !== 0
        ? await listen(origin, 0, lan)
        : undefined);
    const base = {
      mode: next.mode,
      ...(next.mode === 'named' && next.hostname ? { origin: `https://${next.hostname}` } : {}),
      ...(next.mode === 'ingress' && next.origin ? { origin: next.origin, lan } : {}),
      ...(next.mode === 'direct' && next.origin ? { origin: next.origin } : {}),
    };
    if (bound === undefined) {
      origin.retireRoute();
      status = { ...base, state: 'error', issue: 'origin-port-busy', originPort: next.originPort };
      record('origin-port-busy', `port=${String(next.originPort)}`);
      return undefined;
    }
    server = origin;
    const started = { ...next, originPort: bound };
    current = started;
    status = {
      ...base,
      state: 'starting',
      originPort: bound,
      ...(status.addressChanged ? { addressChanged: true } : {}),
    };
    void runTunnel(started, generation);
    return started;
  };

  return {
    status: (): PrivateTunnelStatus => ({ ...status }),
    admission: (): PrivateRelayAdmission | undefined =>
      current !== undefined && status.state === 'connected' && status.origin !== undefined
        ? { origin: status.origin, token: current.phoneToken }
        : undefined,
    restore: () =>
      serial(async () => {
        const stored = await read();
        if (stored === undefined) return;
        if (stored === 'unavailable') {
          status = { state: 'error', issue: 'credential-unavailable' };
          return;
        }
        if (stored === 'invalid') {
          status = { state: 'error', issue: 'private-tunnel-credential-invalid' };
          return;
        }
        current = stored;
        const started = await run(stored);
        if (started !== undefined && started.originPort !== stored.originPort)
          await persist(started);
      }),
    acknowledgeAddress: () => {
      delete status.addressChanged;
    },
    closeAddressSignIn: () => {
      for (const socket of server?.addressed ?? []) socket.destroy();
    },
    close: () => serial(stop),
  };
}

export { createPrivateTunnel, type PrivateTunnel } from './private-tunnel-owner.js';
