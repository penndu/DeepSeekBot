import { ConnectChannel, CONNECT_CHANNEL_PATH } from '@botharness/host-protocol/noise/channel';
import {
  parseDirectIceConfig,
  PUBLIC_DIRECT_STUN,
  type DirectIceConfig,
} from '@botharness/host-protocol/direct-ice';
import type {
  HostCarrier,
  HostRequest,
  HostResponse,
  HostSocket,
  HostSocketEvents,
} from '@botharness/host-protocol/carrier';
import type { HostEncryption } from './hosts';
import { isCustodyHandle } from './hosts';
import {
  checkRoute,
  hasPrivateOrigin,
  isConnectRoute,
  isEncryptedRoute,
  isHttpsOrigin,
  isLanRoute,
  isPrivateRoute,
  socketOrigin,
} from '@botharness/host-protocol/route';
import { APP_VERSION_HEADER } from '../../core/src/devices/client-compat';
import { privateRelayFailure } from '@botharness/host-protocol/pairing-detail';

export const HOST_KEY_REJECTIONS: ReadonlySet<string> = new Set([
  'channel-authentication-failed',
  'channel-handshake-rejected',
]);

export class ConnectRefused extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

export class ReplyLost extends Error {}

function requestUrl(
  input: string,
  encryption?: HostEncryption,
  trustedHttpsOrigins: readonly string[] = [],
): URL {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new ConnectRefused('route-invalid');
  }
  if (
    (!checkRoute(url.origin, encryption?.privateRelay).ok &&
      !(url.protocol === 'https:' && trustedHttpsOrigins.includes(url.origin)) &&
      !(encryption?.required && isHttpsOrigin(url.origin))) ||
    url.username ||
    url.password ||
    url.hash
  )
    throw new ConnectRefused('route-invalid');
  return url;
}

export function keyBytes(hex: string): Uint8Array {
  if (!/^[0-9a-f]{64}$/u.test(hex)) throw new Error('host-key-invalid');
  return Uint8Array.from(hex.match(/../gu)!, (value) => Number.parseInt(value, 16));
}
export function keyHex(bytes: Uint8Array): string {
  return Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('');
}
export function secureRandom(carrier: HostCarrier): Uint8Array {
  const value = carrier.randomBytes?.() ?? globalThis.crypto?.getRandomValues(new Uint8Array(32));
  if (!value || value.length !== 32) throw new Error('secure-random-unavailable');
  return value;
}
export function base64Bytes(text: string): Uint8Array {
  return Uint8Array.from(atob(text), (value) => value.charCodeAt(0));
}
export function encodeBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let start = 0; start < bytes.length; start += 8192)
    binary += String.fromCharCode(...bytes.subarray(start, start + 8192));
  return btoa(binary);
}

async function blobBytes(blob: Blob, signal: AbortSignal): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') return new Uint8Array(await blob.arrayBuffer());
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    const cleanup = () => signal.removeEventListener('abort', abort);
    const abort = () => {
      cleanup();
      reader.abort();
      reject(new Error('request-cancelled'));
    };
    reader.onload = () => {
      cleanup();
      if (reader.result instanceof ArrayBuffer) resolve(new Uint8Array(reader.result));
      else reject(new Error('channel-body-read-failed'));
    };
    reader.onerror = () => {
      cleanup();
      reject(new Error('channel-body-read-failed'));
    };
    reader.onabort = () => {
      cleanup();
      reject(new Error('request-cancelled'));
    };
    if (signal.aborted) return abort();
    signal.addEventListener('abort', abort, { once: true });
    try {
      reader.readAsArrayBuffer(blob);
    } catch {
      cleanup();
      reject(new Error('channel-body-read-failed'));
    }
  });
}

function sendFailure(error: unknown): string {
  if (error instanceof TypeError) return 'send-not-ready';
  const message = error instanceof Error ? error.message : '';
  return /(?:channel|lan)-[a-z-]{1,40}/u.exec(message)?.[0] ?? 'send-failed';
}

