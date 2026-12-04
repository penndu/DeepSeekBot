import { teamRecord as record } from '@botharness/host-protocol/team-invitation';
import {
  DEVICE_PREFIX,
  parsePairingLink,
  type PairingPayload,
  type PairingRefusal,
  type ParsedLink,
} from '@botharness/host-protocol/pairing';
export * from '@botharness/host-protocol/pairing';
import { teamHttpsRoute } from '@botharness/host-protocol/team-invitation';
import { pairedMemberIdentity } from './member-identity';
import type { ConnectionDiagnostic } from './connection-diagnostic';
import { noiseFingerprint, noisePublicKey } from '@botharness/host-protocol/noise/xk';
import {
  ConnectRefused,
  ReplyLost,
  encryptedCarrier,
  keyBytes,
  keyHex,
  openNoiseSocket,
  secureRandom,
} from './encrypted-carrier';
import { isConnectRoute, isEncryptedRoute, isLanRoute } from '@botharness/host-protocol/route';
import {
  channelFailureDetail,
  joinFailureDetails,
  privateRelayFailure,
  relayFailureDetail,
} from '@botharness/host-protocol/pairing-detail';
import { PRIVATE_RELAY_V3 } from '@botharness/host-protocol/private-relay';
import {
  parseSavedHost,
  SavedHostsWriteError,
  serializeSavedHost,
  type HostEncryption,
} from './hosts';
import { hasPrivateOrigin, privateRouteOrigins } from '@botharness/host-protocol/route';
import type { HostCarrier, LocalNetworkStatus } from '@botharness/host-protocol/carrier';
import { checkRoute } from '@botharness/host-protocol/route';
import type { SavedHost } from './hosts';
import { learnedRoutes } from './learned-routes';

export type Redemption =
  | { ok: true; host: SavedHost }
  | { ok: false; code: PairingRefusal; detail?: string; diagnostic?: ConnectionDiagnostic };

export async function redeemPairing(options: {
  deviceKey?: string;
  payload: PairingPayload;
  deviceName: string;
  carrier: HostCarrier;
  timeoutMs?: number;
  lanRetryDelayMs?: number;
  onPending?: (deviceFingerprint: string) => void;
  confirmFingerprint?: (fingerprint: string, hostName: string) => Promise<boolean>;
  signal?: AbortSignal;
}): Promise<Redemption> {
  const { payload } = options;
  const privateRelay = payload.encryption?.privateRelay;
  if (
    privateRelay &&
    payload.routes.some((route) => !privateRouteOrigins(privateRelay).includes(route))
  )
    return { ok: false, code: 'no-route' };
  if (
    payload.routes.length === 0 ||
    payload.routes.some(
      (route) =>
        !checkRoute(route, payload.encryption?.privateRelay).ok &&
        !(payload.member && payload.encryption && teamHttpsRoute(route)),
    )
  )
    return { ok: false, code: 'no-route' };
  if (payload.enrollment && payload.routes.some((route) => !isConnectRoute(route)))
    return { ok: false, code: 'no-route' };
  if (payload.encryption !== undefined) return redeemEncrypted(options);
  const details: string[] = [];
  for (const route of payload.routes) {
    if (isEncryptedRoute(route)) return { ok: false, code: 'host-key-required' };
    let status: number;
    let body: Record<string, unknown>;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 8000);
    try {
      const response = await options.carrier.request(`${route}${DEVICE_PREFIX}/pair`, {
        method: 'POST',
        body: JSON.stringify({
          offer: payload.offer,
          name: options.deviceName,
          ...(payload.verifier === undefined ? {} : { verifier: payload.verifier }),
        }),
        signal: controller.signal,
      });
      status = response.status;
      const text = await response.text();
      try {
        body = record(JSON.parse(text));
      } catch {
        body = {};
      }
    } catch (error) {
      details.push(
        channelFailureDetail(
          route,
          controller.signal.aborted
            ? 'channel-timeout'
            : error instanceof Error
              ? error.message
              : '',
        ),
      );
      continue;
    } finally {
      clearTimeout(timer);
    }
    if (status === 401)
      return {
        ok: false,
        code: body['code'] === 'offer-expired' ? 'offer-expired' : 'offer-invalid',
        detail: channelFailureDetail(
          route,
          typeof body['code'] === 'string' ? `refused-${body['code']}` : 'refused',
        ),
      };
    const host = record(body['host']);
    if (
      status !== 200 ||
      typeof body['credential'] !== 'string' ||
      typeof body['deviceId'] !== 'string' ||
      host['id'] !== payload.host.id
    ) {
      details.push(channelFailureDetail(route, status === 200 ? 'bad-reply' : `http-${status}`));
      continue;
    }
    return {
      ok: true,
      host: {
        hostId: payload.host.id,
        hostName: payload.host.name,
        routes: [route, ...payload.routes.filter((other) => other !== route)],
        deviceId: body['deviceId'],
        credential: body['credential'],
      },
    };
  }
  const detail = joinFailureDetails(details);
  return detail === undefined
    ? { ok: false, code: 'unreachable' }
    : { ok: false, code: 'unreachable', detail };
}

