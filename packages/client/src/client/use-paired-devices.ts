import { useRef, useState } from 'react';
import type {
  PairedDevice,
  DevicesSnapshot,
  RouteStatus,
  PairingOffer,
  PairingView,
  PairedDevicesSettingsProps,
} from './paired-devices.js';
import type { PrivateTunnelStep } from './private-tunnel-settings.js';
import type { PublishFailure } from './phone-route-steps.js';
import { useMountedResource } from './mounted-resource.js';
import { observeResource } from './messaging-defaults-live.js';

export const PATH = './api/botharness/devices';
const LIST_POLL_MS = 2000;
const ROUTE_POLL_MS = 3000;
const NETWORK_POLL_MS = 15_000;
const NEW_DEVICE_MS = 24 * 60 * 60 * 1000;

function routeKey(urls: string[]): string {
  return [
    ...new Set(
      urls.filter((url) => {
        try {
          const name = new URL(url).hostname;
          return name !== 'localhost' && name !== '[::1]' && !name.startsWith('127.');
        } catch {
          return false;
        }
      }),
    ),
  ]
    .sort()
    .join('\n');
}

export async function json<T>(response: Response): Promise<T> {
  if (!response.ok) throw new Error(`HTTP ${String(response.status)}`);
  return (await response.json()) as T;
}

export function hasPhoneRoute(routes: RouteStatus): boolean {
  return routes.routes.some((route) => route.kind !== 'loopback' && route.ready);
}

export function quickRoute(snapshot: DevicesSnapshot | undefined) {
  return (
    snapshot?.privateRoutes?.find((route) => route.id === 'quick') ??
    (snapshot?.privateTunnel?.mode === 'quick' ? snapshot.privateTunnel : undefined)
  );
}

export function quickReady(snapshot: DevicesSnapshot): boolean {
  const quick = quickRoute(snapshot);
  return (
    quick?.state === 'connected' &&
    snapshot.routes.routes.some(
      (route) => route.kind === 'private' && route.ready && route.url === quick.origin,
    )
  );
}

export function onTailnet(): boolean {
  return location.protocol === 'https:' && location.hostname.endsWith('.ts.net');
}

