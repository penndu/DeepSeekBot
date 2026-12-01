export const BROWSER_APPROVAL_TARGETS = [
  'local',
  'container',
  'extension',
  'daily-control',
  'profile-control',
] as const;
export type BrowserApprovalTarget = (typeof BROWSER_APPROVAL_TARGETS)[number];

export interface BrowserApprovalAddress {
  scheme: 'http' | 'https';
  host: string;
  registrable?: string;
  unicode?: string;
  port?: string;
  credentials?: true;
  rest: string;
  cut?: true;
}

export interface BrowserApproval {
  target: BrowserApprovalTarget;
  profile?: string;
  address?: BrowserApprovalAddress;
}

const ADDRESS_KEYS: ReadonlySet<string> = new Set([
  'scheme',
  'host',
  'registrable',
  'unicode',
  'port',
  'credentials',
  'rest',
  'cut',
]);

const row = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;

const PROFILE = 64;
const HOST = /^(?:[a-z0-9_-]+(?:\.[a-z0-9_-]+)*\.?|\[[0-9a-f:.]+\])$/u;
const PRINTED = /^[!-~]*$/u;
const optional = (value: unknown, test: (value: string) => boolean): boolean =>
  value === undefined || (typeof value === 'string' && test(value));

export function browserAddressValid(value: unknown): value is BrowserApprovalAddress {
  const address = row(value);
  if (address === undefined || !Object.keys(address).every((key) => ADDRESS_KEYS.has(key)))
    return false;
  const { scheme, host, registrable, rest } = address;
  return (
    (scheme === 'https' || scheme === 'http') &&
    typeof host === 'string' &&
    host.length <= 255 &&
    HOST.test(host) &&
    optional(registrable, (name) => host === name || host.endsWith(`.${name}`)) &&
    optional(address['unicode'], (name) => name !== '' && name !== host) &&
    optional(address['port'], (port) => /^\d{1,5}$/u.test(port)) &&
    (address['credentials'] === undefined || address['credentials'] === true) &&
    (address['cut'] === undefined || address['cut'] === true) &&
    typeof rest === 'string' &&
    PRINTED.test(rest)
  );
}

export function parseBrowserApproval(value: unknown): BrowserApproval | undefined {
  const given = row(value);
  const target = BROWSER_APPROVAL_TARGETS.find((name) => name === given?.['target']);
  const profile = given?.['profile'];
  const address = given?.['address'];
  if (given === undefined || target === undefined) return undefined;
  if (profile !== undefined && (typeof profile !== 'string' || profile.length > PROFILE))
    return undefined;
  return {
    target,
    ...(profile === undefined ? {} : { profile }),
    ...(browserAddressValid(address) ? { address } : {}),
  };
}