function openWithAdmission(
  raw: HostCarrier,
  url: string,
  events: Omit<Parameters<HostCarrier['openSocket']>[1], 'closed'> & {
    closed(reason: string, token?: string): void;
  },
  tokens: readonly string[],
  admitted?: (token: string) => void,
): HostSocket {
  if (tokens.length === 0) return raw.openSocket(url, events);
  let active: HostSocket;
  let generation = 0;
  let stopped = false;
  const connect = (index: number) => {
    const token = tokens[index]!;
    const attempt = ++generation;
    let opened = false;
    let candidate: HostSocket;
    candidate = raw.openSocket(
      url,
      {
        open() {
          if (stopped || generation !== attempt) return;
          opened = true;
          admitted?.(token);
          events.open();
        },
        message(wire) {
          if (!stopped && generation === attempt) events.message(wire);
        },
        closed(reason) {
          if (stopped || generation !== attempt) return;
          const refusal = !opened ? privateRelayFailure(reason) : undefined;
          if (!opened && index + 1 < tokens.length && (!refusal || refusal.cause === 'http-403')) {
            try {
              connect(index + 1);
              candidate.close();
              return;
            } catch {}
          }
          events.closed(reason, token);
        },
      },
      { Authorization: 'Bearer ' + token, 'X-BotHarness-Admission': token },
    );
    active = candidate;
  };
  connect(0);
  return {
    send: (wire) => active.send(wire),
    close() {
      stopped = true;
      active.close();
    },
    get bufferedAmount() {
      return active.bufferedAmount ?? 0;
    },
  };
}

export function openNoiseSocket(options: {
  origin: string;
  hostId: string;
  encryption: HostEncryption;
  trustedHttpsOrigins?: readonly string[];
  raw: HostCarrier;
  timeoutMs?: number;
  admissionTokens?: readonly string[];
  relayOpened?: (token: string) => void;
  message(value: Record<string, unknown>): void;
  closed(reason: string, opened: boolean, token?: string): void;
}) {
  if (
    !checkRoute(options.origin, options.encryption.privateRelay).ok &&
    !(options.encryption.required && isHttpsOrigin(options.origin)) &&
    !(
      options.trustedHttpsOrigins?.includes(options.origin) &&
      new URL(options.origin).protocol === 'https:' &&
      new URL(options.origin).origin === options.origin
    )
  )
    throw new ConnectRefused('route-invalid');
  const channel = new ConnectChannel({
    role: 'initiator',
    ...(options.raw.keyAgreement === undefined ? {} : { keyAgreement: options.raw.keyAgreement }),
    hostId: options.hostId,
    hostKey: keyBytes(options.encryption.hostKey),
    staticKey: keyBytes(options.encryption.deviceKey),
    ephemeralKey: secureRandom(options.raw),
    route: isLanRoute(options.origin) ? 'lan' : 'connect',
  });
  let done = false;
  let opened = false;
  let nextCredit = 0,
    outstandingBytes = 0;
  const credits = new Map<number, number>();
  let resolve!: () => void, reject!: (error: Error) => void;
  const ready = new Promise<void>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  const fail = (reason: string, token?: string) => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    channel.close();
    credits.clear();
    outstandingBytes = 0;
    socket.close();
    reject(new Error(reason));
    if (token === undefined) options.closed(reason, opened);
    else options.closed(reason, opened, token);
  };
  const timer = setTimeout(() => fail('channel-timeout'), options.timeoutMs ?? 10_000);
  let socket: HostSocket;
  try {
    socket = openWithAdmission(
      options.raw,
      `${socketOrigin(options.origin)}${CONNECT_CHANNEL_PATH}`,
      {
        open: () => {
          opened = true;
          let first: string;
          try {
            first = channel.start();
          } catch {
            fail('channel-handshake-failed:start-failed');
            return;
          }
          try {
            socket.send(first);
          } catch (error) {
            fail(`channel-handshake-failed:${sendFailure(error)}`);
          }
        },
        message: (wire) => {
          let result: ReturnType<ConnectChannel['receive']>;
          try {
            result = channel.receive(wire);
          } catch {
            fail('channel-authentication-failed');
            return;
          }
          try {
            if (result.reply) socket.send(result.reply);
          } catch (error) {
            fail(`channel-handshake-failed:${sendFailure(error)}`);
            return;
          }
          try {
            if (result.ready) {
              clearTimeout(timer);
              resolve();
            }
            if (result.message !== undefined) {
              const value: unknown = JSON.parse(result.message);
              if (!value || typeof value !== 'object' || Array.isArray(value))
                throw new Error('channel-message-invalid');
              const message = value as Record<string, unknown>;
              if (message['type'] === 'ack') {
                const credit = message['credit'];
                const bytes = typeof credit === 'number' ? credits.get(credit) : undefined;
                if (bytes === undefined) throw new Error('channel-credit-invalid');
                credits.delete(credit as number);
                outstandingBytes -= bytes;
              } else options.message(message);
            }
          } catch {
            fail('channel-authentication-failed');
          }
        },
        closed: (reason, token) => fail(reason || 'channel-disconnected', token),
      },
      options.encryption.privateRelay &&
        hasPrivateOrigin(options.encryption.privateRelay, options.origin)
        ? (options.admissionTokens ?? [options.encryption.privateRelay.token])
        : [],
      options.relayOpened,
    );
  } catch (error) {
    clearTimeout(timer);
    channel.close();
    throw error;
  }
  return {
    ready,
    send(value: unknown): void {
      if (done) throw new Error('channel-disconnected');
      try {
        if (credits.size >= 256 || ++nextCredit >= 2 ** 32)
          throw new Error('channel-credit-exhausted');
        const frames = channel.send(
          JSON.stringify({ ...(value as Record<string, unknown>), credit: nextCredit }),
        );
        const size = frames.reduce((total, wire) => total + wire.length, 0);
        if (outstandingBytes + size > 20 * 1024 * 1024) throw new Error('channel-busy');
        outstandingBytes += size;
        credits.set(nextCredit, size);
        for (const wire of frames) {
          if ((socket.bufferedAmount ?? 0) + wire.length > 20 * 1024 * 1024)
            throw new Error('channel-busy');
          socket.send(wire);
        }
      } catch (error) {
        fail('channel-send-failed');
        throw error;
      }
    },
    close: () => fail('channel-disconnected'),
  };
}

