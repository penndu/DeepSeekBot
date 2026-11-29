import { CONNECT_CHANNEL_PATH } from '@botharness/host-protocol/noise/channel';
import {
  hasPrivateOrigin,
  isDeviceRoute,
  isEncryptedRoute,
  isHttpsOrigin,
  isLanRoute,
} from '@botharness/host-protocol/route';
import type { HostClientOptions } from './client-contract';
import { CredentialRefused, MethodRefused, Unreachable } from './client-errors';
import { record } from './client-wire';
import {
  ConnectRefused,
  HOST_KEY_REJECTIONS,
  keyHex,
  openNoiseSocket,
  secureRandom,
} from './encrypted-carrier';

const HEAD_START_MS = 500;
export const ROUTE_PROBE_TIMEOUT_MS = 2_500;
export const ROUTE_SWITCH_COOLDOWN_MS = 60_000;
type Probe = 'ready' | 'unchecked' | 'silent' | 'wrong-host' | 'refused';

export function probeRoute(
  options: HostClientOptions,
  route: string,
  signal: AbortSignal,
): Promise<Probe> {
  const { carrier, encryption, hostId } = options;
  if (!hostId || (!isDeviceRoute(route, encryption) && !(options.member && isHttpsOrigin(route))))
    return Promise.resolve('unchecked');
  if (isEncryptedRoute(route, encryption) && !hasPrivateOrigin(encryption?.privateRelay, route)) {
    if (!encryption) return Promise.resolve('unchecked');
    return deadline(signal, async (probeSignal) => {
      const throwawayKey = keyHex(secureRandom(carrier));
      const socket = openNoiseSocket({
        raw: carrier,
        origin: route,
        hostId,
        encryption: { ...encryption, deviceKey: throwawayKey },
        timeoutMs: ROUTE_PROBE_TIMEOUT_MS,
        message() {},
        closed() {},
      });
      const close = () => socket.close();
      probeSignal.addEventListener('abort', close, { once: true });
      try {
        await socket.ready;
        return 'ready';
      } catch (error) {
        if (error instanceof Error && HOST_KEY_REJECTIONS.has(error.message)) return 'refused';
        throw error;
      } finally {
        probeSignal.removeEventListener('abort', close);
        close();
      }
    });
  }
  if (isLanRoute(route)) return Promise.resolve('unchecked');
  return deadline(signal, async (probeSignal) => {
    const response = await carrier.request(route + CONNECT_CHANNEL_PATH, {
      method: 'GET',
      redirect: 'error',
      signal: probeSignal,
    });
    if (response.status === 401 || response.status === 403 || response.status === 404)
      return 'unchecked';
    if (response.status !== 200) return 'silent';
    const answer = record(JSON.parse(await response.text()));
    const id = record(answer['host'])['id'];
    if (typeof id !== 'string') return 'unchecked';
    if (id !== hostId) return 'wrong-host';
    const key = record(answer['encryption'])['publicKey'];
    if (encryption === undefined) return 'ready';
    if (typeof key !== 'string') return 'unchecked';
    return key === encryption.hostKey ? 'ready' : 'wrong-host';
  });
}

function deadline(
  signal: AbortSignal,
  work: (signal: AbortSignal) => Promise<Probe>,
): Promise<Probe> {
  if (signal.aborted) return Promise.resolve('silent');
  return new Promise((resolve) => {
    const controller = new AbortController();
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
    };
    const abort = () => {
      finish();
      controller.abort();
      resolve('silent');
    };
    const timer = setTimeout(abort, ROUTE_PROBE_TIMEOUT_MS);
    signal.addEventListener('abort', abort, { once: true });
    void work(controller.signal).then(
      (result) => {
        finish();
        resolve(result);
      },
      () => {
        finish();
        resolve('silent');
      },
    );
  });
}