export type Unpairing = 'revoked' | 'unconfirmed' | 'unreachable';

export async function revokePairing(options: {
  host: SavedHost;
  carrier: HostCarrier;
  timeoutMs?: number;
}): Promise<Unpairing> {
  let outcome: Unpairing = 'unreachable';
  const carrier = encryptedCarrier({
    direct: false,
    raw: options.carrier,
    ...options.host,
    ...(options.host.member ? { trustedHttpsOrigins: options.host.routes } : {}),
  });
  try {
    for (const route of options.host.routes) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 8000);
      try {
        const response = await carrier.request(`${route}${DEVICE_PREFIX}/unpair`, {
          method: 'POST',
          headers: { authorization: `Device ${options.host.credential}` },
          body: '{}',
          signal: controller.signal,
        });
        const body = record(JSON.parse(await response.text()));
        if (response.status === 200 && body['revoked'] === true) return 'revoked';
        if (
          response.status === 401 &&
          (body['code'] === 'device-revoked' || body['code'] === 'device-unknown')
        )
          return 'revoked';
        if (isConnectRoute(route)) return outcome;
      } catch (error) {
        if (isEncryptedRoute(route, options.host.encryption)) {
          if (error instanceof ConnectRefused && error.code === 'device-revoked') return 'revoked';
          if (error instanceof ReplyLost) outcome = 'unconfirmed';
          try {
            await carrier.request(`${route}${DEVICE_PREFIX}/api/botharness/list`, {
              method: 'POST',
              body: '{}',
              signal: AbortSignal.timeout(options.timeoutMs ?? 8000),
            });
          } catch (probe) {
            if (probe instanceof ConnectRefused && probe.code === 'device-revoked')
              return 'revoked';
          }
          if (isConnectRoute(route)) return outcome;
        }
        continue;
      } finally {
        clearTimeout(timer);
      }
    }
    return outcome;
  } finally {
    carrier.close?.();
  }
}

export async function removeDevice(options: {
  host: SavedHost;
  deviceId: string;
  carrier: HostCarrier;
  timeoutMs?: number;
}): Promise<'removed' | 'unreachable'> {
  if (options.deviceId === options.host.deviceId)
    return (await revokePairing(options)) === 'revoked' ? 'removed' : 'unreachable';
  const carrier = encryptedCarrier({
    direct: false,
    raw: options.carrier,
    ...options.host,
    ...(options.host.member ? { trustedHttpsOrigins: options.host.routes } : {}),
  });
  try {
    for (const route of options.host.routes) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 8000);
      try {
        const response = await carrier.request(`${route}${DEVICE_PREFIX}/devices/remove`, {
          method: 'POST',
          headers: { authorization: `Device ${options.host.credential}` },
          body: JSON.stringify({ deviceId: options.deviceId }),
          signal: controller.signal,
        });
        if (response.status === 200 || response.status === 404) return 'removed';
        if (isConnectRoute(route)) return 'unreachable';
      } catch {
        if (isConnectRoute(route)) return 'unreachable';
        continue;
      } finally {
        clearTimeout(timer);
      }
    }
    return 'unreachable';
  } finally {
    carrier.close?.();
  }
}

export function pairingDeviceKey(carrier: HostCarrier): string {
  return keyHex(secureRandom(carrier));
}

export type PairingFailure = PairingRefusal | 'storage-failure' | 'cancelled' | 'unknown';

export async function pairHost(options: {
  existing?: (hostId: string) => SavedHost | undefined;
  text: string | (() => Promise<ParsedLink>);
  method: import('./telemetry/schema').PairingMethod;
  deviceName: string;
  carrier: HostCarrier;
  save(host: SavedHost): Promise<void>;
  deviceKey?: string;
  onPending?: (deviceFingerprint: string) => void;
  confirmFingerprint?: (fingerprint: string, hostName: string) => Promise<boolean>;
  telemetry: Pick<import('./telemetry/mobile-telemetry').MobileTelemetry, 'pairing'>;
  signal?: AbortSignal;
}): Promise<
  | { ok: true }
  | { ok: false; code: PairingFailure; detail?: string; diagnostic?: ConnectionDiagnostic }