export function usePairedDevices({
  section,
  initialPairing,
  initialQuick,
  pairedDeviceId,
  onDevicePaired,
  onFeedRead,
}: Pick<
  PairedDevicesSettingsProps,
  'section' | 'initialPairing' | 'initialQuick' | 'pairedDeviceId' | 'onDevicePaired' | 'onFeedRead'
>) {
  const [snapshot, setSnapshot] = useState<DevicesSnapshot>();
  const [pairView, setPairView] = useState<PairingView>({ state: 'closed' });
  const pairViewRef = useRef<PairingView>({ state: 'closed' });
  const offerRequest = useRef(0);
  const offerAbort = useRef<AbortController>();
  const [readState, setReadState] = useState<'loading' | 'fresh' | 'stale'>('loading');
  const [checkedAt, setCheckedAt] = useState<number>();
  const reading = useRef<Promise<DevicesSnapshot | undefined>>();
  const latestSnapshot = useRef<DevicesSnapshot>();
  const updatePairing = (value: PairingView): void => {
    pairViewRef.current = value;
    setPairView(value);
  };
  const pairing = pairView.state !== 'closed';
  const offer = pairView.state === 'ready' ? pairView.offer : undefined;
  const [now, setNow] = useState(Date.now());
  const fresh = (device: PairedDevice): boolean =>
    device.revokedAt === undefined && now - Date.parse(device.pairedAt) < NEW_DEVICE_MS;
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showTailscale, setShowTailscale] = useState(false);
  const [manage, setManage] = useState(false);
  const [lanDetails, setLanDetails] = useState(false);
  type SetupMethod = 'private' | 'privateRelay' | 'quickStart' | 'lan' | 'tailscale' | 'connect';
  type Setup = 'app' | 'closed' | 'quick' | 'method' | SetupMethod;
  const [setup, setSetupState] = useState<Setup>(
    initialPairing || (initialQuick && !pairedDeviceId) ? 'app' : 'closed',
  );
  const [tunnelStep, setTunnelStep] = useState<PrivateTunnelStep>('choose');
  const phoneAppReady = useRef(false);
  const afterApp = useRef<SetupMethod | 'quick' | undefined>(initialQuick ? 'quick' : undefined);
  const quickRequest = useRef<number>();
  const preparingRelationshipRoute = useRef(false);
  const setupVersion = useRef(0);
  const setSetup = (next: Setup) => {
    quickRequest.current = undefined;
    setupVersion.current += 1;
    setSetupState(next);
  };
  const [reviewing, setReviewing] = useState(section === 'requests');
  const mounted = useRef(false);

  const load = (signal?: AbortSignal): Promise<DevicesSnapshot | undefined> => {
    if (reading.current) return reading.current;
    const request = (async () => {
      try {
        const deadline = AbortSignal.timeout(12_000);
        const value = await json<DevicesSnapshot>(
          await fetch(PATH, {
            signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
          }),
        );
        if (!mounted.current || signal?.aborted) return undefined;
        latestSnapshot.current = value;
        setSnapshot(value);
        setReadState('fresh');
        setCheckedAt(Date.now());
        setNow(Date.now());
        if (
          pairedDeviceId &&
          (!initialPairing || phoneAppReady.current) &&
          pairViewRef.current.state === 'closed'
        ) {
          const previous = value.devices.find(
            (device) => device.id === pairedDeviceId && !device.revokedAt,
          );
          if (previous) {
            updatePairing({ state: 'paired', device: previous });
            setSetup('closed');
          }
        }
        if (quickRequest.current === setupVersion.current) {
          const quick = quickRoute(value);
          if (quickReady(value)) {
            open();
          } else if (quick?.state === 'error' || quick?.state === 'off') {
            quickRequest.current = undefined;
            setError(true);
          }
        }
        const view = pairViewRef.current;
        if (view.state === 'ready') {
          const status = await json<{ state: string; deviceId?: string }>(
            await fetch(`${PATH}/offer-status`, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ receipt: view.offer.receipt }),
              signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
            }),
          );
          if (!mounted.current || signal?.aborted || pairViewRef.current !== view) return value;
          const paired =
            status.state === 'redeemed'
              ? value.devices.find((device) => device.id === status.deviceId && !device.revokedAt)
              : undefined;
          if (paired !== undefined) {
            updatePairing({ state: 'paired', device: paired });
            onDevicePaired?.(paired.id);
          } else if (['expired', 'refused', 'superseded', 'unknown'].includes(status.state))
            updatePairing({ state: 'invalid' });
          else if (routeKey(view.offer.routes) !== availableRouteKey(value))
            updatePairing({ state: 'changed' });
        }
        const pairedId =
          pairViewRef.current.state === 'paired' ? pairViewRef.current.device.id : pairedDeviceId;
        const readDevice = value.devices.find(
          (device) => device.id === pairedId && !device.revokedAt && device.feedReadAt,
        );
        if (readDevice && (!initialPairing || phoneAppReady.current)) onFeedRead?.(readDevice.id);
        return value;
      } catch {
        if (mounted.current && !signal?.aborted) setReadState('stale');
        return undefined;
      } finally {
        reading.current = undefined;
      }
    })();
    reading.current = request;
    return request;
  };

  const availableRouteKey = (value: DevicesSnapshot): string => {
    const ready = value.routes.routes.filter((route) => route.ready);
    const privateRoutes = ready.filter((route) => route.kind === 'private');
    if (privateRoutes.length) return routeKey(privateRoutes.slice(0, 2).map((route) => route.url));
    return routeKey([
      ...ready.map((route) => route.url),
      ...(onTailnet() ? [location.origin] : []),
    ]);
  };

  const mount = useMountedResource<HTMLDivElement>(() => {
    mounted.current = true;
    const controller = new AbortController();
    void load(controller.signal);
    let queued = false;
    const refresh = (): void => {
      setNow(Date.now());
      const current = reading.current;
      if (current === undefined) {
        void load(controller.signal);
        return;
      }
      if (queued) return;
      queued = true;
      void current.finally(() => {
        queued = false;
        if (!controller.signal.aborted) void load(controller.signal);
      });
    };
    const timer = setInterval(refresh, NETWORK_POLL_MS);
    const stopObserving = observeResource('devices', refresh, ROUTE_POLL_MS);
    return () => {
      mounted.current = false;
      controller.abort();
      offerAbort.current?.abort();
      offerRequest.current += 1;
      clearInterval(timer);
      stopObserving();
    };
  }, []);

  const watch = useMountedResource<HTMLDivElement>(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
    }, LIST_POLL_MS);
    return () => clearInterval(timer);
  }, []);

  const publish = async (
    action: 'enable' | 'disable' = 'enable',
  ): Promise<PublishFailure | undefined> => {
    setBusy('tailscale');
    try {
      const response = await fetch(`${PATH}/serve`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ confirm: true, action }),
      });
      const value = (await response.json()) as PublishFailure & {
        routes?: RouteStatus;
      };
      if (mounted.current && value.routes !== undefined)
        setSnapshot((current) =>
          current === undefined ? current : { ...current, routes: value.routes! },
        );
      return response.ok ? undefined : value;
    } catch {
      return { code: 'serve-failed' };
    } finally {
      if (mounted.current) setBusy(undefined);
    }
  };

  const begin = (): void => {
    preparingRelationshipRoute.current = false;
    if (!phoneAppReady.current) setSetup('app');
    else if (ready) void createOffer();
    else setSetup('method');
  };

  const chooseMethod = (method: SetupMethod, management: boolean): void => {
    if (management || phoneAppReady.current || preparingRelationshipRoute.current) {
      setSetup(method);
      return;
    }
    afterApp.current = method;
    setSetup('app');
  };

  const confirmApp = (): void => {
    if (latestSnapshot.current === undefined || phoneAppReady.current) return;
    const next = afterApp.current;
    afterApp.current = undefined;
    phoneAppReady.current = true;
    if (pairedDeviceId) {
      setSetup('closed');
      void load();
    } else if (next === 'quick') {
      void startQuick(latestSnapshot.current);
    } else if (next !== undefined) {
      setSetup(next);
    } else if (hasPhoneRoute(latestSnapshot.current.routes) || onTailnet()) {
      open();
    } else {
      setSetup('method');
    }
  };

  const leaveSetup = (): void => {
    afterApp.current = undefined;
    phoneAppReady.current = false;
    preparingRelationshipRoute.current = false;
    setSetup('closed');
  };

  const open = (): void => {
    if (preparingRelationshipRoute.current) {
      preparingRelationshipRoute.current = false;
      setSetup('closed');
      return;
    }
    if (!phoneAppReady.current) {
      setSetup('app');
      return;
    }
    void createOffer();
  };

  const createOffer = async (): Promise<void> => {
    setSetup('closed');
    const request = ++offerRequest.current;
    offerAbort.current?.abort();
    const controller = new AbortController();
    offerAbort.current = controller;
    updatePairing({ state: 'loading' });
    setBusy('offer');
    setError(false);
    setCopied(false);
    try {
      const value = await json<PairingOffer>(
        await fetch(`${PATH}/offer`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ origin: location.origin }),
          signal: controller.signal,
        }),
      );
      if (mounted.current && request === offerRequest.current) {
        const current = latestSnapshot.current;
        updatePairing(
          current && routeKey(value.routes) !== availableRouteKey(current)
            ? { state: 'changed' }
            : { state: 'ready', offer: value },
        );
        setNow(Date.now());
      }
    } catch {
      if (mounted.current && request === offerRequest.current && !controller.signal.aborted)
        updatePairing({ state: 'failed' });
    } finally {
      if (mounted.current && request === offerRequest.current) setBusy(undefined);
    }
  };

  const startQuick = async (current: DevicesSnapshot): Promise<void> => {
    setSetup('quick');
    const version = setupVersion.current;
    const quick = quickRoute(current);
    if (quickReady(current)) {
      open();
      return;
    }
    setError(false);
    if (quick?.state === 'starting' || quick?.state === 'verifying') {
      quickRequest.current = version;
      return;
    }
    setBusy('quick');
    try {
      await json(
        await fetch(`${PATH}/private-tunnel`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            ...(quick && 'id' in quick ? { action: 'start' } : { action: 'add', mode: 'quick' }),
            routeId: 'quick',
            confirm: true,
          }),
        }),
      );
      if (mounted.current && setupVersion.current === version) {
        quickRequest.current = version;
        await reading.current;
        await load();
      }
    } catch {
      if (mounted.current && setupVersion.current === version) setError(true);
    } finally {
      if (mounted.current) setBusy((current) => (current === 'quick' ? undefined : current));
    }
  };

  const setLan = async (
    action: 'enable' | 'disable',
    { proceed = false, allowNewPort = false }: { proceed?: boolean; allowNewPort?: boolean } = {},
  ): Promise<void> => {
    const version = setupVersion.current;
    setBusy('lan');
    setError(false);
    try {
      const response = await fetch(`${PATH}/lan`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, confirm: true, ...(allowNewPort ? { allowNewPort } : {}) }),
      });
      if (response.status === 409) {
        const failure: unknown = await response.json();
        if (
          failure &&
          typeof failure === 'object' &&
          'code' in failure &&
          failure.code === 'lan-port-in-use'
        ) {
          await reading.current;
          await load();
          return;
        }
      }
      await json(response);
      await reading.current;
      const current = await load();
      if (
        proceed &&
        mounted.current &&
        setupVersion.current === version &&
        current?.routes.routes.some((route) => route.kind === 'lan' && route.ready)
      ) {
        open();
      }
    } catch {
      if (mounted.current) setError(true);
    } finally {
      if (mounted.current) setBusy(undefined);
    }
  };

  const close = (): void => {
    offerRequest.current += 1;
    offerAbort.current?.abort();
    updatePairing({ state: 'closed' });
    setBusy((current) => (current === 'offer' ? undefined : current));
  };

  const account = async (action: 'sign-in' | 'sign-out'): Promise<void> => {
    setBusy(action);
    setError(false);
    try {
      await json(
        await fetch(`${PATH}/connect`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action }),
        }),
      );
      await load();
    } catch {
      if (mounted.current) setError(true);
    } finally {
      if (mounted.current) setBusy(undefined);
    }
  };

  const revoke = async (device: PairedDevice): Promise<void> => {
    setBusy(device.id);
    setError(false);
    try {
      await json(
        await fetch(`${PATH}/revoke`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ deviceId: device.id }),
        }),
      );
      await load();
    } catch {
      if (mounted.current) setError(true);
    } finally {
      if (mounted.current) setBusy(undefined);
    }
  };

  const copy = async (link: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const routes = snapshot?.routes;
  const freshSnapshot = readState === 'fresh';
  const ready = freshSnapshot && routes !== undefined && (hasPhoneRoute(routes) || onTailnet());
  const tailscaleReady =
    freshSnapshot &&
    routes !== undefined &&
    (onTailnet() || routes.routes.some((route) => route.kind === 'tailscale' && route.ready));
  const lanReady = routes?.routes.some((route) => route.kind === 'lan' && route.ready) === true;
  const expired = offer !== undefined && Date.parse(offer.expiresAt) <= now;
  const secondsLeft =
    offer === undefined ? 0 : Math.max(0, Math.ceil((Date.parse(offer.expiresAt) - now) / 1000));
  const devices = snapshot?.devices ?? [];

  return {
    snapshot,
    pairView,
    pairing,
    offer,
    now,
    fresh,
    busy,
    setBusy,
    error,
    setError,
    copied,
    showTailscale,
    setShowTailscale,
    manage,
    setManage,
    lanDetails,
    setLanDetails,
    setup,
    setSetup,
    tunnelStep,
    setTunnelStep,
    chooseMethod,
    confirmApp,
    leaveSetup,
    preparingRelationshipRoute,
    reviewing,
    setReviewing,
    readState,
    checkedAt,
    load,
    mount,
    watch,
    publish,
    createOffer,
    open,
    setLan,
    startQuick,
    begin,
    close,
    account,
    revoke,
    copy,
    routes,
    freshSnapshot,
    ready,
    tailscaleReady,
    lanReady,
    expired,
    secondsLeft,
    devices,
  };
}
