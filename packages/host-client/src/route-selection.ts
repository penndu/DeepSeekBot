import { CONNECT_CHANNEL_PATH } from '@botharness/host-protocol/noise/channel';
import {
  hasPrivateOrigin,
  isDeviceRoute,
  isEncryptedRoute,
  isHttpsOrigin,
  isLanRoute,
} from '@botharness/host-protocol/route';
import type { RouteFailure } from '@botharness/host-protocol/route-failure';
import type { HostClientOptions, RouteCheck } from './client-contract';
import {
  CredentialRefused,
  MethodRefused,
  Unreachable,
  failedRouteCheck,
  routeFailureOf,
  unreachableRouteCheck,
} from './client-errors';
import { record } from './client-wire';
import {
  ConnectRefused,
  HOST_KEY_REJECTIONS,
  keyHex,
  openNoiseSocket,
  secureRandom,
} from './encrypted-carrier';

const HEAD_START_MS = 500;
export const ROUTE_HEALTH_INTERVAL_MS = 20_000;
export const ROUTE_PROBE_TIMEOUT_MS = 2_500;
export const ROUTE_SWITCH_COOLDOWN_MS = 60_000;
type Probe =
  | { status: 'ready' | 'unchecked' | 'wrong-host' }
  | { status: 'silent'; reason?: RouteFailure }
  | { status: 'refused'; code: string };

export function probeRoute(
  options: HostClientOptions,
  route: string,
  signal: AbortSignal,
): Promise<Probe> {
  const { carrier, encryption, hostId } = options;
  if (!hostId || (!isDeviceRoute(route, encryption) && !(options.member && isHttpsOrigin(route))))
    return Promise.resolve({ status: 'unchecked' });
  if (isEncryptedRoute(route, encryption) && !hasPrivateOrigin(encryption?.privateRelay, route)) {
    if (!encryption) return Promise.resolve({ status: 'unchecked' });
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
        return { status: 'ready' };
      } catch (error) {
        if (error instanceof Error && HOST_KEY_REJECTIONS.has(error.message))
          return { status: 'refused', code: error.message };
        throw error;
      } finally {
        probeSignal.removeEventListener('abort', close);
        close();
      }
    });
  }
  if (isLanRoute(route)) return Promise.resolve({ status: 'unchecked' });
  return deadline(signal, async (probeSignal) => {
    const response = await carrier.request(route + CONNECT_CHANNEL_PATH, {
      method: 'GET',
      redirect: 'error',
      signal: probeSignal,
    });
    if (response.status === 401 || response.status === 403 || response.status === 404)
      return { status: 'unchecked' };
    if (response.status !== 200) return { status: 'silent', reason: 'host-error' };
    const answer = record(JSON.parse(await response.text()));
    const id = record(answer['host'])['id'];
    if (typeof id !== 'string') return { status: 'unchecked' };
    if (id !== hostId) return { status: 'wrong-host' };
    const key = record(answer['encryption'])['publicKey'];
    if (encryption === undefined) return { status: 'ready' };
    if (typeof key !== 'string') return { status: 'unchecked' };
    return { status: key === encryption.hostKey ? 'ready' : 'wrong-host' };
  });
}

function deadline(
  signal: AbortSignal,
  work: (signal: AbortSignal) => Promise<Probe>,
): Promise<Probe> {
  if (signal.aborted) return Promise.resolve({ status: 'silent' });
  return new Promise((resolve) => {
    const controller = new AbortController();
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
    };
    const cancel = (result: Probe) => {
      finish();
      controller.abort();
      resolve(result);
    };
    const abort = () => cancel({ status: 'silent' });
    const timer = setTimeout(
      () => cancel({ status: 'silent', reason: 'timeout' }),
      ROUTE_PROBE_TIMEOUT_MS,
    );
    signal.addEventListener('abort', abort, { once: true });
    void work(controller.signal).then(
      (result) => {
        finish();
        resolve(result);
      },
      (error: unknown) => {
        finish();
        const reason = routeFailureOf(error);
        resolve(reason === undefined ? { status: 'silent' } : { status: 'silent', reason });
      },
    );
  });
}