interface Session {
  directIce: DirectIceConfig | undefined;
  ready: Promise<void>;
  admitted: boolean;
  send(value: unknown): void;
  close(): void;
  requests: Map<string, { resolve(value: HostResponse): void; reject(error: Error): void }>;
  streams: Map<string, HostSocketEvents>;
}

function waitForAdmission(ready: Promise<void>, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const abort = () => {
      signal.removeEventListener('abort', abort);
      reject(new Error('request-cancelled'));
    };
    signal.addEventListener('abort', abort, { once: true });
    void ready.finally(() => signal.removeEventListener('abort', abort)).then(resolve, reject);
    if (signal.aborted) abort();
  });
}

async function relayAdmissionRefused(
  raw: HostCarrier,
  origin: string,
  token: string,
): Promise<boolean> {
  try {
    const response = await raw.request(`${origin}${CONNECT_CHANNEL_PATH}?admission=1`, {
      method: 'GET',
      redirect: 'error',
      headers: { Authorization: 'Bearer ' + token },
      signal: AbortSignal.timeout(3000),
    });
    if (response.status !== 403) return false;
    const body: unknown = JSON.parse(await response.text());
    return (
      typeof body === 'object' &&
      body !== null &&
      'code' in body &&
      body.code === 'private-relay-admission-refused'
    );
  } catch {
    return false;
  }
}

export const DIRECT_RETRY_MIN_MS = 3_000;
export const DIRECT_RETRY_MAX_MS = 300_000;
export const DIRECT_STABLE_MS = 60_000;

interface DirectRetryBudget {
  failures: number;
  retryAt: number;
  retryDelay: number;
  recoveryAfter: number;
  blocked: boolean;
}

export function createDirectRetryHistory() {
  const origins = new Map<string, DirectRetryBudget>();
  return (origin: string) => {
    let budget = origins.get(origin);
    if (!budget) {
      budget = { failures: 0, retryAt: 0, retryDelay: 0, recoveryAfter: 0, blocked: false };
      origins.set(origin, budget);
    }
    return budget;
  };
}

interface DirectRetry {
  budget: DirectRetryBudget;
  attempt: AbortController | undefined;
  admittedAt: number | undefined;
  retryOnDropUntil: number;
  timer: ReturnType<typeof setTimeout> | undefined;
}

