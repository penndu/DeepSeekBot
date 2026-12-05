import { randomBytes } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { DirectIceRoute } from './direct-ice.js';

export const DEVICE_ROUTE_HEADER = 'x-botharness-device-route';
export const DEVICE_NOISE_PEER_HEADER = 'x-botharness-device-noise-peer';
export const DEVICE_ICE_ROUTE_HEADER = 'x-botharness-device-ice-route';
const connectTag = randomBytes(32).toString('base64url');
const managedTlsTag = randomBytes(32).toString('base64url');
const noisePeerTag = randomBytes(32).toString('base64url');
const addressRouteTag = randomBytes(32).toString('base64url');
const LOOPBACK = ['127.0.0.1', '::ffff:127.0.0.1', '::1'];
export interface DeviceIceRouteBinding {
  readonly kind: Exclude<DirectIceRoute, 'connect'>;
  readonly headers: Readonly<Record<string, string>>;
  readonly signal: AbortSignal;
}

const iceRouteTags = new Map<string, DeviceIceRouteBinding>();

export function createDeviceIceRouteRun(kind: DeviceIceRouteBinding['kind']) {
  const tag = randomBytes(32).toString('base64url');
  const lifetime = new AbortController();
  const binding: DeviceIceRouteBinding = {
    kind,
    headers: { [DEVICE_ICE_ROUTE_HEADER]: tag },
    signal: lifetime.signal,
  };
  iceRouteTags.set(tag, binding);
  return {
    binding,
    close() {
      iceRouteTags.delete(tag);
      lifetime.abort();
    },
  };
}

export function deviceIceRoute(
  request: IncomingMessage,
): DeviceIceRouteBinding | 'connect' | 'invalid' | undefined {
  if (isConnectRequest(request)) return 'connect';
  const tag = request.headers[DEVICE_ICE_ROUTE_HEADER];
  if (tag === undefined) return;
  if (typeof tag === 'string' && LOOPBACK.includes(request.socket.remoteAddress ?? ''))
    return iceRouteTags.get(tag) ?? 'invalid';
  return 'invalid';
}

export const ADDRESS_ROUTE_SOURCE = 'private-route:address';

export function addressRouteHeader(): string {
  return `${DEVICE_ROUTE_HEADER}: ${addressRouteTag}`;
}

export function isAddressRouteRequest(request: IncomingMessage): boolean {
  return (
    LOOPBACK.includes(request.socket.remoteAddress ?? '') &&
    request.headers[DEVICE_ROUTE_HEADER] === addressRouteTag
  );
}

export function noisePeerHeaders(publicKey: string): Record<string, string> {
  return { [DEVICE_NOISE_PEER_HEADER]: `${noisePeerTag}.${publicKey}` };
}

export function noisePeerKey(request: IncomingMessage): string | undefined {
  if (!LOOPBACK.includes(request.socket.remoteAddress ?? '')) return;
  const header = request.headers[DEVICE_NOISE_PEER_HEADER];
  if (typeof header !== 'string') return;
  const [tag, publicKey, extra] = header.split('.');
  if (tag === noisePeerTag && extra === undefined && publicKey && /^[a-f0-9]{64}$/u.test(publicKey))
    return publicKey;
}

export function stampConnectRoute(request: IncomingMessage): void {
  stampRoute(request, connectTag);
}

export function stampManagedTlsRoute(request: IncomingMessage): void {
  stampRoute(request, managedTlsTag);
}

function stampRoute(request: IncomingMessage, tag: string): void {
  request.headers[DEVICE_ROUTE_HEADER] = tag;
  const headers: string[] = [];
  for (let index = 0; index < request.rawHeaders.length; index += 2) {
    if (request.rawHeaders[index]?.toLowerCase() === DEVICE_ROUTE_HEADER) continue;
    headers.push(request.rawHeaders[index]!, request.rawHeaders[index + 1]!);
  }
  headers.push(DEVICE_ROUTE_HEADER, tag);
  request.rawHeaders = headers;
}

export function isConnectRequest(request: Pick<IncomingMessage, 'headers'>): boolean {
  return request.headers[DEVICE_ROUTE_HEADER] === connectTag;
}

export function isManagedTlsRoute(request: Pick<IncomingMessage, 'headers'>): boolean {
  return request.headers[DEVICE_ROUTE_HEADER] === managedTlsTag;
}

export function isManagedTlsRequest(request: Pick<IncomingMessage, 'headers'>): boolean {
  return isManagedTlsRoute(request) && request.headers['x-forwarded-proto'] === 'https';
}

export function forwardDeviceRoute(request: IncomingMessage): Record<string, string> {
  if (isConnectRequest(request)) return { [DEVICE_ROUTE_HEADER]: connectTag };
  return isManagedTlsRequest(request) ? { [DEVICE_ROUTE_HEADER]: managedTlsTag } : {};
}