> {
  const observation = options.telemetry.pairing(options.method);
  const cancelled = () => observation.finish('cancelled');
  options.signal?.addEventListener('abort', cancelled, { once: true });
  try {
    if (options.signal?.aborted) {
      cancelled();
      return { ok: false, code: 'cancelled' };
    }
    const parsed =
      typeof options.text === 'string' ? parsePairingLink(options.text) : await options.text();
    if (options.signal?.aborted) return { ok: false, code: 'cancelled' };
    if (!parsed.ok) {
      if (parsed.detail === undefined) observation.finish('refused', parsed.code);
      else observation.finish('refused', parsed.code, parsed.detail);
      return parsed;
    }
    const existing = options.existing?.(parsed.payload.host.id);
    const updated =
      !parsed.payload.member && existing?.member === undefined && existing?.encryption
        ? await updatePairedRoutes(existing, parsed.payload, options.carrier, options.signal)
        : undefined;
    const redeemed =
      updated && (updated.ok || updated.code !== 'reapproval-required')
        ? updated
        : await redeemPairing({
            payload: parsed.payload,
            deviceName: options.deviceName,
            carrier: options.carrier,
            ...(options.deviceKey === undefined ? {} : { deviceKey: options.deviceKey }),
            ...(options.onPending === undefined ? {} : { onPending: options.onPending }),
            ...(options.method === 'qr' ||
            (options.method === 'account' &&
              typeof options.text === 'function' &&
              parsed.payload.enrollment !== undefined)
              ? { confirmFingerprint: async () => true }
              : options.confirmFingerprint === undefined
                ? {}
                : { confirmFingerprint: options.confirmFingerprint }),
            ...(options.signal === undefined ? {} : { signal: options.signal }),
          });
    if (options.signal?.aborted) return { ok: false, code: 'cancelled' };
    if (!redeemed.ok) {
      const detail = 'detail' in redeemed ? redeemed.detail : undefined;
      observation.finish(
        redeemed.code === 'unreachable' || redeemed.code === 'private-relay-unreachable'
          ? 'failed'
          : 'refused',
        redeemed.code,
        detail,
      );
      return redeemed;
    }
    try {
      await options.save(redeemed.host);
    } catch (error) {
      const message =
        error instanceof SavedHostsWriteError
          ? 'keychain'
          : error instanceof Error
            ? error.message
            : '';
      const detail = `app:storage-${/^[a-z][a-z0-9-]{0,39}$/u.test(message) ? message : 'error'}`;
      observation.finish('failed', 'storage-failure', detail);
      const raw = error instanceof Error ? error.message : String(error);
      return {
        ok: false,
        code: 'storage-failure',
        detail: raw && !detail.endsWith(raw) ? `${detail}: ${raw}` : detail,
      };
    }
    observation.finish('success');
    return { ok: true };
  } catch (error) {
    const code =
      error instanceof Error && error.message === 'lan-build-required'
        ? 'lan-build-required'
        : 'unknown';
    const detail = channelFailureDetail('app:', error instanceof Error ? error.message : 'thrown');
    observation.finish('failed', code, detail);
    return { ok: false, code, detail };
  } finally {
    options.signal?.removeEventListener('abort', cancelled);
  }
}

