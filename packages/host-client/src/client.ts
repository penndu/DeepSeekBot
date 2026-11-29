import type { HostSocket } from '@botharness/host-protocol/carrier';
import {
  isConnectRoute,
  isDeviceRoute,
  isEncryptedRoute,
  isLanRoute,
  socketOrigin,
} from '@botharness/host-protocol/route';
import {
  REMOTE_STREAM_MUX_PATH,
  type ActivityLiveFrame,
  type MuxClientFrame,
  type MuxServerFrame,
  type RosterLiveFrame,
  type RosterResourceChange,
} from '@botharness/host-protocol/wire';
import {
  APP_VERSION_HEADER,
  MIN_HOST_VERSION,
  belowMinimum,
} from '../../core/src/devices/client-compat';
import { listBots } from './bots';
import type {
  ConnectionState,
  HostClient,
  HostClientOptions,
  HostCompatibility,
  HostSnapshot,
  RouteCheck,
  StreamHandlers,
} from './client-contract';
import {
  CredentialRefused,
  MethodRefused,
  Unreachable,
  hostKeyRejected,
  failedRouteCheck,
  hostLacksMethod,
  unreachableRouteCheck,
} from './client-errors';
import { createHostRequests } from './client-requests';
import { createHostResources } from './client-resources';
import { createHostRoster } from './client-roster';
import { createRosterView } from './client-roster-view';
import { createHostSnapshotSharing } from './client-snapshot-sharing';
import { id, record } from './client-wire';
import { readComputerAvailability } from './computer-availability';
import { encryptedCarrier } from './encrypted-carrier';
import { learnedRoutes, preferredRoutes } from './learned-routes';
import { DEVICE_PREFIX } from './pairing';
import { openResumeProbe } from './resume-probe';
import {
  createRouteRecovery,
  probeRoute,
  ROUTE_PROBE_TIMEOUT_MS,
  ROUTE_SWITCH_COOLDOWN_MS,
  selectRoute,
} from './route-selection';

export type {
  ConnectionState,
  RosterBot,
  RosterHuman,
  RosterChannel,
  RosterSection,
  TopOrderEntry,
  RosterArrangement,
  RosterView,
  HostCompatibility,
  HostSnapshot,
  RemoteSource,
  StreamHandlers,
  HostClient,
  HostApiInit,
  HostApiAnswer,
  HostClientOptions,
} from './client-contract';
export { deviceRefusal, MethodRefused, type DeviceRefusal } from './client-errors';
export { REUSE_ON_RECONNECT_MS } from './client-roster';
export { arrangementOf } from './client-roster-view';

interface Follower {
  endpoint: string;
  args: Record<string, unknown>;
  handlers: StreamHandlers;
  streamId?: string | undefined;
  reopen?: ReturnType<typeof setTimeout> | undefined;
}

export const MAX_RECONNECT_DELAY_MS = 30_000;
export const HOST_KEY_REJECTION_LIMIT = 3;
export const STABLE_CONNECTION_MS = 60_000;
export const defaultBackoff = (attempt: number): number =>
  Math.min(MAX_RECONNECT_DELAY_MS, 500 * 2 ** (attempt - 1));