async function* routeCandidates(
  routes: readonly string[],
  probe: (route: string) => Promise<Probe>,
  signal: AbortSignal,
  deferred?: string,
) {
  if (routes.length < 2) {
    yield* routes;
    return;
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const headStart = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), HEAD_START_MS);
  });
  const completed: { route: string; result: Probe }[] = [];
  let wake: (() => void) | undefined;
  const checks = routes.map((route) => {
    const result = probe(route).then((result) => {
      completed.push({ route, result });
      wake?.();
      return result;
    });
    return { route, early: Promise.race([result, headStart]) };
  });
  try {
    const tried = new Set<string>();
    const fallback = new Map<string, 'unchecked' | 'silent'>();
    for (const { route, early } of checks) {
      if (route === deferred) continue;
      const result = await early;
      if (signal.aborted) return;
      if (
        result?.status === 'ready' ||
        result?.status === 'refused' ||
        (result?.status === 'unchecked' && !isLanRoute(route))
      ) {
        tried.add(route);
        yield route;
      }
    }
    for (let index = 0; index < checks.length; index += 1) {
      if (completed.length === index) {
        await new Promise<void>((resolve) => {
          wake = resolve;
        });
        wake = undefined;
      }
      if (signal.aborted) return;
      const entry = completed[index];
      if (entry === undefined || tried.has(entry.route)) continue;
      const { route, result } = entry;
      if (result.status === 'refused') yield route;
      else if (route === deferred) continue;
      else if (result.status === 'ready') yield route;
      else if (result.status === 'unchecked' || result.status === 'silent')
        fallback.set(route, result.status);
    }
    for (const status of ['unchecked', 'silent']) {
      for (const route of routes) {
        if (signal.aborted) return;
        if (fallback.get(route) === status) yield route;
      }
    }
    if (
      deferred !== undefined &&
      !signal.aborted &&
      completed.some(({ route, result }) => route === deferred && result.status !== 'wrong-host')
    )
      yield deferred;
  } finally {
    clearTimeout(timer);
  }
}

export async function selectRoute(options: {
  routes: readonly string[];
  preferred?: string;
  deferred?: string;
  signal: AbortSignal;
  probe(route: string): Promise<Probe>;
  verify(route: string): Promise<unknown>;
  failed(route: string, error: unknown): void;
  isCurrent(): boolean;
}): Promise<string> {
  let failure: unknown;
  const refusal: { error?: MethodRefused } = {};
  const throwIfRefused = () => {
    if (refusal.error) throw refusal.error;
  };
  const candidates = routeCandidates(
    options.routes,
    async (route) => {
      const result = await options.probe(route);
      if (result.status === 'refused' && refusal.error === undefined && options.isCurrent()) {
        refusal.error = new MethodRefused(result.code, 'The Host key could not be verified.');
        options.failed(route, refusal.error);
      }
      return result;
    },
    options.signal,
    options.deferred,
  );
  const ordered = (async function* () {
    if (options.preferred !== undefined) yield options.preferred;
    for await (const route of candidates) if (route !== options.preferred) yield route;
  })();
  for await (const route of ordered) {
    if (!options.isCurrent()) break;
    throwIfRefused();
    try {
      await options.verify(route);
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
      continue;
    }
    throwIfRefused();
    if (options.isCurrent()) return route;
  }
  throwIfRefused();
  throw failure instanceof Error ? failure : new Unreachable('The Host could not be reached.');
}

