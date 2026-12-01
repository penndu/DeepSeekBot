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
import { checkRoute, hasPrivateOrigin, isLanRoute } from '@botharness/host-protocol/route';
import type { PrivateAdmission } from '@botharness/host-protocol/host-encryption';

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
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}

function repairPrivateRoutes(value: Record<string, unknown>, privateRelay: PrivateAdmission) {
  const lan = record(value['lan']);
  const lanRoutes = new Set<string>();
  const privateRoutes = new Set<string>();
  const legacy = Array.isArray(value['routes']) ? value['routes'] : [];
  const direct = Array.isArray(lan['routes']) ? lan['routes'] : [];
  for (const route of [...direct, ...legacy]) {
    if (typeof route !== 'string') continue;
    const checked = checkRoute(route);
    if (checked.ok && isLanRoute(checked.origin)) lanRoutes.add(checked.origin);
  }
  for (const route of legacy) {
    if (typeof route === 'string' && hasPrivateOrigin(privateRelay, route))
      privateRoutes.add(route);
  }
  const routes = [...lanRoutes, ...privateRoutes];
  const order = value['routeOrder'];
  const routeOrder = Array.isArray(order)
    ? [...new Set(order.filter((route) => routes.includes(route)))]
    : undefined;
  const privatePreference = value['routePreference'];
  const lanPreference = lan['routePreference'];
  const routePreference =
    typeof lanPreference === 'string' && lanRoutes.has(lanPreference)
      ? lanPreference
      : typeof privatePreference === 'string' && routes.includes(privatePreference)
        ? privatePreference
        : undefined;
  return { routes, routeOrder, routePreference };
}

export function parseSavedHost(input: unknown): SavedHost | undefined {
  const value = record(input);
  if (
    value['relationshipId'] !== undefined &&
    (typeof value['relationshipId'] !== 'string' ||
      !/^[A-Za-z0-9_-]{32}$/u.test(value['relationshipId']))
  )
    return undefined;
  const encryptionInput = record(value['encryption']);
  const privateRelay = parsePrivateAdmission(encryptionInput['privateRelay']);
  if (encryptionInput['privateRelay'] !== undefined && !privateRelay) return;
  const encryption = parseEncryption(value['encryption']);
  const encryptedRoutes = value['encryptedLoopbackRoutes'];
  const repair =
    privateRelay &&
    encryption &&
    encryption.loopback !== 'encrypted' &&
    encryptedRoutes === undefined
      ? repairPrivateRoutes(value, privateRelay)
      : undefined;
  if (
    !repair &&
    value['routePreference'] !== undefined &&
    typeof value['routePreference'] !== 'string'
  )
    return undefined;
  const order = value['routeOrder'];
  const routeOrder = repair
    ? repair.routeOrder
    : Array.isArray(order) && order.every((route): route is string => typeof route === 'string')
      ? [...new Set(order)]
      : undefined;
  const routePreference = repair ? repair.routePreference : value['routePreference'];
  const member = parseHostMemberIdentity(value['member']);
  if (value['member'] !== undefined && !member) return undefined;
  if (
    typeof value['credential'] === 'string' &&
    value['credential'].startsWith('member.') &&
    !member
  )
    return undefined;
  if (
    privateRelay &&
    !repair &&
    (!Array.isArray(value['routes']) ||
      value['routes'].length === 0 ||
      value['routes'].length > 2 ||
      new Set(value['routes']).size !== value['routes'].length ||
      !value['routes'].every(
        (route) => typeof route === 'string' && hasPrivateOrigin(privateRelay, route),
      ))
  )
    return;
  if (
    encryptedRoutes !== undefined &&
    (encryptionInput['loopback'] !== 'encrypted' ||
      !Array.isArray(value['routes']) ||
      value['routes'].length !== 0 ||
      !Array.isArray(encryptedRoutes) ||
      encryptedRoutes.length !== 1 ||
      typeof encryptedRoutes[0] !== 'string' ||
      !/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/u.test(encryptedRoutes[0]))
  )
    return undefined;
  if (
    (encryptionInput['loopback'] === 'encrypted' || encryptionInput['required'] === true) &&
    encryption === undefined
  )
    return undefined;
  return typeof value['hostId'] === 'string' &&
    typeof value['hostName'] === 'string' &&
    Array.isArray(value['routes']) &&
    (repair !== undefined || value['routes'].every((route) => typeof route === 'string')) &&
    typeof value['deviceId'] === 'string' &&
    typeof value['credential'] === 'string'
    ? {
        ...(typeof value['relationshipId'] === 'string'
          ? { relationshipId: value['relationshipId'] }
          : {}),
        ...(routeOrder === undefined ? {} : { routeOrder }),
        ...(typeof routePreference === 'string' ? { routePreference } : {}),
        ...(parseAccountOwner(value['accountOwner']) === undefined
          ? {}
          : { accountOwner: parseAccountOwner(value['accountOwner'])! }),
        ...(typeof value['connectHost'] === 'string' &&
        /^h[a-z2-7]{12}$/u.test(value['connectHost'])
          ? { connectHost: value['connectHost'] }
          : {}),
        ...(encryption === undefined ? {} : { encryption }),
        ...(member ? { member } : {}),
        hostId: value['hostId'],
        hostName: value['hostName'],
        routes: repair?.routes ?? ((encryptedRoutes ?? value['routes']) as string[]),
        deviceId: value['deviceId'],
        credential: value['credential'],
      }
    : undefined;
}

export function serializeSavedHost(host: SavedHost) {
  if (record(host.encryption)['privateRelay'] === undefined)
    return host.encryption?.loopback === 'encrypted'
      ? { ...host, routes: [], encryptedLoopbackRoutes: host.routes }
      : host;

  const parsed = parseSavedHost(host);
  if (!parsed?.encryption?.privateRelay || parsed.encryption.loopback === 'encrypted') {
    console.warn('saved-host-private-record-preserved');
    return host;
  }
  const { routePreference: _preference, routeOrder: _order, ...rest } = host;
  const lanRoutes = parsed.routes.filter(isLanRoute);
  const {
    routes: _lanRoutes,
    routePreference: _lanPreference,
    ...lanMetadata
  } = record(record(host)['lan']);
  const { routePreference, routeOrder } = parsed;
  const lanPreference = routePreference !== undefined && lanRoutes.includes(routePreference);
  return {
    ...rest,
    routes: parsed.routes.filter((route) => !isLanRoute(route)),
    ...(routeOrder === undefined ? {} : { routeOrder }),
    ...(routePreference === undefined || lanPreference ? {} : { routePreference }),
    ...(lanRoutes.length
      ? {
          lan: { ...lanMetadata, routes: lanRoutes, ...(lanPreference ? { routePreference } : {}) },
        }
      : {}),
  };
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
  return value['protocol'] === 'connect-noise-xk-v1' &&
    typeof value['hostKey'] === 'string' &&
    /^[0-9a-f]{64}$/u.test(value['hostKey']) &&
    typeof value['deviceKey'] === 'string' &&
    /^[0-9a-f]{64}$/u.test(value['deviceKey'])
    ? {
        ...(parsePrivateAdmission(value['privateRelay'])
          ? { privateRelay: parsePrivateAdmission(value['privateRelay'])! }
          : {}),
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
