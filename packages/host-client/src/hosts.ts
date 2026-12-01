import {
  parsePrivateAdmission,
  type HostEncryption,
} from '@botharness/host-protocol/host-encryption';
export { parsePrivateAdmission } from '@botharness/host-protocol/host-encryption';
export type { PrivateAdmission, HostEncryption } from '@botharness/host-protocol/host-encryption';
import {
  parseHostMemberIdentity,
  identitySwitchRequired,
  hostIdentityMatches,
  type HostMemberIdentity,
} from './member-identity';
import { parseAccountOwner, type AccountOwner } from './account-owner';
import {
  checkRoute,
  hasPrivateOrigin,
  isHttpsOrigin,
  isLanRoute,
} from '@botharness/host-protocol/route';
import { PRIVATE_RELAY_V3 } from '@botharness/host-protocol/private-relay';

export interface SavedHost {
  member?: HostMemberIdentity;
  relationshipId?: string;
  routePreference?: string;
  routeOrder?: string[];
  accountOwner?: AccountOwner;
  connectHost?: string;
  encryption?: HostEncryption;
  hostId: string;
  hostName: string;
  routes: string[];
  deviceId: string;
  credential: string;
}

export const isCustodyHandle = (credential: string): boolean =>
  /^custody\.[A-Za-z0-9_-]{43}$/u.test(credential);

export type SavedHostIdentity =
  | { kind: 'owner' }
  | { kind: 'member'; humanId: string; username: string };

export function savedHostIdentity(host: SavedHost): SavedHostIdentity {
  return host.member
    ? { kind: 'member', humanId: host.member.humanId, username: host.member.username }
    : { kind: 'owner' };
}

