import { reasonCode } from './pairing-detail';

export const ROUTE_FAILURES = [
  'timeout',
  'refused',
  'no-route',
  'host-not-found',
  'tls',
  'offline',
  'computer-offline',
  'dropped',
  'host-error',
] as const;

export type RouteFailure = (typeof ROUTE_FAILURES)[number];

const CAUSES: Readonly<Record<string, RouteFailure>> = {
  'socket-timeout': 'timeout',
  'channel-timeout': 'timeout',
  'channel-admission-timeout': 'timeout',
  'offer-timeout': 'timeout',
  'socket-refused': 'refused',
  'channel-refused': 'refused',
  'socket-dns': 'host-not-found',
  'socket-tls': 'tls',
  'certificate-untrusted': 'tls',
  'socket-offline': 'offline',
  'socket-reset': 'dropped',
  'channel-closed': 'dropped',
  'channel-disconnected': 'dropped',
  'invalid-response': 'host-error',
  'private-relay-computer-offline': 'computer-offline',
  'private-relay-admission-refused': 'refused',
  sockettimeoutexception: 'timeout',
  interruptedioexception: 'timeout',
  connectexception: 'refused',
  noroutetohostexception: 'no-route',
  unknownhostexception: 'host-not-found',
  sslhandshakeexception: 'tls',
  sslexception: 'tls',
  eofexception: 'dropped',
  socketexception: 'dropped',
  'nsurl-1001': 'timeout',
  'nsurl-1003': 'host-not-found',
  'nsurl-1004': 'refused',
  'nsurl-1005': 'dropped',
  'nsurl-1009': 'offline',
  posix60: 'timeout',
  posix61: 'refused',
  posix65: 'no-route',
  posix111: 'refused',
  posix113: 'no-route',
};

export function routeFailure(cause: string): RouteFailure | undefined {
  const [head = '', tail] = cause.split(':', 2);
  const code = head === 'lan-unreachable' && tail !== undefined ? tail : head;
  if (/^http-[1-5]\d\d$/u.test(code)) return 'host-error';
  if (/^nsurl-12\d\d$/u.test(code)) return 'tls';
  return Object.hasOwn(CAUSES, code) ? CAUSES[code] : undefined;
}

const CODE = /^[a-z][a-z0-9-]{0,63}(?::[a-z0-9-]{1,63})?$/u;

export function routeFailureOfMessage(message: string): RouteFailure | undefined {
  return CODE.test(message) ? routeFailure(message) : routeFailure(reasonCode(message));
}