export function createRouteSelection(observation: {
  options: HostClientOptions;
  checks: Map<string, RouteCheck>;
  hasRoute(route: string): boolean;
  verifyRecovery(route: string, signal: AbortSignal): Promise<unknown>;
  publish(): void;
}) {
  let active: AbortController | undefined;
  const probe = async (route: string, signal: AbortSignal, isCurrent: () => boolean) => {
    const previous = observation.checks.get(route);
    const result = await probeRoute(observation.options, route, signal);
    if (
      (result.status === 'silent' ||
        result.status === 'wrong-host' ||
        result.status === 'refused') &&
      !signal.aborted &&
      isCurrent() &&
      observation.hasRoute(route) &&
      observation.checks.get(route) === previous
    ) {
      observation.checks.set(
        route,
        result.status === 'silent' && result.reason !== undefined
          ? { status: 'unreachable', reason: result.reason }
          : { status: 'unreachable' },
      );
      observation.publish();
    }
    return result;
  };
  return {
    abort() {
      active?.abort();
    },
    probe,
    async verifyRecovery(route: string, signal: AbortSignal, isCurrent: () => boolean) {
      const current = () => isCurrent() && !signal.aborted;
      try {
        await observation.verifyRecovery(route, signal);
        if (current()) observation.checks.set(route, { status: 'verified' });
        return true;
      } catch (error) {
        if (current()) observation.checks.set(route, unreachableRouteCheck(error));
        return false;
      } finally {
        if (current()) observation.publish();
      }
    },
    async pick(input: {
      routes: readonly string[];
      preferred?: string;
      deferred?: string;
      verify(route: string, signal: AbortSignal): Promise<unknown>;
      isCurrent(): boolean;
    }) {
      active?.abort();
      const controller = new AbortController();
      active = controller;
      const probes = new Map<string, Promise<Probe>>();
      const tried = new Set<string>();
      const release = () => {
        controller.abort();
        if (active === controller) active = undefined;
      };
      try {
        const selected = await selectRoute({
          ...input,
          signal: controller.signal,
          probe(route) {
            const pending = probe(route, controller.signal, input.isCurrent);
            probes.set(route, pending);
            return pending;
          },
          verify(route) {
            tried.add(route);
            return input.verify(route, controller.signal);
          },
          failed: (route, error) => observation.checks.set(route, failedRouteCheck(error)),
        });
        observation.checks.set(selected, { status: 'verified' });
        void Promise.allSettled(probes.values()).then(release);
        return {
          route: selected,
          recoverLate(recover: (routes: readonly string[]) => Promise<void> | void) {
            const higher = input.routes
              .slice(0, input.routes.indexOf(selected))
              .filter((route) => !tried.has(route));
            if (higher.length === 0) return;
            void Promise.all(higher.map((route) => probes.get(route)))
              .then((results) => {
                const ready = higher.filter((_, index) => results[index]?.status === 'ready');
                if (ready.length > 0) return recover(ready);
              })
              .catch(() => undefined);
          },
        };
      } catch (error) {
        release();
        throw error;
      }
    },
  };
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
      readyRoutes?: readonly string[];
      probe(route: string, signal: AbortSignal): Promise<Probe>;
      verify(route: string, signal: AbortSignal): Promise<boolean>;
      isCurrent(): boolean;
    }) {
      if (controller !== undefined) return;
      const now = Date.now();
      const { readyRoutes } = options;
      const routes = options.routes.filter(
        (route) => (readyRoutes?.includes(route) ?? true) && (silent.get(route)?.until ?? 0) <= now,
      );
      if (routes.length === 0) return;
      const active = new AbortController();
      controller = active;
      const backOff = (route: string) => {
        const attempts = (silent.get(route)?.attempts ?? 0) + 1;
        silent.set(route, {
          attempts,
          until: now + ROUTE_HEALTH_INTERVAL_MS * 2 ** Math.min(attempts - 1, 5),
        });
      };
      try {
        const checks = routes.map(async (route): Promise<Probe> => {
          if (readyRoutes !== undefined) return { status: 'ready' };
          const result = await options.probe(route, active.signal);
          if (
            !active.signal.aborted &&
            options.isCurrent() &&
            (result.status === 'silent' ||
              result.status === 'wrong-host' ||
              result.status === 'refused')
          )
            backOff(route);
          return result;
        });
        for (const [index, route] of routes.entries()) {
          const result = await checks[index];
          if (active.signal.aborted || !options.isCurrent()) return;
          if (result?.status !== 'ready' && result?.status !== 'unchecked') continue;
          const ready = await options.verify(route, active.signal);
          if (active.signal.aborted || !options.isCurrent()) return;
          if (ready) {
            silent.delete(route);
            return route;
          }
          backOff(route);
        }
      } finally {
        active.abort();
        if (controller === active) controller = undefined;
      }
    },
  };
}