export interface SavedHosts {
  hosts: SavedHost[];
  current?: string;
  pendingAccountRemoval?: SavedHost[];
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function savedRoutes(
  input: readonly unknown[],
  encryption: HostEncryption | undefined,
  member: HostMemberIdentity | undefined,
): string[] {
  const routes = new Set<string>();
  const relayRoutes = new Set<string>();
  const privateRelay = encryption?.privateRelay;
  for (const route of input) {
    if (typeof route !== 'string' || route.length > 2048) continue;
    const checked = checkRoute(route, privateRelay);
    if (encryption?.loopback === 'encrypted') {
      if (checked.ok && /^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/u.test(checked.origin))
        return [checked.origin];
      continue;
    }
    if (privateRelay) {
      if (!checked.ok) continue;
      if (hasPrivateOrigin(privateRelay, checked.origin)) relayRoutes.add(checked.origin);
      else if (routes.size < 10 && isLanRoute(checked.origin)) routes.add(checked.origin);
    } else if (checked.ok) {
      if (encryption || !isLanRoute(checked.origin)) routes.add(checked.origin);
    } else if ((member || encryption?.required) && isHttpsOrigin(route)) routes.add(route);
    if (!privateRelay && routes.size >= 12) break;
  }
  return [...routes, ...relayRoutes];
}

export function parseSavedHost(input: unknown): SavedHost | undefined {
  const value = record(input);
  const { hostId, hostName, deviceId, credential } = value;
  if (
    typeof hostId !== 'string' ||
    !hostId ||
    typeof hostName !== 'string' ||
    typeof deviceId !== 'string' ||
    !deviceId ||
    typeof credential !== 'string' ||
    !/^[A-Za-z0-9._~-]+$/u.test(credential) ||
    (credential.startsWith('custody.') && !isCustodyHandle(credential)) ||
    !Array.isArray(value['routes'])
  )
    return;
  if (
    value['relationshipId'] !== undefined &&
    (typeof value['relationshipId'] !== 'string' ||
      !/^[A-Za-z0-9_-]{32}$/u.test(value['relationshipId']))
  )
    return undefined;
  const member = parseHostMemberIdentity(value['member']);
  if (value['member'] !== undefined && !member) return undefined;
  if (credential.startsWith('member.') && (!member || !/^member\.[\w-]{43}$/u.test(credential)))
    return;
  const encryption = parseEncryption(value['encryption']);
  if (value['encryption'] !== undefined && !encryption) return;
  const encryptedRoutes = value['encryptedLoopbackRoutes'];
  if (
    encryptedRoutes !== undefined &&
    (encryption?.loopback !== 'encrypted' ||
      value['routes'].length !== 0 ||
      !Array.isArray(encryptedRoutes))
  )
    return;
  const lan = encryption?.privateRelay ? record(value['lan']) : {};
  const lanRoutes = lan['routes'];
  const routes = savedRoutes(
    Array.isArray(encryptedRoutes)
      ? encryptedRoutes
      : Array.isArray(lanRoutes)
        ? [
            ...lanRoutes.filter((route) => typeof route === 'string' && isLanRoute(route)),
            ...value['routes'],
          ]
        : value['routes'],
    encryption,
    member,
  );
  const order = value['routeOrder'];
  const routeOrder = Array.isArray(order)
    ? [...new Set(order.filter((route): route is string => routes.includes(route)))]
    : undefined;
  const lanPreference = lan['routePreference'];
  const routePreference =
    typeof lanPreference === 'string' && isLanRoute(lanPreference) && routes.includes(lanPreference)
      ? lanPreference
      : value['routePreference'];
  const accountOwner = parseAccountOwner(value['accountOwner']);
  const connectHost = value['connectHost'];
  return {
    ...(typeof value['relationshipId'] === 'string'
      ? { relationshipId: value['relationshipId'] }
      : {}),
    ...(routeOrder === undefined ? {} : { routeOrder }),
    ...(typeof routePreference === 'string' && routes.includes(routePreference)
      ? { routePreference }
      : {}),
    ...(accountOwner ? { accountOwner } : {}),
    ...(typeof connectHost === 'string' && /^h[a-z2-7]{12}$/u.test(connectHost)
      ? { connectHost }
      : {}),
    ...(encryption ? { encryption } : {}),
    ...(member ? { member } : {}),
    hostId,
    hostName,
    routes,
    deviceId,
    credential,
  };
}

export function serializeSavedHost(host: SavedHost) {
  const parsed = parseSavedHost(host);
  if (!parsed) throw new Error('saved-host-invalid');
  const { routePreference: _preference, routeOrder: _order, ...rest } = host;
  const saved = { ...rest, ...parsed };
  if (saved.encryption?.loopback === 'encrypted')
    return { ...saved, routes: [], encryptedLoopbackRoutes: saved.routes };
  if (saved.encryption?.privateRelay) {
    const lanRoutes = saved.routes.filter(isLanRoute);
    const { routePreference, ...privateHost } = saved;
    const lanPreferred = routePreference !== undefined && lanRoutes.includes(routePreference);
    return {
      ...privateHost,
      routes: saved.routes.filter((route) => !isLanRoute(route)),
      ...(routePreference !== undefined && !lanPreferred ? { routePreference } : {}),
      ...(lanRoutes.length
        ? { lan: { routes: lanRoutes, ...(lanPreferred ? { routePreference } : {}) } }
        : {}),
    };
  }
  return saved;
}

function parse(text: string | null | undefined): unknown {
  if (text === null || text === undefined) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

export function parseSavedHosts(
  raw: string | null | undefined,
  single?: string | null,
): SavedHosts {
  const value = record(parse(raw));
  const hosts = Array.isArray(value['hosts'])
    ? value['hosts'].flatMap((entry) => parseSavedHost(entry) ?? [])
    : [];
  if (
    hosts.length === 0 &&
    !Array.isArray(value['hosts']) &&
    !Array.isArray(value['pendingAccountRemoval'])
  ) {
    const legacy = parseSavedHost(parse(single));
    return legacy === undefined ? { hosts: [] } : { hosts: [legacy], current: legacy.hostId };
  }
  const current =
    typeof value['current'] === 'string' && hosts.some((host) => host.hostId === value['current'])
      ? value['current']
      : hosts[0]?.hostId;
  const pendingAccountRemoval = Array.isArray(value['pendingAccountRemoval'])
    ? value['pendingAccountRemoval'].flatMap((entry) => parseSavedHost(entry) ?? [])
    : [];
  return {
    hosts: [...new Map(hosts.map((host) => [host.hostId, host])).values()],
    ...(current === undefined ? {} : { current }),
    ...(pendingAccountRemoval.length ? { pendingAccountRemoval } : {}),
  };
}

export function serializeSavedHosts(state: SavedHosts) {
  return {
    ...state,
    hosts: state.hosts.map(serializeSavedHost),
    ...(state.pendingAccountRemoval === undefined
      ? {}
      : { pendingAccountRemoval: state.pendingAccountRemoval.map(serializeSavedHost) }),
  };
}

export function currentHost(state: SavedHosts): SavedHost | undefined {
  return state.hosts.find((host) => host.hostId === state.current);
}

export function withHost(
  state: SavedHosts,
  host: SavedHost,
  confirmedIdentitySwitch = false,
): SavedHosts {
  if (state.pendingAccountRemoval?.some((entry) => entry.hostId === host.hostId))
    throw new Error('account-cleanup-pending');
  const previous = state.hosts.find((entry) => entry.hostId === host.hostId);
  if (previous?.encryption && previous.encryption.hostKey !== host.encryption?.hostKey)
    throw new Error('host-key-mismatch');
  if (!hostIdentityMatches(previous, host)) throw new Error('fingerprint-mismatch');
  if (identitySwitchRequired(previous, host) && !confirmedIdentitySwitch)
    throw new Error('identity-switch-required');

  return {
    ...state,
    hosts: [
      ...state.hosts.filter((entry) => entry.hostId !== host.hostId),
      {
        ...(previous?.routePreference === undefined
          ? {}
          : { routePreference: previous.routePreference }),
        ...(previous?.routeOrder === undefined ? {} : { routeOrder: previous.routeOrder }),
        ...host,
      },
    ],
    current: host.hostId,
  };
}

export function withoutHost(state: SavedHosts, hostId: string): SavedHosts {
  const hosts = state.hosts.filter((host) => host.hostId !== hostId);
  const current =
    state.current !== hostId && hosts.some((host) => host.hostId === state.current)
      ? state.current
      : hosts[0]?.hostId;
  const { current: _previous, ...rest } = state;
  return { ...rest, hosts, ...(current === undefined ? {} : { current }) };
}

export function selectHost(state: SavedHosts, hostId: string): SavedHosts | undefined {
  return state.hosts.some((host) => host.hostId === hostId)
    ? { ...state, current: hostId }
    : undefined;
}

export function parseEncryption(input: unknown): HostEncryption | undefined {
  const value = record(input);
  const relay = record(value['privateRelay']);
  const privateRelay = parsePrivateAdmission(value['privateRelay']);
  if (
    (value['privateRelay'] !== undefined &&
      (!privateRelay ||
        (relay['protocol'] !== undefined && relay['protocol'] !== PRIVATE_RELAY_V3) ||
        value['loopback'] !== undefined)) ||
    (value['loopback'] !== undefined && value['loopback'] !== 'encrypted') ||
    (value['required'] !== undefined && value['required'] !== true)
  )
    return;
  return value['protocol'] === 'connect-noise-xk-v1' &&
    typeof value['hostKey'] === 'string' &&
    /^[0-9a-f]{64}$/u.test(value['hostKey']) &&
    typeof value['deviceKey'] === 'string' &&
    /^[0-9a-f]{64}$/u.test(value['deviceKey'])
    ? {
        ...(privateRelay ? { privateRelay } : {}),
        protocol: 'connect-noise-xk-v1',
        hostKey: value['hostKey'],
        deviceKey: value['deviceKey'],
        ...(value['required'] === true ? { required: value['required'] } : {}),
        ...(value['loopback'] === 'encrypted' ? { loopback: 'encrypted' as const } : {}),
      }
    : undefined;
}

export class SavedHostsWriteError extends Error {
  constructor(override readonly cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause));
    this.name = 'SavedHostsWriteError';
  }
}