function subscribe<T>(listeners: Set<T>, listener: T): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function createHostClient(options: HostClientOptions): HostClient {
  const carrier = encryptedCarrier({
    raw: options.carrier,
    ...(options.member ? { trustedHttpsOrigins: options.routes } : {}),
    hostId: options.hostId ?? '',
    credential: options.credential,
    ...(options.encryption === undefined ? {} : { encryption: options.encryption }),
  });
  let routeOrder = options.routeOrder;
  let knownRoutes = options.routes;
  let routes = preferredRoutes(knownRoutes, routeOrder);
  let routePreference = options.routePreference;
  let changingPreference = false;
  let preferenceRevision = 0;
  let routeChangePending = false;
  const routeChecks = new Map<string, RouteCheck>();
  const authorization = { authorization: `Device ${options.credential}` };
  const appVersion = options.appVersion ?? options.carrier.appVersion;
  const jsonAuthorization = {
    ...authorization,
    'content-type': 'application/json',
    ...(appVersion === undefined ? {} : { [APP_VERSION_HEADER]: appVersion }),
  };
  let compatibility: HostCompatibility | undefined;
  const setCompatibility = (next: HostCompatibility): void => {
    if (JSON.stringify(next) === JSON.stringify(compatibility ?? {})) return;
    compatibility = next;
    publish();
  };
  let route = routePreference ?? (routeOrder?.length ? routes[0] : options.routes[0]) ?? '';
  const backoff = options.backoff ?? defaultBackoff;
  const timeoutMs = options.timeoutMs ?? 10_000;
  const listeners = new Set<() => void>();
  const liveListeners = new Set<(source: 'roster' | 'activity') => void>();
  const skillListeners = new Set<(channelIds: readonly string[]) => void>();
  const resourceListeners = new Set<
    (resource: string | undefined, change?: RosterResourceChange) => void
  >();
  const resourceChanged = (change?: RosterResourceChange): void => {
    for (const listener of [...resourceListeners]) listener(change?.resource, change);
  };
  const purgeListeners = new Set<(placements: unknown) => void>();
  let snapshot: HostSnapshot = {
    connection: { status: 'stopped', route },
    routes: routes.map((url) => ({ url, status: 'unchecked' })),
    ...(routePreference === undefined ? {} : { routePreference }),
    ...(routeOrder === undefined ? {} : { routeOrder }),
  };
  let computerAvailable: boolean | undefined;
  let running = false;
  let everConnected = false;
  let attempt = 0;
  let rejections = 0;
  let generation = 0;
  let connectionSequence = 0;
  let socket: HostSocket | undefined;
  let wake: (() => void) | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let disconnectCurrent: ((reason: string) => void) | undefined;
  let activeRequests = 0;
  let checkAfterRequests = false;
  let resumeRequested = false;
  let cancelResumeProbe: (() => void) | undefined;
  const recovery = createRouteRecovery();
  let selection: AbortController | undefined;
  let upgradeRoute: string | undefined;
  let preferredSwitchAt = -Infinity;
  const followers = new Set<Follower>();
  let liveSocket: { generation: number; send(frame: MuxClientFrame): void } | undefined;
  let streams = new Map<string, { item(value: unknown): void; end(frame: MuxServerFrame): void }>();

  const wakeRetry = () => {
    clearTimeout(retryTimer);
    wake?.();
  };

  const { share, shareRoster } = createHostSnapshotSharing();

  const publish = (connection?: ConnectionState): void => {
    const nextRoutes: NonNullable<HostSnapshot['routes']> = routes.map((url) => ({
      url,
      ...(routeChecks.get(url) ?? { status: 'unchecked' }),
    }));
    const roster =
      rosterState.bots === undefined
        ? undefined
        : shareRoster(view(rosterState.bots), snapshot.roster);
    const status = (connection ?? snapshot.connection).status;
    const disruptedSince =
      status === 'connecting' || status === 'reconnecting' || status === 'unreachable'
        ? (snapshot.disruptedSince ?? Date.now())
        : undefined;
    const next: HostSnapshot = {
      ...(routePreference === undefined ? {} : { routePreference }),
      ...(routeOrder === undefined ? {} : { routeOrder }),
      ...(routeChangePending ? { routeChangePending: true } : {}),
      routes:
        snapshot.routes !== undefined &&
        JSON.stringify(nextRoutes) === JSON.stringify(snapshot.routes)
          ? snapshot.routes
          : nextRoutes,
      connection: connection ?? snapshot.connection,
      ...(rosterState.feedRead === undefined ? {} : { feedRead: rosterState.feedRead }),
      ...(disruptedSince === undefined ? {} : { disruptedSince }),
      activity: share('activity', [...rosterState.rawStates.values()]),
      ...(computerAvailable === undefined ? {} : { computerAvailable }),
      ...(compatibility === undefined ? {} : { compatibility }),
      ...(roster === undefined ? {} : { roster }),
    };
    const unchanged =
      connection === undefined &&
      Object.keys(next).length === Object.keys(snapshot).length &&
      (Object.keys(next) as (keyof HostSnapshot)[]).every((key) => next[key] === snapshot[key]);
    if (unchanged) return;
    snapshot = next;
    if (connection !== undefined)
      options.telemetry?.update(
        connection.status,
        'attempt' in connection ? connection.attempt : 0,
        connection.status === 'refused' ? connection.code : 'none',
      );
    for (const listener of listeners) listener();
  };

  const refusedBy = (error: unknown): void => {
    if (error instanceof CredentialRefused && running) {
      running = false;
      selection?.abort();
      recovery.reset();
      generation += 1;
      disconnectCurrent?.(error.message);
      interruptFollowers(error.message);
      clearTimeout(retryTimer);
      rosterState.clearSmoothing();
      wake?.();
      socket?.close();
      socket = undefined;
      carrier.close?.();
      resources.clear();
      options.telemetry?.dispose();
      publish({
        status: 'refused',
        route,
        code: error.code,
        reason: error.message,
      });
    }
  };

  const discoverComputer = async (): Promise<void> => {
    const currentRoute = route;
    const currentGeneration = generation;
    if (isEncryptedRoute(route, options.encryption) && !isLanRoute(route)) {
      computerAvailable = false;
      return;
    }
    try {
      const available = await readComputerAvailability(api, isLanRoute(route));
      if (currentRoute === route && currentGeneration === generation && available !== undefined) {
        computerAvailable = available;
        publish();
      }
    } catch (error) {
      if (currentRoute === route && currentGeneration === generation) refusedBy(error);
    }
  };

  const notifyLive = (source: 'roster' | 'activity'): void => {
    for (const listener of liveListeners) listener(source);
  };

  const pickRoute = async (): Promise<string> => {
    const revision = preferenceRevision;
    const current = generation;
    routeChangePending = false;
    resumeRequested = false;
    if (routePreference !== undefined) route = routePreference;
    if (routePreference !== undefined && !routes.includes(routePreference))
      throw new Unreachable('The selected route is no longer available.');
    const controller = new AbortController();
    selection = controller;
    const preferred = upgradeRoute;
    upgradeRoute = undefined;
    try {
      const selected = await selectRoute({
        routes: routePreference === undefined ? routes : [routePreference],
        ...(routePreference === undefined && preferred && routes.includes(preferred)
          ? { preferred }
          : {}),
        signal: controller.signal,
        probe: (candidate) => probeRoute(options, candidate, controller.signal),
        verify: (candidate) => listBots(hostVia(candidate, { signal: controller.signal })),
        failed: (candidate, error) => routeChecks.set(candidate, failedRouteCheck(error)),
        isCurrent: () => current === generation && revision === preferenceRevision,
      });
      routeChecks.set(selected, { status: 'verified' });
      return selected;
    } finally {
      controller.abort();
      if (selection === controller) selection = undefined;
    }
  };

  let learningRoutes = false;
  const discoverRoutes = async (): Promise<void> => {
    if (!options.hostId || learningRoutes) return;
    learningRoutes = true;
    const current = generation;
    try {
      const answer = await api('/api/botharness/devices');
      if (answer.status !== 200 || !running || current !== generation) return;
      const next = learnedRoutes(
        {
          hostId: options.hostId,
          routes: knownRoutes,
          ...(routeOrder === undefined ? {} : { routeOrder }),
          ...(options.encryption ? { encryption: options.encryption } : {}),
        },
        answer.body,
      );
      if (JSON.stringify(next) === JSON.stringify(knownRoutes)) return;
      await options.onRoutesChanged?.(next);
      if (!running || current !== generation) return;
      knownRoutes = next;
      routes = preferredRoutes(knownRoutes, routeOrder);
      publish();
    } catch (error) {
      refusedBy(error);
    } finally {
      learningRoutes = false;
    }
  };

  const openFollower = (follower: Follower): void => {
    const carrier = liveSocket;
    if (carrier === undefined || carrier.generation !== generation) return;
    const streamId = id();
    follower.streamId = streamId;
    streams.set(streamId, {
      item: (value) => follower.handlers.item(value),
      end: (frame) => {
        follower.streamId = undefined;
        if (!followers.has(follower)) return;
        if (frame.type === 'error') {
          followers.delete(follower);
          follower.handlers.refused({
            code: frame.error.code,
            message: frame.error.message,
          });
          return;
        }
        follower.handlers.interrupted('stream ended');
        follower.reopen = setTimeout(() => {
          follower.reopen = undefined;
          if (followers.has(follower) && follower.streamId === undefined) openFollower(follower);
        }, 1_000);
      },
    });
    carrier.send({
      type: 'open',
      streamId,
      endpoint: follower.endpoint,
      payload: { args: follower.args },
    });
  };

  const interruptFollowers = (reason: string): void => {
    liveSocket = undefined;
    cancelResumeProbe?.();
    for (const follower of followers) {
      clearTimeout(follower.reopen);
      if (follower.streamId === undefined) continue;
      follower.streamId = undefined;
      follower.handlers.interrupted(reason);
    }
  };

  const connectOnce = async (current: number): Promise<void> => {
    const sequence = ++connectionSequence;
    const selected = await pickRoute();
    if (!running || current !== generation) return;
    route = selected;
    const baselines = { roster: false, activity: false };
    let resolveReady: () => void = () => {};
    let rejectReady: (error: Error) => void = () => {};
    const ready = new Promise<void>((resolve, reject) => {
      resolveReady = resolve;
      rejectReady = reject;
    });
    let resolveClosed: (reason: string) => void = () => {};
    const closed = new Promise<string>((resolve) => {
      resolveClosed = resolve;
    });
    const disconnect = (reason: string): void => {
      interruptFollowers(reason);
      socket?.close();
      carrier.close?.();
      resolveClosed(reason);
    };
    let opened = false;
    streams = new Map();
    const endCore = (frame: MuxServerFrame): void => {
      const reason =
        frame.type === 'error' ? `${frame.error.code}: ${frame.error.message}` : 'stream ended';
      rejectReady(new Unreachable(reason));
      socket?.close();
      resolveClosed(reason);
    };
    const follow = (endpoint: string, onItem: (value: unknown) => void): void => {
      const streamId = id();
      streams.set(streamId, { item: onItem, end: endCore });
      const frame: MuxClientFrame = {
        type: 'open',
        streamId,
        endpoint,
        payload: { args: {} },
      };
      socket?.send(JSON.stringify(frame));
    };
    socket = carrier.openSocket(
      socketOrigin(route) + DEVICE_PREFIX + REMOTE_STREAM_MUX_PATH,
      {
        open: () => {
          if (current !== generation || sequence !== connectionSequence) return;
          opened = true;
          const carrier = socket;
          liveSocket = {
            generation: current,
            send: (frame) => carrier?.send(JSON.stringify(frame)),
          };
          follow('botharness/followRoster', (value) => {
            const frame = value as RosterLiveFrame;
            if (frame.type === 'baseline' || frame.type === 'purged') {
              options.onPurged?.(frame.placements);
              for (const listener of purgeListeners) listener(frame.placements);
            }
            if (frame.type === 'baseline') {
              baselines.roster = true;
              resourceChanged(undefined);
              if (baselines.activity) resolveReady();
            } else {
              applyRoster(frame);
              if (frame.type !== 'resource') notifyLive('roster');
            }
          });
          follow('botharness/followActivity', (value) => {
            const frame = value as ActivityLiveFrame;
            if (frame.type !== 'baseline' && frame.type !== 'changed') return;
            applyActivity(frame);
            if (frame.type === 'changed') notifyLive('activity');
            if (frame.type === 'baseline') {
              baselines.activity = true;
              if (baselines.roster) resolveReady();
            }
          });
          for (const follower of followers) openFollower(follower);
        },
        message: (text) => {
          if (current !== generation || sequence !== connectionSequence) return;
          let frame: MuxServerFrame;
          try {
            frame = JSON.parse(text) as MuxServerFrame;
          } catch {
            return;
          }
          const stream = streams.get(frame.streamId);
          if (stream === undefined) return;
          if (frame.type === 'item') stream.item(frame.value);
          else {
            streams.delete(frame.streamId);
            stream.end(frame);
          }
        },
        closed: (reason) => {
          if (current === generation && sequence === connectionSequence)
            interruptFollowers(reason || 'The live connection closed.');
          rejectReady(new Unreachable(reason || 'The live connection closed.'));
          resolveClosed(reason);
        },
      },
      authorization,
    );
    const deadline = setTimeout(
      () => rejectReady(new Unreachable('The live connection did not open in time.')),
      timeoutMs,
    );
    try {
      await ready;
    } catch (error) {
      socket?.close();
      if (!opened) await listBots(host);
      throw error;
    } finally {
      clearTimeout(deadline);
    }
    rosterState.reuseOnNextReload();
    pingAvailable = true;
    setCompatibility({});
    void readCompatibility().catch(() => undefined);
    await reload();
    if (current !== generation) return;
    const stable = setTimeout(() => {
      attempt = 0;
    }, STABLE_CONNECTION_MS);
    everConnected = true;
    rejections = 0;
    disconnectCurrent = disconnect;
    publish({ status: 'connected', route });
    if (routeChangePending) resumeLive();
    const health = setInterval(() => {
      void discoverRoutes();
      void refreshConnected(probeHost).catch(() => undefined);
    }, 20_000);
    try {
      await closed;
    } finally {
      clearTimeout(stable);
      clearInterval(health);
      if (disconnectCurrent === disconnect) disconnectCurrent = undefined;
    }
  };

  let pingAvailable = true;
  const readCompatibility = async (): Promise<unknown> => {
    const current = generation;
    const sequence = connectionSequence;
    const currentRoute = route;
    const currentSocket = liveSocket;
    const isCurrent = () =>
      currentSocket !== undefined &&
      currentSocket === liveSocket &&
      running &&
      current === generation &&
      sequence === connectionSequence &&
      currentRoute === route;
    try {
      const answer = record(await call<unknown>('ping'));
      if (!isCurrent()) return undefined;
      const version = typeof answer['version'] === 'string' ? answer['version'] : undefined;
      const minAppVersion = answer['minAppVersion'];
      setCompatibility({
        ...(version === undefined ? {} : { hostVersion: version }),
        ...(version !== undefined && belowMinimum(version, MIN_HOST_VERSION)
          ? { update: 'host' as const }
          : typeof minAppVersion === 'string' && belowMinimum(appVersion, minAppVersion)
            ? { update: 'app' as const }
            : {}),
      });
      return answer;
    } catch (error) {
      if (
        !hostLacksMethod(error) &&
        !(error instanceof MethodRefused && error.code === 'gateway/method-not-found')
      )
        throw error;
      if (!isCurrent()) return undefined;
      pingAvailable = false;
      setCompatibility({ update: 'host' });
      return undefined;
    }
  };
  const probeHost = async (): Promise<unknown> => {
    if (pingAvailable) {
      const answer = await readCompatibility();
      if (pingAvailable) return answer;
    }
    return listBots(host);
  };
  const refreshConnected = async (read: () => Promise<unknown> = reload): Promise<void> => {
    const disconnect = disconnectCurrent;
    try {
      await read();
      await recoverPreferred();
    } catch (error) {
      if (running && disconnect !== undefined && disconnect === disconnectCurrent) {
        refusedBy(error);
        if (running && error instanceof Unreachable) {
          const reason = error instanceof Error ? error.message : 'The Host could not be reached.';
          publish({
            status: 'unreachable',
            route,
            attempt: Math.max(1, attempt),
            reason,
          });
          disconnect(reason);
        }
      }
      throw error;
    }
  };

  const recoverPreferred = async (): Promise<void> => {
    const disconnect = disconnectCurrent;
    if (
      !disconnect ||
      snapshot.connection.status !== 'connected' ||
      routePreference !== undefined ||
      routeChangePending ||
      Date.now() - preferredSwitchAt < ROUTE_SWITCH_COOLDOWN_MS
    )
      return;
    if (activeRequests > 0) {
      checkAfterRequests = true;
      return;
    }
    const revision = preferenceRevision;
    const isCurrent = () =>
      running && disconnect === disconnectCurrent && revision === preferenceRevision;
    const candidate = await recovery.check({
      routes: routes.slice(0, Math.max(0, routes.indexOf(route))),
      probe: (candidate, signal) => probeRoute(options, candidate, signal),
      async verify(candidate, signal) {
        try {
          await listBots(hostVia(candidate, { signal, timeoutMs: ROUTE_PROBE_TIMEOUT_MS }));
          if (isCurrent() && !signal.aborted) routeChecks.set(candidate, { status: 'verified' });
          return true;
        } catch (error) {
          if (isCurrent() && !signal.aborted)
            routeChecks.set(candidate, unreachableRouteCheck(error));
          return false;
        } finally {
          if (isCurrent() && !signal.aborted) publish();
        }
      },
      isCurrent,
    });
    if (candidate === undefined || !isCurrent()) return;
    if (activeRequests > 0) {
      checkAfterRequests = true;
      return;
    }
    preferredSwitchAt = Date.now();
    upgradeRoute = candidate;
    resumeRequested = true;
    resumeLive();
  };

  const loop = async (current: number): Promise<void> => {
    while (running && current === generation) {
      let retryDelay: number | undefined;
      try {
        await connectOnce(current);
        if (!running || current !== generation) return;
        attempt += 1;
        publish({ status: 'reconnecting', route, attempt });
      } catch (error) {
        if (!running || current !== generation) return;
        socket?.close();
        if (error instanceof CredentialRefused) {
          refusedBy(error);
          return;
        }
        rejections = hostKeyRejected(error) ? rejections + 1 : 0;
        if (rejections >= HOST_KEY_REJECTION_LIMIT) {
          refusedBy(new CredentialRefused('host-key-changed'));
          return;
        }
        attempt += 1;
        retryDelay = backoff(attempt);
        publish({
          status: 'unreachable',
          route,
          attempt,
          reason: error instanceof Error ? error.message : 'The Host could not be reached.',
          retryDelay,
        });
      }
      if (resumeRequested) {
        resumeRequested = false;
        continue;
      }
      await new Promise<void>((resolve) => {
        wake = resolve;
        retryTimer = setTimeout(resolve, retryDelay ?? backoff(attempt));
      });
      wake = undefined;
    }
  };

  const probeResume = (): void => {
    if (cancelResumeProbe !== undefined) return;
    const currentSocket = liveSocket;
    const current = generation;
    if (currentSocket === undefined) {
      resumeRequested = true;
      resumeLive();
      return;
    }
    cancelResumeProbe = openResumeProbe(
      currentSocket,
      streams,
      Math.min(timeoutMs, 1_500),
      (healthy) => {
        cancelResumeProbe = undefined;
        if (!running || currentSocket !== liveSocket || current !== generation) return;
        if (!healthy) {
          resumeRequested = true;
          resumeLive();
          return;
        }
        options.telemetry?.update('connected');
        void refreshConnected(async () => {
          await probeHost();
          if (currentSocket === liveSocket && running) await reload();
        }).catch(() => undefined);
      },
    );
  };

  const resumeLive = (): void => {
    if (
      !resumeRequested ||
      !running ||
      activeRequests > 0 ||
      snapshot.connection.status !== 'connected'
    )
      return;
    const disconnect = disconnectCurrent;
    disconnectCurrent = undefined;
    publish({ status: 'reconnecting', route, attempt: Math.max(attempt, 1) });
    disconnect?.('resuming');
  };

  const connection = {
    get route() {
      return route;
    },
    get running() {
      return running;
    },
  };
  const { withDeadline, call, hostVia, host, upload, api } = createHostRequests(
    options,
    carrier,
    authorization,
    jsonAuthorization,
    timeoutMs,
    connection,
  );
  const resources = createHostResources(
    options,
    carrier,
    authorization,
    timeoutMs,
    connection,
    publish,
  );
  const rosterState = createHostRoster({
    options,
    host,
    call: (method, args) => call(method, args),
    carrier,
    jsonAuthorization,
    withDeadline,
    connection,
    publish,
    discoverComputer,
    discoverRoutes,
    skillListeners,
    resourceChanged,
  });
  const { reload, paintStoredChannels, applyActivity, applyRoster } = rosterState;
  const view = createRosterView(options, resources.avatar, connection, rosterState);

  const track = async <T>(request: () => Promise<T>): Promise<T> => {
    activeRequests++;
    try {
      return await request();
    } catch (error) {
      refusedBy(error);
      throw error;
    } finally {
      activeRequests--;
      resumeLive();
      if (activeRequests === 0 && checkAfterRequests) {
        checkAfterRequests = false;
        void recoverPreferred();
      }
    }
  };

  return {
    async setRoutePreference(next) {
      if (changingPreference) throw new Error('connection-preference-busy');
      if (next !== undefined && !routes.includes(next)) throw new Error('connection-route-unknown');
      if (next === routePreference) return;
      changingPreference = true;
      try {
        await options.onRoutePreferenceChanged?.(next);
        routePreference = next;
        preferenceRevision++;
        selection?.abort();
        recovery.reset();
        routeChangePending = running;
        preferredSwitchAt = Date.now();
        publish();
        if (running) {
          resumeRequested = true;
          resumeLive();
          wakeRetry();
        }
      } finally {
        changingPreference = false;
      }
    },
    async setRouteOrder(next) {
      if (changingPreference) throw new Error('connection-preference-busy');
      if (next.some((route) => !routes.includes(route)) || new Set(next).size !== next.length)
        throw new Error('connection-route-unknown');
      changingPreference = true;
      try {
        await options.onRouteOrderChanged?.([...next]);
        routeOrder = [...next];
        routes = preferredRoutes(knownRoutes, routeOrder);
        preferenceRevision++;
        recovery.reset();
        preferredSwitchAt = -Infinity;
        publish();
        if (running) {
          selection?.abort();
          wakeRetry();
          if (snapshot.connection.status === 'connected') void recoverPreferred();
          else resumeRequested = true;
        }
      } finally {
        changingPreference = false;
      }
    },
    updateRoutes(next, encryption, saved) {
      if (encryption) {
        const current = options.encryption;
        if (
          !current ||
          current.hostKey !== encryption.hostKey ||
          current.deviceKey !== encryption.deviceKey
        )
          throw new Error('host-key-mismatch');
        if (encryption.privateRelay) current.privateRelay = encryption.privateRelay;
        else delete current.privateRelay;
        if (encryption.loopback) current.loopback = encryption.loopback;
        else delete current.loopback;
      }
      const previous = routes;
      const orderChanged =
        saved !== undefined &&
        Object.hasOwn(saved, 'routeOrder') &&
        JSON.stringify(saved.routeOrder) !== JSON.stringify(routeOrder);
      if (orderChanged) {
        routeOrder = saved.routeOrder;
        preferenceRevision++;
        selection?.abort();
        recovery.reset();
        preferredSwitchAt = -Infinity;
      }
      knownRoutes = next;
      routes = preferredRoutes(knownRoutes, routeOrder);
      const preferenceChanged = saved !== undefined && saved.routePreference !== routePreference;
      if (preferenceChanged) {
        routePreference = saved.routePreference;
        preferenceRevision++;
        selection?.abort();
        recovery.reset();
        routeChangePending = running;
        preferredSwitchAt = Date.now();
      }
      publish();
      if (running && preferenceChanged) {
        resumeRequested = true;
        resumeLive();
        wakeRetry();
      } else if (running && orderChanged && snapshot.connection.status === 'connected') {
        void recoverPreferred();
      } else if (
        running &&
        snapshot.connection.status !== 'connected' &&
        (orderChanged || routes.some((candidate) => !previous.includes(candidate)))
      ) {
        wakeRetry();
      }
    },
    async testRoute(url) {
      if (!routes.includes(url)) return false;
      try {
        await listBots(hostVia(url));
        routeChecks.set(url, { status: 'verified' });
        publish();
        return true;
      } catch (error) {
        routeChecks.set(url, failedRouteCheck(error));
        publish();
        return false;
      }
    },
    getSnapshot: () => snapshot,
    subscribe: (listener) => subscribe(listeners, listener),
    start() {
      if (running) return;
      running = true;
      resumeRequested = false;
      generation += 1;
      publish(
        everConnected
          ? { status: 'reconnecting', route, attempt: Math.max(attempt, 1) }
          : { status: 'connecting', route },
      );
      void paintStoredChannels();
      void loop(generation);
    },
    stop() {
      running = false;
      selection?.abort();
      recovery.reset();
      upgradeRoute = undefined;
      resumeRequested = false;
      disconnectCurrent?.('stopped');
      interruptFollowers('stopped');
      generation += 1;
      clearTimeout(retryTimer);
      rosterState.clearSmoothing();
      wake?.();
      socket?.close();
      socket = undefined;
      carrier.close?.();
      resources.clear();
      publish({ status: 'stopped', route });
      options.telemetry?.dispose();
    },
    networkChanged() {
      if (!running) return;
      recovery.reset();
      preferredSwitchAt = -Infinity;
      if (snapshot.connection.status === 'connected') void recoverPreferred();
      else wakeRetry();
    },
    retryNow(trigger = 'manual_retry', retryOptions) {
      if (!running) return;
      if (
        trigger === 'resume' &&
        retryOptions?.preserveConnected === true &&
        snapshot.connection.status === 'connected'
      ) {
        resumeRequested = false;
        return;
      }
      if (trigger === 'manual_retry') {
        rosterState.clearFetchedSorting();
      }
      options.telemetry?.begin(trigger);
      if (snapshot.connection.status === 'connected') {
        if (trigger === 'resume') {
          probeResume();
          return;
        }
        void refreshConnected().then(
          () => {
            if (running && snapshot.connection.status === 'connected')
              options.telemetry?.update('connected');
          },
          () => {},
        );
      }
      wakeRetry();
    },
    async refresh() {
      if (snapshot.connection.status === 'connected') await refreshConnected();
      else this.retryNow();
    },
    call: <T>(
      method: string,
      args?: Record<string, unknown>,
      requestOptions?: {
        signal?: AbortSignal;
        timeoutMs?: number;
      },
    ) => track(() => call<T>(method, args, undefined, requestOptions)),
    api: (path, init) => track(() => api(path, init)),
    upload: (name, data) => track(() => upload(name, data)),
    resource: resources.resource,
    secretInputAllowed: () =>
      isDeviceRoute(route, options.encryption) &&
      (!isEncryptedRoute(route, options.encryption) || options.encryption !== undefined),
    onLive: (listener) => subscribe(liveListeners, listener),
    onPurged: (listener) => subscribe(purgeListeners, listener),
    onSkills: (listener) => subscribe(skillListeners, listener),
    onResource: (listener) => subscribe(resourceListeners, listener),
    follow(endpoint, args, handlers) {
      const follower: Follower = { endpoint, args, handlers };
      followers.add(follower);
      openFollower(follower);
      return () => {
        if (!followers.delete(follower)) return;
        clearTimeout(follower.reopen);
        const streamId = follower.streamId;
        if (streamId === undefined) return;
        streams.delete(streamId);
        liveSocket?.send({ type: 'cancel', streamId });
      };
    },
  };
}
