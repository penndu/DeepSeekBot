import {
  parsePrivateAdmission,
  type HostEncryption,
} from '@botharness/host-protocol/host-encryption';
import { hasPrivateOrigin } from '@botharness/host-protocol/route';
import { parseAccountOwner } from '../../src/account-owner';
import type { SavedHost } from '../../src/hosts';
import { parseHostMemberIdentity } from '../../src/member-identity';

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}

export function parseSavedHost(input: unknown): SavedHost | undefined {
  const value = record(input);
  if (
    value['relationshipId'] !== undefined &&
    (typeof value['relationshipId'] !== 'string' ||
      !/^[A-Za-z0-9_-]{32}$/u.test(value['relationshipId']))
  )
    return undefined;
  if (value['routePreference'] !== undefined && typeof value['routePreference'] !== 'string')
    return undefined;
  const order = value['routeOrder'];
  const routeOrder =
    Array.isArray(order) && order.every((route): route is string => typeof route === 'string')
      ? [...new Set(order)]
      : undefined;
  const member = parseHostMemberIdentity(value['member']);
  if (value['member'] !== undefined && !member) return undefined;
  if (
    typeof value['credential'] === 'string' &&
    value['credential'].startsWith('member.') &&
    !member
  )
    return undefined;
  const privateRelay = parsePrivateAdmission(record(value['encryption'])['privateRelay']);
  if (record(value['encryption'])['privateRelay'] !== undefined && !privateRelay) return;
  if (
    privateRelay &&
    (!Array.isArray(value['routes']) ||
      value['routes'].length === 0 ||
      value['routes'].length > 2 ||
      new Set(value['routes']).size !== value['routes'].length ||
      !value['routes'].every(
        (route) => typeof route === 'string' && hasPrivateOrigin(privateRelay, route),
      ))
  )
    return;
  const encryptedRoutes = value['encryptedLoopbackRoutes'];
  if (
    encryptedRoutes !== undefined &&
    (record(value['encryption'])['loopback'] !== 'encrypted' ||
      !Array.isArray(value['routes']) ||
      value['routes'].length !== 0 ||
      !Array.isArray(encryptedRoutes) ||
      encryptedRoutes.length !== 1 ||
      typeof encryptedRoutes[0] !== 'string' ||
      !/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/u.test(encryptedRoutes[0]))
  )
    return undefined;
  if (
    (record(value['encryption'])['loopback'] === 'encrypted' ||
      record(value['encryption'])['required'] === true) &&
    parseEncryption(value['encryption']) === undefined
  )
    return undefined;
  return typeof value['hostId'] === 'string' &&
    typeof value['hostName'] === 'string' &&
    Array.isArray(value['routes']) &&
    value['routes'].every((route) => typeof route === 'string') &&
    typeof value['deviceId'] === 'string' &&
    typeof value['credential'] === 'string'
    ? {
        ...(typeof value['relationshipId'] === 'string'
          ? { relationshipId: value['relationshipId'] }
          : {}),
        ...(routeOrder === undefined ? {} : { routeOrder }),
        ...(typeof value['routePreference'] === 'string'
          ? { routePreference: value['routePreference'] }
          : {}),
        ...(parseAccountOwner(value['accountOwner']) === undefined
          ? {}
          : { accountOwner: parseAccountOwner(value['accountOwner'])! }),
        ...(typeof value['connectHost'] === 'string' &&
        /^h[a-z2-7]{12}$/u.test(value['connectHost'])
          ? { connectHost: value['connectHost'] }
          : {}),
        ...(parseEncryption(value['encryption']) === undefined
          ? {}
          : { encryption: parseEncryption(value['encryption'])! }),
        ...(member ? { member } : {}),
        hostId: value['hostId'],
        hostName: value['hostName'],
        routes: (encryptedRoutes ?? value['routes']) as string[],
        deviceId: value['deviceId'],
        credential: value['credential'],
      }
    : undefined;
}

export function serializeSavedHost(host: SavedHost) {
  return host.encryption?.loopback === 'encrypted'
    ? { ...host, routes: [], encryptedLoopbackRoutes: host.routes }
    : host;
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