export async function updatePairedRoutes(
  host: SavedHost,
  payload: PairingPayload,
  raw: HostCarrier,
  signal?: AbortSignal,
): Promise<Redemption | { ok: false; code: 'reapproval-required' }> {
  if (!host.encryption) return { ok: false, code: 'host-key-required' };
  if (payload.host.id !== host.hostId || payload.encryption === undefined)
    return { ok: false, code: 'channel-authentication-failed' };
  if (payload.encryption.publicKey !== host.encryption.hostKey)
    return { ok: false, code: 'host-key-changed', detail: 'link:host-key-changed' };
  const offeredRelay = payload.encryption.privateRelay;
  const privateRelay = offeredRelay ?? host.encryption.privateRelay;
  if (offeredRelay && (payload.routes.length !== 1 || payload.routes[0] !== offeredRelay.origin))
    return { ok: false, code: 'no-route' };
  if (offeredRelay?.protocol === PRIVATE_RELAY_V3)
    return { ok: false, code: 'reapproval-required' };
  if (offeredRelay && host.encryption.loopback === 'encrypted')
    return { ok: false, code: 'local-tunnel-route-required' };
  const candidates =
    privateRelay && !offeredRelay ? payload.routes.filter(isLanRoute) : payload.routes;
  if (privateRelay && !offeredRelay && !candidates.length) return { ok: false, code: 'no-route' };
  const encryption: HostEncryption = {
    ...host.encryption,
    ...(privateRelay ? { privateRelay } : {}),
  };
  const carrier = encryptedCarrier({
    direct: false,
    raw,
    hostId: host.hostId,
    credential: host.credential,
    encryption,
    requireEncryption: true,
  });
  try {
    for (const route of candidates.slice(0, 12)) {
      if (signal?.aborted) return { ok: false, code: 'unreachable' };
      if (!checkRoute(route, privateRelay).ok) continue;
      try {
        const deadline = AbortSignal.timeout(8000);
        const response = await carrier.request(`${route}${DEVICE_PREFIX}/api/botharness/devices`, {
          method: 'GET',
          signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
        });
        if (response.status !== 200) continue;
        const snapshot = record(JSON.parse(await response.text()));
        if (
          record(snapshot['host'])['id'] !== host.hostId ||
          record(record(snapshot['connect'])['encryption'])['publicKey'] !== host.encryption.hostKey
        )
          continue;
        if (offeredRelay)
          return {
            ok: true,
            host: {
              ...host,
              encryption,
              routes: [
                ...(host.encryption.privateRelay ? host.routes.filter(isLanRoute) : []),
                ...privateRouteOrigins(offeredRelay),
              ],
            },
          };
        const routes = learnedRoutes({ ...host, routes: [route, ...host.routes] }, snapshot);
        const updated = { ...host, routes };
        if (
          host.encryption.loopback === 'encrypted' &&
          !parseSavedHost(serializeSavedHost(updated))
        )
          return { ok: false, code: 'local-tunnel-route-required' };
        return { ok: true, host: updated };
      } catch (error) {
        if (
          error instanceof ConnectRefused &&
          (error.code === 'device-revoked' || error.code === 'device-unknown')
        )
          return { ok: false, code: 'reapproval-required' };
      }
    }
    return { ok: false, code: 'unreachable' };
  } finally {
    carrier.close?.();
  }
}

const LAN_PROMPT_RETRY_MS = 4000;

function pause(ms: number, signal?: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve(false);
      return;
    }
    const stop = () => {
      clearTimeout(timer);
      resolve(false);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', stop);
      resolve(true);
    }, ms);
    signal?.addEventListener('abort', stop, { once: true });
  });
}