interface EncryptedTransportOptions {
  requireEncryption?: boolean;
  direct?: boolean;
  directRetryHistory?: ReturnType<typeof createDirectRetryHistory>;
  canOpenDirect?(): boolean;
  trustedHttpsOrigins?: readonly string[];
  raw: HostCarrier;
  hostId: string;
  credential: string;
  encryption?: HostEncryption;
}

interface DirectControls {
  retryNow(origin: string): void;
  retire(): void;
  resume(): void;
}

export function encryptedCarrier(options: EncryptedTransportOptions): HostCarrier {
  return createEncryptedTransport(options).carrier;
}

export function createEncryptedTransport(options: EncryptedTransportOptions): {
  carrier: HostCarrier;
  direct?: DirectControls;
} {
  if (options.raw.custody && isCustodyHandle(options.credential)) {
    return {
      carrier: options.raw.custody({ hostId: options.hostId, credential: options.credential }),
    };
  }
  const needsEncryption = (origin: string) =>
    options.encryption?.required === true ||
    (isEncryptedRoute(origin, options.encryption) &&
      !(
        options.trustedHttpsOrigins?.includes(origin) &&
        !isConnectRoute(origin) &&
        !isLanRoute(origin) &&
        !options.encryption?.privateRelay
      ));
  const sessions = new Map<string, Session>();
  const directs = new Map<string, Session>();
  const retries = new Map<string, DirectRetry>();
  const migratedRelays = new Set<string>();
  let next = 0;
  const retryHistory = options.directRetryHistory ?? createDirectRetryHistory();
  let retired = false;
  let closedCarrier = false;
  const session = (origin: string): Session => {
    const existing = sessions.get(origin);
    if (existing) return existing;
    return open(origin, options.raw, sessions);
  };
  const pick = (origin: string): Session => {
    const direct = directs.get(origin);
    return direct?.admitted ? direct : session(origin);
  };
  const open = (origin: string, raw: HostCarrier, registry: Map<string, Session>): Session => {
    if (!options.encryption || options.encryption.protocol !== 'connect-noise-xk-v1')
      throw new ConnectRefused('host-key-required');
    const requests: Session['requests'] = new Map(),
      streams: Session['streams'] = new Map();
    let resolve!: () => void, reject!: (error: Error) => void;
    const ready = new Promise<void>((yes, no) => {
      resolve = yes;
      reject = no;
    });
    let settled = false;
    const privateRelay = options.encryption.privateRelay;
    const relayOrigin =
      registry === sessions && privateRelay && hasPrivateOrigin(privateRelay, origin);
    const useDeviceToken =
      privateRelay?.protocol === PRIVATE_RELAY_V3 || migratedRelays.has(origin);
    const deviceToken =
      relayOrigin && (useDeviceToken || privateRelay.origin === origin)
        ? deviceRelayToken(origin, options.credential)
        : undefined;
    if (relayOrigin && useDeviceToken && !deviceToken) throw new ConnectRefused('device-unknown');
    const socket = openNoiseSocket({
      ...options,
      raw,
      origin,
      encryption: options.encryption,
      ...(privateRelay && deviceToken
        ? {
            admissionTokens: useDeviceToken ? [deviceToken] : [privateRelay.token, deviceToken],
            relayOpened: (token: string) => {
              if (token === deviceToken) migratedRelays.add(origin);
            },
          }
        : {}),
      closed: (reason, opened, token) => {
        if (registry.get(origin) === current) registry.delete(origin);
        if (registry === directs && !closedCarrier && !retired) {
          if (HOST_KEY_REJECTIONS.has(reason)) blockDirect(origin);
          else {
            const state = retryState(origin);
            qualifyStableDirect(state);
            retryDirect(origin);
            if (state.retryOnDropUntil > Date.now()) {
              state.retryOnDropUntil = 0;
              queueMicrotask(() => upgrade(origin, true));
            }
          }
        }
        clearTimeout(deadline);
        clearInterval(heartbeat);
        const relayFailure = relayOrigin && !opened ? privateRelayFailure(reason) : undefined;
        const error = HOST_KEY_REJECTIONS.has(reason)
          ? new ConnectRefused(reason)
          : new Error(relayFailure?.code ?? reason);
        if (deviceToken && token === deviceToken && relayFailure?.cause === 'http-403') {
          void relayAdmissionRefused(raw, origin, deviceToken).then((refused) => {
            reject(refused ? new ConnectRefused('device-unknown') : error);
          });
          return;
        }
        reject(error);
        for (const item of requests.values()) item.reject(error);
        for (const stream of streams.values()) stream.closed(reason);
        requests.clear();
        streams.clear();
      },
      message: (value) => {
        if (value['type'] === 'refused') {
          reject(new ConnectRefused(String(value['code'])));
          socket.close();
          return;
        }
        if (!settled) {
          if (value['type'] !== 'admitted') throw new Error('channel-admission-invalid');
          settled = true;
          current.directIce =
            value['directIce'] === undefined && !isPrivateRoute(origin)
              ? { kind: 'enabled', stunServers: PUBLIC_DIRECT_STUN }
              : parseDirectIceConfig(value['directIce']);
          current.admitted = true;
          clearTimeout(deadline);
          resolve();
          if (registry === directs) retryState(origin).admittedAt = Date.now();
          else if (options.direct !== false && options.raw.openDirect) {
            upgrade(origin, true);
          }
          return;
        }
        if (value['type'] === 'pong') return;
        const id = String(value['id']);
        if (value['type'] === 'response') {
          const pending = requests.get(id);
          if (!pending) return;
          if (typeof value['status'] !== 'number' || typeof value['body'] !== 'string')
            throw new Error('channel-response-invalid');
          const bytes = base64Bytes(value['body']);
          requests.delete(id);
          pending.resolve({
            status: value['status'],
            contentType:
              typeof value['contentType'] === 'string'
                ? value['contentType']
                : 'application/octet-stream',
            bytes: async () => bytes,
            text: async () => new TextDecoder().decode(bytes),
          });
        } else if (value['type'] === 'opened') streams.get(id)?.open();
        else if (value['type'] === 'message' && typeof value['text'] === 'string')
          streams.get(id)?.message(value['text']);
        else if (value['type'] === 'closed') {
          streams.get(id)?.closed('channel-stream-closed');
          streams.delete(id);
        } else throw new Error('channel-response-invalid');
      },
    });
    const deadline = setTimeout(() => {
      reject(new Error('channel-admission-timeout'));
      socket.close();
    }, 15_000);
    void socket.ready.then(
      () => {
        try {
          socket.send({
            type: 'admit',
            credential: options.credential,
            relayProtocol: PRIVATE_RELAY_V3,
          });
        } catch {
          socket.close();
        }
      },
      () => {},
    );
    const heartbeat = setInterval(() => {
      if (settled) {
        try {
          socket.send({ type: 'ping' });
        } catch {}
      }
    }, 20_000);
    const current: Session = {
      directIce: undefined,
      ready,
      admitted: false,
      requests,
      streams,
      send: (value) => socket.send(value),
      close: socket.close,
    };
    registry.set(origin, current);
    return current;
  };
  const retryState = (origin: string): DirectRetry => {
    let state = retries.get(origin);
    if (!state) {
      state = {
        budget: retryHistory(origin),
        attempt: undefined,
        admittedAt: undefined,
        retryOnDropUntil: 0,
        timer: undefined,
      };
      retries.set(origin, state);
    }
    return state;
  };
  const blockDirect = (origin: string) => {
    if (closedCarrier || retired) return;
    const state = retryState(origin);
    state.budget.blocked = true;
    clearTimeout(state.timer);
    state.timer = undefined;
  };
  const backOffDirect = (budget: DirectRetryBudget) => {
    const ceiling = Math.min(DIRECT_RETRY_MAX_MS, DIRECT_RETRY_MIN_MS * 2 ** budget.failures);
    const delay = Math.round(
      ceiling + Math.random() * (ceiling === DIRECT_RETRY_MAX_MS ? -15_000 : ceiling / 4),
    );
    budget.failures = Math.min(budget.failures + 1, 16);
    budget.retryDelay = delay;
    budget.retryAt = Date.now() + delay;
  };
  const qualifyStableDirect = (state: DirectRetry) => {
    const { budget, admittedAt } = state;
    if (
      admittedAt !== undefined &&
      Date.now() - admittedAt >= Math.max(DIRECT_STABLE_MS, budget.retryDelay * 2)
    )
      budget.failures = 0;
    state.admittedAt = undefined;
  };
  const retryDirect = (origin: string) => {
    if (closedCarrier || retired) return;
    const state = retryState(origin);
    if (state.budget.blocked || state.timer) return;
    backOffDirect(state.budget);
    scheduleDirect(origin, state);
  };
  const scheduleDirect = (origin: string, state: DirectRetry) => {
    state.timer ??= setTimeout(
      () => {
        state.timer = undefined;
        upgrade(origin);
      },
      Math.max(0, state.budget.retryAt - Date.now()),
    );
  };
  const upgrade = (origin: string, immediate = false) => {
    const openDirect = options.raw.openDirect;
    if (
      options.direct === false ||
      options.credential.startsWith('member.') ||
      !openDirect ||
      closedCarrier ||
      retired ||
      options.canOpenDirect?.() === false ||
      isLanRoute(origin)
    )
      return;
    const state = retryState(origin);
    const relay = sessions.get(origin);
    const ice = relay?.directIce;
    if (
      state.budget.blocked ||
      state.attempt ||
      directs.has(origin) ||
      !relay?.admitted ||
      ice?.kind !== 'enabled'
    )
      return;
    const now = Date.now();
    if (state.budget.retryAt > now) {
      if (!immediate || state.budget.recoveryAfter > now) {
        scheduleDirect(origin, state);
        return;
      }
      state.budget.recoveryAfter = now + Math.max(DIRECT_STABLE_MS, state.budget.retryDelay);
    }
    clearTimeout(state.timer);
    state.timer = undefined;
    const attempt = new AbortController();
    state.attempt = attempt;
    void (async () => {
      const factory = await openDirect(
        async (offer) => {
          const response = await relayRequest(relay, origin + '/botharness-device/direct', {
            method: 'POST',
            body: JSON.stringify({ offer }),
            signal: AbortSignal.any([attempt.signal, AbortSignal.timeout(15_000)]),
          });
          const value = JSON.parse(await response.text()) as { ok?: boolean; answer?: unknown };
          if (!value.ok || typeof value.answer !== 'string') throw new Error('direct-refused');
          return value.answer;
        },
        ice.stunServers,
        attempt.signal,
      );
      if (!factory) {
        blockDirect(origin);
        return;
      }
      if (closedCarrier || retired) {
        factory({ open() {}, message() {}, closed() {} }).close();
        return;
      }
      const direct = open(
        origin,
        { ...options.raw, openSocket: (_url, events) => factory(events) },
        directs,
      );
      await direct.ready;
      if (closedCarrier) direct.close();
    })()
      .catch((error: unknown) => {
        if (error instanceof ConnectRefused) blockDirect(origin);
        else retryDirect(origin);
      })
      .finally(() => {
        state.attempt = undefined;
      });
  };
  const relayRequest = async (
    current: Session,
    url: string,
    init: HostRequest,
  ): Promise<HostResponse> => {
    const parsed = requestUrl(url, options.encryption, options.trustedHttpsOrigins);
    await waitForAdmission(current.ready, init.signal);
    if (init.signal.aborted) throw new Error('request-cancelled');
    if (
      typeof init.body !== 'string' &&
      init.body !== undefined &&
      init.body.size > 4 * 1024 * 1024
    )
      throw new Error('channel-body-too-large');
    if (
      typeof init.body === 'string' &&
      new TextEncoder().encode(init.body).length > 4 * 1024 * 1024
    )
      throw new Error('channel-body-too-large');
    const body =
      typeof init.body === 'string'
        ? init.body
        : init.body === undefined
          ? undefined
          : encodeBase64(await blobBytes(init.body, init.signal));
    if (init.signal.aborted) throw new Error('request-cancelled');
    if (current.requests.size >= 32) throw new Error('channel-busy');
    const id = String(++next);
    return new Promise<HostResponse>((resolve, reject) => {
      let sent = false;
      const abort = () => {
        current.requests.delete(id);
        try {
          current.send({ type: 'cancel', id });
        } catch {}
        reject(new ReplyLost('request-cancelled'));
      };
      const cleanup = () => init.signal.removeEventListener('abort', abort);
      init.signal.addEventListener('abort', abort, { once: true });
      current.requests.set(id, {
        resolve: (value) => {
          cleanup();
          resolve(value);
        },
        reject: (error) => {
          cleanup();
          reject(sent && !(error instanceof ConnectRefused) ? new ReplyLost(error.message) : error);
        },
      });
      try {
        current.send({
          type: 'request',
          id,
          path: parsed.pathname + parsed.search,
          method: init.method,
          ...(body === undefined ? {} : { body }),
          encoding: typeof init.body === 'string' ? 'text' : 'base64',
          contentType: init.headers?.['content-type'],
          ...(init.headers?.[APP_VERSION_HEADER] === undefined
            ? {}
            : { appVersion: init.headers[APP_VERSION_HEADER] }),
        });
        sent = true;
      } catch (error) {
        cleanup();
        current.requests.delete(id);
        reject(error instanceof Error ? error : new Error(String(error), { cause: error }));
      }
    });
  };
  const direct: DirectControls = {
    retire() {
      if (closedCarrier || retired) return;
      retired = true;
      for (const [origin, state] of retries) {
        const direct = directs.get(origin);
        if (!state.timer && (direct || state.attempt)) {
          qualifyStableDirect(state);
          backOffDirect(state.budget);
        }
        if (!direct?.admitted) state.attempt?.abort();
        clearTimeout(state.timer);
      }
    },
    resume() {
      for (const origin of sessions.keys()) upgrade(origin, true);
    },
    retryNow(origin) {
      if (closedCarrier || retired || options.direct === false || !options.raw.openDirect) return;
      if (directs.get(origin)?.admitted) {
        const state = retryState(origin);
        if (state.budget.recoveryAfter <= Date.now()) state.retryOnDropUntil = Date.now() + 5_000;
        return;
      }
      upgrade(origin, true);
    },
  };
  const carrier: HostCarrier = {
    randomBytes: () => secureRandom(options.raw),
    close: () => {
      if (closedCarrier) return;
      closedCarrier = true;
      for (const state of retries.values()) {
        state.attempt?.abort();
        clearTimeout(state.timer);
      }
      retries.clear();
      for (const current of sessions.values()) current.close();
      for (const current of directs.values()) current.close();
      sessions.clear();
      directs.clear();
    },
    async request(url, init) {
      if (closedCarrier) throw new Error('channel-disconnected');
      const parsed = requestUrl(url, options.encryption, options.trustedHttpsOrigins);
      if (!options.requireEncryption && !needsEncryption(parsed.origin))
        return options.raw.request(url, init);
      if (init.signal.aborted) throw new Error('request-cancelled');
      return relayRequest(pick(parsed.origin), url, init);
    },
    openSocket(url, events, headers): HostSocket {
      const parsed = requestUrl(
        url.replace(/^ws/u, 'http'),
        options.encryption,
        options.trustedHttpsOrigins,
      );
      if (!options.requireEncryption && !needsEncryption(parsed.origin))
        return options.raw.openSocket(url, events, headers);
      let current: Session | undefined,
        done = false;
      const id = String(++next);
      void (async () => {
        try {
          if (closedCarrier) throw new Error('channel-disconnected');
          current = pick(parsed.origin);
          await current.ready;
          if (done) return;
          if (current.streams.size >= 4) throw new Error('channel-busy');
          current.streams.set(id, events);
          current.send({ type: 'open', id, path: parsed.pathname });
        } catch (error) {
          if (!done) events.closed(error instanceof Error ? error.message : 'channel-refused');
        }
      })();
      return {
        send: (text) => {
          if (!current || done) throw new Error('channel-disconnected');
          current.send({ type: 'send', id, text });
        },
        close: () => {
          if (done) return;
          done = true;
          current?.streams.delete(id);
          try {
            current?.send({ type: 'close', id });
          } catch {}
        },
      };
    },
  };
  return { carrier, direct };
}
import { deviceRelayToken, PRIVATE_RELAY_V3 } from '@botharness/host-protocol/private-relay';
