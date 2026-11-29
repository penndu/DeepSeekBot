import { expect, it } from 'vitest';
import { routeFailure, routeFailureOfMessage } from '../src/route-failure';

it.each([
  ['socket-timeout', 'timeout'],
  ['channel-timeout', 'timeout'],
  ['channel-admission-timeout', 'timeout'],
  ['socket-refused', 'refused'],
  ['socket-dns', 'host-not-found'],
  ['socket-tls', 'tls'],
  ['socket-offline', 'offline'],
  ['socket-reset', 'dropped'],
  ['channel-disconnected', 'dropped'],
  ['http-503', 'host-error'],
  ['lan-unreachable:sockettimeoutexception', 'timeout'],
  ['lan-unreachable:connectexception', 'refused'],
  ['lan-unreachable:noroutetohostexception', 'no-route'],
  ['nsurl-1001', 'timeout'],
  ['nsurl-1202', 'tls'],
  ['posix111', 'refused'],
] as const)('maps the probe cause %s to %s', (cause, reason) => {
  expect(routeFailure(cause)).toBe(reason);
});

it.each([
  'socket-error',
  'lan-unreachable',
  'lan-unreachable:ioexception',
  'unknown',
  '',
  'constructor',
  'tostring',
])('keeps no reason for the unexplained cause %j', (cause) => {
  expect(routeFailure(cause)).toBeUndefined();
});

it.each([
  ['Network request failed', undefined],
  ['private-relay-computer-offline', 'computer-offline'],
  ['private-relay-channel-limit', undefined],
  ['constructor', undefined],
  ['channel-timeout', 'timeout'],
  ['java.net.SocketTimeoutException: timeout', 'timeout'],
  ['Expected HTTP 101 response but was 503', 'host-error'],
  ['The operation couldn’t be completed. (NSURLErrorDomain error -1004.)', 'refused'],
] as const)('reads the reason from the native message %j', (message, reason) => {
  expect(routeFailureOfMessage(message)).toBe(reason);
});