async function redeemEncrypted(options: {
  deviceKey?: string;
  payload: PairingPayload;
  deviceName: string;
  carrier: HostCarrier;
  signal?: AbortSignal;
  lanRetryDelayMs?: number;
  onPending?: (deviceFingerprint: string) => void;
  confirmFingerprint?: (fingerprint: string, hostName: string) => Promise<boolean>;
}): Promise<Redemption> {
  const { payload } = options;
  const advertised = payload.encryption!;
  if (
    !(await options.confirmFingerprint?.(
      noiseFingerprint(keyBytes(advertised.publicKey)),
      payload.host.name,
    ))
  )
    return { ok: false, code: 'host-key-confirmation-required' };
  if (options.signal?.aborted) return { ok: false, code: 'unreachable' };
  const encryption: HostEncryption = {
    ...(advertised.privateRelay ? { privateRelay: advertised.privateRelay } : {}),
    ...(advertised.loopback === 'encrypted' ? { loopback: 'encrypted' as const } : {}),
    protocol: advertised.protocol,
    hostKey: advertised.publicKey,
    deviceKey: options.deviceKey ?? keyHex(secureRandom(options.carrier)),
  };
  const lan = payload.routes.filter(isLanRoute);
  const remote = payload.routes.filter((route) => !isLanRoute(route));
  const preferred = remote.find(isConnectRoute) ?? remote[0];
  const routes = [
    ...lan,
    ...(preferred ? [preferred] : []),
    ...remote.filter((route) => route !== preferred),
  ];
  let result: Redemption = { ok: false, code: 'no-route' };
  let relayRefusal: typeof result | undefined;
  const details: string[] = [];
  let lanDenied = false;
  for (const route of routes) {
    if (options.signal?.aborted) return { ok: false, code: 'unreachable' };
    result = await resumeEncryptedRoute(options, encryption, route);
    if (result.ok) return result;
    if (result.detail !== undefined) details.push(result.detail);
    if (result.code === 'lan-permission-denied') lanDenied = true;
    if (
      result.code === 'private-relay-admission-refused' ||
      result.code === 'private-relay-computer-offline' ||
      result.code === 'private-relay-channel-limit'
    ) {
      relayRefusal ??= result;
      continue;
    }
    if (
      result.code !== 'lan-unreachable' &&
      result.code !== 'lan-permission-denied' &&
      !(advertised.privateRelay && result.code === 'unreachable')
    )
      break;
  }
  if (lanDenied && (await pause(options.lanRetryDelayMs ?? LAN_PROMPT_RETRY_MS, options.signal))) {
    lanDenied = false;
    for (const route of lan) {
      const retried = await redeemEncryptedRoute(options, encryption, route);
      if (retried.ok) return retried;
      if (retried.detail !== undefined) details.push(`${retried.detail}-retry`);
      if (retried.code === 'lan-permission-denied') lanDenied = true;
      const terminal =
        retried.code !== 'lan-unreachable' && retried.code !== 'lan-permission-denied';
      if (terminal || result.code === 'lan-unreachable' || result.code === 'lan-permission-denied')
        result = retried;
      if (terminal) break;
    }
  }
  if (
    relayRefusal &&
    (result.code === 'unreachable' ||
      result.code === 'lan-unreachable' ||
      result.code === 'lan-permission-denied')
  )
    result = relayRefusal;
  const code =
    lanDenied && (result.code === 'unreachable' || result.code === 'lan-unreachable')
      ? 'lan-permission-denied'
      : result.code === 'unreachable' && advertised.privateRelay
        ? 'private-relay-unreachable'
        : result.code;
  const detail = joinFailureDetails(details);
  return detail === undefined ? { ok: false, code } : { ok: false, code, detail };
}

const PENDING_RESUME_MS = 2000;
const PENDING_REPLY_MS = 8000;
const PENDING_RESUME_LIMIT = 150;

async function resumeEncryptedRoute(
  options: Parameters<typeof redeemEncrypted>[0],
  encryption: HostEncryption,
  route: string,
): Promise<Redemption> {
  let waiting = false;
  for (let attempt = 0; ; attempt++) {
    const result = await redeemEncryptedRoute(options, encryption, route, () => {
      waiting = true;
    });
    if (
      result.ok ||
      !waiting ||
      result.code === 'offer-expired' ||
      result.code === 'offer-invalid' ||
      result.code === 'channel-authentication-failed' ||
      result.code === 'private-relay-admission-refused' ||
      attempt >= PENDING_RESUME_LIMIT ||
      Date.parse(options.payload.expiresAt) <= Date.now() ||
      !(await pause(PENDING_RESUME_MS, options.signal))
    )
      return result;
  }
}

