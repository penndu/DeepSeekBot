import type { SavedHost } from './hosts';
import { checkRoute, isConnectRoute, isLanRoute } from '@botharness/host-protocol/route';

const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

export function preferredRoutes(
  routes: readonly string[],
  order: readonly string[] = [],
): string[] {
  const priority = (route: string) => (isLanRoute(route) ? 0 : isConnectRoute(route) ? 2 : 1);
  const remaining = new Set(routes);
  const preferred = order.filter((route) => remaining.delete(route));
  return [...preferred, ...[...remaining].sort((a, b) => priority(a) - priority(b))];
}

export function moveRoute(routes: readonly string[], index: number, offset: -1 | 1): string[] {
  const next = [...routes];
  const route = next[index];
  const target = index + offset;
  if (route === undefined || target < 0 || target >= next.length) return next;
  next.splice(index, 1);
  next.splice(target, 0, route);
  return next;
}

export function learnedRoutes(
  host: Pick<SavedHost, 'hostId' | 'routes' | 'encryption' | 'routeOrder'>,
  input: unknown,
): string[] {
  if (host.encryption?.privateRelay) return host.routes;
  const value = record(input);
  if (record(value['host'])['id'] !== host.hostId) return host.routes;
  const identity = record(record(value['connect'])['encryption']);
  if (host.encryption && identity['publicKey'] !== host.encryption.hostKey) return host.routes;
  const advertised = record(value['routes'])['routes'];
  if (!Array.isArray(advertised)) return host.routes;
  const added: string[] = [];
  for (const entry of advertised.slice(0, 32)) {
    const item = record(entry);
    if (item['ready'] !== true || typeof item['url'] !== 'string') continue;
    const checked = checkRoute(item['url']);
    if (!checked.ok) continue;
    const url = new URL(checked.origin);
    if (isLanRoute(checked.origin) || isConnectRoute(checked.origin)) {
      if (!host.encryption) continue;
    } else if (!url.hostname.endsWith('.ts.net')) continue;
    added.push(checked.origin);
  }
  const merged = [...new Set([...added, ...host.routes])];
  if (!host.routeOrder?.length) return preferredRoutes(merged.slice(0, 12));
  const retained = new Set(preferredRoutes(merged, host.routeOrder).slice(0, 12));
  return preferredRoutes(merged.filter((route) => retained.has(route)));
}
