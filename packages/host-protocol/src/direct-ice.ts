export const PUBLIC_DIRECT_STUN = [
  'stun:stun.cloudflare.com:3478',
  'stun:stun.l.google.com:19302',
] as const;

export type DirectIceConfig =
  | { kind: 'disabled' }
  | { kind: 'enabled'; stunServers: readonly string[] };

export const DEFAULT_PRIVATE_ICE: DirectIceConfig = { kind: 'enabled', stunServers: [] };

function isStunUrl(value: unknown): value is string {
  if (typeof value !== 'string' || !value.startsWith('stun:') || value.length > 255) return false;
  const match = /^stun:(?:[\w.-]+|\[[\da-f:]+\])(?::(\d{1,5}))?$/iu.exec(value);
  if (!match || (match[1] !== undefined && Number(match[1]) === 0)) return false;
  try {
    return new URL(`http://${value.slice(5)}`).hostname.length > 0;
  } catch {
    return false;
  }
}

export function parseDirectIceConfig(value: unknown): DirectIceConfig | undefined {
  if (!value || typeof value !== 'object' || !('kind' in value)) return;
  if (value.kind === 'disabled') return { kind: 'disabled' };
  if (
    value.kind === 'enabled' &&
    'stunServers' in value &&
    Array.isArray(value.stunServers) &&
    value.stunServers.length <= 8 &&
    value.stunServers.every(isStunUrl)
  )
    return { kind: 'enabled', stunServers: [...new Set(value.stunServers)] };
}