export async function* routeCandidates(
  routes: readonly string[],
  probe: (route: string) => Promise<Probe>,
  signal: AbortSignal,
) {
  if (routes.length < 2) {
    yield* routes;
    return;
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const headStart = new Promise<'silent'>((resolve) => {
    timer = setTimeout(resolve, HEAD_START_MS, 'silent');
  });
  const checks = routes.map((route) => {
    const result = probe(route);
    return { route, result, early: Promise.race([result, headStart]) };
  });
  try {
    const skipped: typeof checks = [];
    for (const check of checks) {
      if (signal.aborted) return;
      const result = await check.early;
      if (result === 'silent' || (result === 'unchecked' && isLanRoute(check.route)))
        skipped.push(check);
      else if (result !== 'wrong-host') yield check.route;
    }
    const late = await Promise.all(skipped.map(({ result }) => result));
    for (const status of ['ready', 'unchecked', 'silent']) {
      for (const [index, { route }] of skipped.entries()) {
        if (signal.aborted) return;
        if (late[index] === status) yield route;
      }
    }
  } finally {
    clearTimeout(timer);
  }
}

export async function selectRoute(options: {
  routes: readonly string[];
  preferred?: string;
  signal: AbortSignal;
  probe(route: string): Promise<Probe>;
  verify(route: string): Promise<unknown>;
  failed(route: string, error: unknown): void;
  isCurrent(): boolean;
}): Promise<string> {
  let failure: unknown;
  const candidates = routeCandidates(options.routes, options.probe, options.signal);
  const ordered = (async function* () {
    if (options.preferred !== undefined) yield options.preferred;
    for await (const route of candidates) if (route !== options.preferred) yield route;
  })();
  for await (const route of ordered) {
    if (!options.isCurrent()) break;
    try {
      await options.verify(route);
      if (options.isCurrent()) return route;
    } catch (error) {
      if (!options.isCurrent()) throw error;
      options.failed(route, error);
      if (
        error instanceof ConnectRefused ||
        error instanceof CredentialRefused ||
        error instanceof MethodRefused
      )
        throw error;
      failure = error;
    }
  }
  throw failure instanceof Error ? failure : new Unreachable('The Host could not be reached.');
}

export function createRouteRecovery() {
  const silent = new Map<string, { attempts: number; until: number }>();
  let controller: AbortController | undefined;
  return {
    reset() {
      controller?.abort();
      controller = undefined;
      silent.clear();
    },
    async check(options: {
      routes: readonly string[];
      probe(route: string, signal: AbortSignal): Promise<Probe>;
      verify(route: string, signal: AbortSignal): Promise<boolean>;
      isCurrent(): boolean;
    }) {
      if (controller !== undefined) return;
      const now = Date.now();
      const routes = options.routes.filter((route) => (silent.get(route)?.until ?? 0) <= now);
      if (routes.length === 0) return;
      const active = new AbortController();
      controller = active;
      try {
        const checks = routes.map(async (route) => {
          const result = await options.probe(route, active.signal);
          if (!active.signal.aborted && options.isCurrent()) {
            const attempts = (silent.get(route)?.attempts ?? 0) + 1;
            if (result === 'silent' || result === 'wrong-host')
              silent.set(route, { attempts, until: now + 20_000 * 2 ** Math.min(attempts, 5) });
          }
          return result;
        });
        for (const [index, route] of routes.entries()) {
          const result = await checks[index];
          if (active.signal.aborted || !options.isCurrent()) return;
          if (result !== 'ready' && result !== 'unchecked') continue;
          const ready = await options.verify(route, active.signal);
          if (active.signal.aborted || !options.isCurrent()) return;
          if (ready) {
            silent.delete(route);
            return route;
          }
          const attempts = (silent.get(route)?.attempts ?? 0) + 1;
          silent.set(route, { attempts, until: now + 20_000 * 2 ** Math.min(attempts, 5) });
        }
      } finally {
        active.abort();
        if (controller === active) controller = undefined;
      }
    },
  };
}
