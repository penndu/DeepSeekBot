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
import { APP_VERSION_HEADER, createCompatibilityProbe } from './client-compatibility';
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
import { CredentialRefused, Unreachable, hostKeyRejected, failedRouteCheck } from './client-errors';
import { createHostRequests } from './client-requests';
import { createHostResources } from './client-resources';
import { createHostRoster } from './client-roster';
import { createRosterView } from './client-roster-view';
import { createHostSnapshotSharing } from './client-snapshot-sharing';
import { createHostTransport } from './client-transport';
import { id, record } from './client-wire';
import { readComputerAvailability } from './computer-availability';
import { learnedRoutes, preferredRoutes } from './learned-routes';
import { DEVICE_PREFIX } from './pairing';
import { watchLiveRoute } from './resume-probe';
import {
  createRouteRecovery,
  createRouteSelection,
  ROUTE_HEALTH_INTERVAL_MS,
  ROUTE_PROBE_TIMEOUT_MS,
  ROUTE_SWITCH_COOLDOWN_MS,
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
  const transport = createHostTransport(options);
  const { carrier } = transport;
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
  let requestsDrained: (() => void) | undefined;
  let checkAfterRequests = false;
  let resumeRequested = false;
  let liveWatch: ReturnType<typeof watchLiveRoute> | undefined;
  const recovery = createRouteRecovery();
  let upgradeRoute: string | undefined;
  let lostRoute: string | undefined;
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

  const selection = createRouteSelection({
    options,
    checks: routeChecks,
    hasRoute: (candidate) => routes.includes(candidate),
    verifyRecovery: (candidate, signal) =>
      listBots(hostVia(candidate, { signal, timeoutMs: ROUTE_PROBE_TIMEOUT_MS })),
    publish,
  });

  const refusedBy = (error: unknown): void => {
    if (error instanceof CredentialRefused && running) {
      running = false;
      selection.abort();
      recovery.reset();
      generation += 1;
      disconnectCurrent?.(error.message);
      interruptFollowers(error.message);
      clearTimeout(retryTimer);
      rosterState.clearSmoothing();
      wake?.();
      requestsDrained?.();
      socket?.close();
      socket = undefined;
      transport.close();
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
    const owner = transport.current;
    const isCurrent = () =>
      currentRoute === route && currentGeneration === generation && owner === transport.current;
    if (isEncryptedRoute(route, options.encryption) && !isLanRoute(route)) {
      computerAvailable = false;
      return;
    }
    try {
      const available = await readComputerAvailability(
        (path, init) => api(path, { ...init, signal: owner.reads.signal }),
        isLanRoute(route),
      );
      if (isCurrent() && available !== undefined) {
        computerAvailable = available;
        publish();
      }
    } catch (error) {
      if (isCurrent()) refusedBy(error);
    }
  };

  const notifyLive = (source: 'roster' | 'activity'): void => {
    for (const listener of liveListeners) listener(source);
  };

  const pickRoute = async () => {
    const revision = preferenceRevision;
    const current = generation;
    routeChangePending = false;
    resumeRequested = false;
    if (routePreference !== undefined) route = routePreference;
    if (routePreference !== undefined && !routes.includes(routePreference))
      throw new Unreachable('The selected route is no longer available.');
    const preferred = upgradeRoute;
    upgradeRoute = undefined;
    return selection.pick({
      routes: routePreference === undefined ? routes : [routePreference],
      ...(routePreference === undefined && preferred && routes.includes(preferred)
        ? { preferred }
        : {}),
      ...(routePreference === undefined && lostRoute !== undefined ? { deferred: lostRoute } : {}),
      verify: (candidate, signal) => listBots(hostVia(candidate, { signal })),
      isCurrent: () => current === generation && revision === preferenceRevision,
    });
  };

  let learningRoutes = false;
  const discoverRoutes = async (): Promise<void> => {
    if (!options.hostId || learningRoutes) return;
    learningRoutes = true;
    const current = generation;
    const owner = transport.current;
    const isCurrent = () => running && current === generation && owner === transport.current;
    try {
      const answer = await api('/api/botharness/devices', { signal: owner.reads.signal });
      if (answer.status !== 200 || !isCurrent()) return;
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
      if (!isCurrent()) return;
      knownRoutes = next;
      routes = preferredRoutes(knownRoutes, routeOrder);
      publish();
    } catch (error) {
      if (isCurrent()) refusedBy(error);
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
    liveWatch?.stop();
    liveWatch = undefined;
    for (const follower of followers) {
      clearTimeout(follower.reopen);
      if (follower.streamId === undefined) continue;
      follower.streamId = undefined;
      follower.handlers.interrupted(reason);
    }
  };

  const waitForRequests = async (current: number): Promise<void> => {
    while (running && current === generation && transport.current.requests > 0) {
      await new Promise<void>((resolve) => {
        requestsDrained = resolve;
      });
      requestsDrained = undefined;
    }
  };

  const connectOnce = async (current: number, restarting: boolean): Promise<void> => {
    const sequence = ++connectionSequence;
    const revision = preferenceRevision;
    const { route: selected, recoverLate } = await pickRoute();
    if (everConnected && selected !== route && route !== lostRoute) await waitForRequests(current);
    if (!running || current !== generation) return;
    if (revision !== preferenceRevision) return;
    route = selected;
    const owner = transport.current;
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
      if (owner === transport.current) {
        transport.close();
        if (running) transport.reopen();
      } else if (owner.requests === 0) owner.carrier.close();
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
          liveWatch?.received();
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
    compatibilityProbe.reset();
    await reload();
    if (current !== generation) return;
    if (liveSocket === undefined) throw new Unreachable('The live connection closed.');
    const stable = setTimeout(() => {
      attempt = 0;
    }, STABLE_CONNECTION_MS);
    everConnected = true;
    lostRoute = undefined;
    rejections = 0;
    disconnectCurrent = disconnect;
    liveWatch = watchLiveRoute({
      socket: liveSocket,
      streams,
      timeoutMs,
      watchIdle: isLanRoute(route),
      lost(reason) {
        if (disconnect !== disconnectCurrent || snapshot.connection.status !== 'connected') return;
        disconnectCurrent = undefined;
        upgradeRoute = undefined;
        lostRoute = route;
        routeChecks.set(route, { status: 'unreachable', reason });
        recovery.reset();
        transport.replace();
        checkAfterRequests = false;
        resumeRequested = true;
        publish({
          status: 'reconnecting',
          route,
          attempt: Math.max(attempt, 1),
          cause: 'live-route-lost',
        });
        disconnect('live route lost');
      },
    });
    publish({ status: 'connected', route });
    if (routeChangePending) resumeLive();
    if (restarting)
      recoverLate((candidates) => {
        if (disconnect === disconnectCurrent && revision === preferenceRevision)
          return recoverPreferred(candidates);
      });
    const health = setInterval(() => {
      if (snapshot.connection.status !== 'connected') return;
      void discoverRoutes();
      void refreshConnected(compatibilityProbe.probe).catch(() => undefined);
    }, ROUTE_HEALTH_INTERVAL_MS);
    try {
      await closed;
    } finally {
      clearTimeout(stable);
      clearInterval(health);
      if (disconnectCurrent === disconnect) disconnectCurrent = undefined;
    }
  };

  const compatibilityProbe = createCompatibilityProbe({
    appVersion,
    ping: () => host.call('ping'),
    fallback: () => listBots(host),
    isCurrent() {
      const current = liveSocket;
      return () => running && current !== undefined && current === liveSocket;
    },
    update: setCompatibility,
  });
  const refreshConnected = async (
    read: () => Promise<unknown> = reload,
    recoverFirst = false,
  ): Promise<void> => {
    const disconnect = disconnectCurrent;
    try {
      if (recoverFirst) {
        await recoverPreferred();
        if (disconnect !== disconnectCurrent) return;
      }
      await read();
      if (!recoverFirst) await recoverPreferred();
    } catch (error) {
      if (running && disconnect !== undefined && disconnect === disconnectCurrent) {
        refusedBy(error);
        if (running && error instanceof Unreachable && snapshot.connection.status === 'connected') {
          publish({
            status: 'unreachable',
            route,
            attempt: Math.max(1, attempt),
            reason: error.message,
          });
          resumeRequested = true;
          resumeLive();
        }
      }
      throw error;
    }
  };

  const recoverPreferred = async (readyRoutes?: readonly string[]): Promise<void> => {
    const disconnect = disconnectCurrent;
    if (
      !disconnect ||
      snapshot.connection.status !== 'connected' ||
      routePreference !== undefined ||
      routeChangePending ||
      Date.now() - preferredSwitchAt < ROUTE_SWITCH_COOLDOWN_MS
    )
      return;
    if (transport.current.requests > 0) {
      checkAfterRequests = true;
      return;
    }
    const revision = preferenceRevision;
    const isCurrent = () =>
      running &&
      disconnect === disconnectCurrent &&
      revision === preferenceRevision &&
      snapshot.connection.status === 'connected';
    const candidate = await recovery.check({
      routes: routes.slice(0, Math.max(0, routes.indexOf(route))),
      ...(readyRoutes === undefined ? {} : { readyRoutes }),
      probe: (candidate, signal) => selection.probe(candidate, signal, isCurrent),
      verify: (candidate, signal) => selection.verifyRecovery(candidate, signal, isCurrent),
      isCurrent,
    });
    if (candidate === undefined || !isCurrent()) return;
    if (transport.current.requests > 0) {
      checkAfterRequests = true;
      return;
    }
    preferredSwitchAt = Date.now();
    upgradeRoute = candidate;
    resumeRequested = true;
    resumeLive();
  };

  const loop = async (current: number): Promise<void> => {
    let restarting = everConnected;
    while (running && current === generation) {
      let retryDelay: number | undefined;
      try {
        const connecting = connectOnce(current, restarting);
        restarting = false;
        await connecting;
        if (!running || current !== generation) return;
        attempt += 1;
        if (snapshot.connection.status !== 'reconnecting')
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

  const resumeLive = (): void => {
    const disconnect = disconnectCurrent;
    if (!resumeRequested || !running || transport.current.requests > 0 || disconnect === undefined)
      return;
    disconnectCurrent = undefined;
    if (snapshot.connection.status === 'connected')
      publish({ status: 'reconnecting', route, attempt: Math.max(attempt, 1) });
    disconnect('resuming');
  };

  const connection = {
    get route() {
      return route;
    },
    get running() {
      return running;
    },
  };
  const { withDeadline, call, hostVia, upload, api } = createHostRequests(
    options,
    carrier,
    authorization,
    jsonAuthorization,
    timeoutMs,
    connection,
  );
  const host = {
    call: <T>(method: string, args?: Record<string, unknown>) =>
      call<T>(method, args, undefined, { signal: transport.current.reads.signal }),
  };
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
    call: host.call,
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
    const owner = transport.current;
    owner.requests++;
    try {
      return await request();
    } catch (error) {
      refusedBy(error);
      throw error;
    } finally {
      owner.requests--;
      if (owner === transport.current) {
        if (owner.requests === 0) requestsDrained?.();
        resumeLive();
        if (owner.requests === 0 && checkAfterRequests) {
          checkAfterRequests = false;
          void recoverPreferred();
        }
      } else if (owner.requests === 0) {
        owner.carrier.close?.();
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
        selection.abort();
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
          selection.abort();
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
        selection.abort();
        recovery.reset();
        preferredSwitchAt = -Infinity;
      }
      knownRoutes = next;
      routes = preferredRoutes(knownRoutes, routeOrder);
      const preferenceChanged = saved !== undefined && saved.routePreference !== routePreference;
      if (preferenceChanged) {
        routePreference = saved.routePreference;
        preferenceRevision++;
        selection.abort();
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
      transport.reopen();
      running = true;
      recovery.reset();
      preferredSwitchAt = -Infinity;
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
      selection.abort();
      recovery.reset();
      upgradeRoute = undefined;
      lostRoute = undefined;
      resumeRequested = false;
      disconnectCurrent?.('stopped');
      interruptFollowers('stopped');
      generation += 1;
      clearTimeout(retryTimer);
      rosterState.clearSmoothing();
      wake?.();
      requestsDrained?.();
      socket?.close();
      socket = undefined;
      transport.close();
      resources.clear();
      publish({ status: 'stopped', route });
      options.telemetry?.dispose();
    },
    networkChanged() {
      if (!running) return;
      recovery.reset();
      preferredSwitchAt = -Infinity;
      if (snapshot.connection.status === 'connected') {
        liveWatch?.check(() => transport.current.carrier.retryDirectNow(route));
        void recoverPreferred();
      } else wakeRetry();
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
          recovery.reset();
          preferredSwitchAt = -Infinity;
          const current = liveSocket;
          liveWatch?.check(() => {
            options.telemetry?.update('connected');
            transport.current.carrier.retryDirectNow(route);
            void refreshConnected(async () => {
              await compatibilityProbe.probe();
              if (current === liveSocket && running) await reload();
            }, true).catch(() => undefined);
          });
          return;
        }
        void refreshConnected().then(
          () => {
            if (running && snapshot.connection.status === 'connected') {
              transport.current.carrier.retryDirectNow(route);
              options.telemetry?.update('connected');
            }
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