function redeemEncryptedRoute(
  options: Parameters<typeof redeemEncrypted>[0],
  encryption: HostEncryption,
  route: string,
  waiting?: () => void,
): Promise<Redemption> {
  const { payload } = options;
  return new Promise<Redemption>((resolve) => {
    let authenticated = false;
    let done = false,
      poll: ReturnType<typeof setTimeout> | undefined,
      stall: ReturnType<typeof setTimeout> | undefined;
    const finish = (result: Redemption) => {
      if (done) return;
      done = true;
      clearTimeout(deadline);
      clearTimeout(poll);
      clearTimeout(stall);
      options.signal?.removeEventListener('abort', abort);
      socket.close();
      resolve(result);
    };
    const abort = () => finish({ ok: false, code: 'unreachable' });
    const expire = () =>
      finish({
        ok: false,
        code: 'offer-expired',
        detail: channelFailureDetail(route, 'offer-deadline'),
      });
    let probing = false;
    const fail = (reason: string, opened = true) => {
      if (done || probing) return;
      const privateRelay = encryption.privateRelay;
      if (!opened && privateRelay && hasPrivateOrigin(privateRelay, route)) {
        const failure = privateRelayFailure(reason);
        if (failure) {
          finish({
            ok: false,
            code: failure.code,
            detail: relayFailureDetail(failure.code, failure.cause),
          });
          return;
        }
      }
      const transport = options.carrier.transportFailure;
      if (
        !authenticated &&
        !isLanRoute(route) &&
        transport !== undefined &&
        reason !== 'channel-authentication-failed'
      ) {
        probing = true;
        void transport(route).then(
          (failure) => finish(channelFailure(route, failure ?? reason, authenticated)),
          () => finish(channelFailure(route, reason, authenticated)),
        );
        return;
      }
      const probe = options.carrier.localNetworkStatus;
      if (
        authenticated ||
        !isLanRoute(route) ||
        reason.endsWith(':local-network-denied') ||
        reason === 'channel-authentication-failed' ||
        probe === undefined
      ) {
        finish(channelFailure(route, reason, authenticated));
        return;
      }
      probing = true;
      void probe(route).then(
        (status) => finish(channelFailure(route, probedReason(reason, status), authenticated)),
        () => finish(channelFailure(route, reason, authenticated)),
      );
    };
    const socket = openNoiseSocket({
      origin: route,
      ...(payload.member ? { trustedHttpsOrigins: payload.routes } : {}),
      hostId: payload.host.id,
      encryption,
      raw: options.carrier,
      timeoutMs: isLanRoute(route) ? 2000 : 10_000,
      closed: fail,
      message: (value) => {
        clearTimeout(stall);
        if (value['type'] === 'pair-pending') {
          waiting?.();
          options.onPending?.(noiseFingerprint(noisePublicKey(keyBytes(encryption.deviceKey))));
          clearTimeout(poll);
          poll = setTimeout(() => submit(true), 2000);
          return;
        }
        if (
          value['type'] === 'paired' &&
          typeof value['credential'] === 'string' &&
          typeof value['deviceId'] === 'string' &&
          record(value['host'])['id'] === payload.host.id
        )
          finish({
            ok: true,
            host: {
              hostId: payload.host.id,
              hostName: payload.host.name,
              routes: [
                route,
                ...(payload.encryption?.privateRelay
                  ? privateRouteOrigins(payload.encryption.privateRelay)
                  : payload.routes
                ).filter((other) => other !== route),
              ],
              deviceId: value['deviceId'],
              credential: value['credential'],
              ...(pairedMemberIdentity(value, noiseFingerprint(keyBytes(encryption.hostKey)))
                ? {
                    member: pairedMemberIdentity(
                      value,
                      noiseFingerprint(keyBytes(encryption.hostKey)),
                    )!,
                  }
                : {}),
              encryption,
            },
          });
        else
          finish({
            ok: false,
            code: value['code'] === 'offer-expired' ? 'offer-expired' : 'offer-invalid',
            detail: channelFailureDetail(
              route,
              typeof value['code'] === 'string' ? `refused-${value['code']}` : 'refused',
            ),
          });
      },
    });
    const submit = (resend = false) => {
      if (done) return;
      if (resend) stall = setTimeout(() => fail('channel-stalled'), PENDING_REPLY_MS);
      try {
        socket.send({
          type: 'pair',
          offer: payload.offer,
          name: options.deviceName,
          verifier: payload.verifier,
          enrollment: payload.enrollment,
          relayProtocol: PRIVATE_RELAY_V3,
        });
      } catch {
        finish(channelFailure(route, 'channel-send-failed', authenticated));
      }
    };
    const deadline = setTimeout(
      expire,
      Math.max(1, Math.min(600_000, Date.parse(payload.expiresAt) - Date.now())),
    );
    options.signal?.addEventListener('abort', abort, { once: true });
    void socket.ready.then(
      () => {
        authenticated = true;
        submit();
      },
      (error: unknown) => fail(error instanceof Error ? error.message : 'channel-disconnected'),
    );
  });
}

function probedReason(reason: string, status: LocalNetworkStatus): string {
  if (status === 'denied') return 'lan-unreachable:local-network-denied';
  if (status === 'unknown' || reason.includes(':')) return reason;
  const tail = { reachable: 'tcp-open', unreachable: 'tcp-closed', timeout: 'tcp-timeout' }[status];
  return `${reason}:${tail}`;
}

export function channelFailure(
  route: string,
  reason: string,
  authenticated: boolean,
): Extract<Redemption, { ok: false }> {
  const detail = channelFailureDetail(route, reason);
  if (reason === 'channel-authentication-failed')
    return { ok: false, code: 'channel-authentication-failed', detail };
  if (isLanRoute(route) && !authenticated)
    return {
      ok: false,
      code: reason.endsWith(':local-network-denied') ? 'lan-permission-denied' : 'lan-unreachable',
      detail,
    };
  if (/:(?:socket-tls|nsurl-120[1-4])$/u.test(detail))
    return { ok: false, code: 'certificate-untrusted', detail };
  return { ok: false, code: 'unreachable', detail };
}
