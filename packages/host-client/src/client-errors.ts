import { networkDiagnosticReason } from '@botharness/host-protocol/connection-diagnostic';
import {
  routeFailure,
  routeFailureOfMessage,
  type RouteFailure,
} from '@botharness/host-protocol/route-failure';
import type { RouteCheck } from './client-contract';
import { HOST_KEY_REJECTIONS } from './encrypted-carrier';
import { record } from './client-wire';

export type DeviceRefusal =
  | 'device-revoked'
  | 'device-unknown'
  | 'device-credential-missing'
  | 'host-key-changed'
  | 'sign-in-required'
  | 'member-suspended';

export const REFUSALS: Record<DeviceRefusal, string> = {
  'device-revoked': 'This phone was removed from the paired devices on your computer.',
  'device-unknown': 'Your computer no longer knows this phone.',
  'device-credential-missing': 'This phone has no pairing for your computer.',
  'host-key-changed': 'This computer no longer accepts this pairing. Remove it, then pair again.',
  'sign-in-required': 'Your password changed or you were signed out. Sign in again.',
  'member-suspended': 'Your account on this Host was deactivated.',
};

export class CredentialRefused extends Error {
  constructor(readonly code: DeviceRefusal) {
    super(REFUSALS[code]);
  }
}

export function deviceRefusal(error: unknown): DeviceRefusal | undefined {
  return error instanceof CredentialRefused ? error.code : undefined;
}

export function refusalOf(text: string): DeviceRefusal | undefined {
  try {
    const code = record(JSON.parse(text))['code'];
    if (code === 'credentials-invalid') return 'sign-in-required';
    return typeof code === 'string' && code in REFUSALS ? (code as DeviceRefusal) : undefined;
  } catch {
    return undefined;
  }
}

export class Unreachable extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly reason?: RouteFailure,
    cause?: unknown,
  ) {
    super(message, cause === undefined ? undefined : { cause });
  }
}

export function routeFailureOf(error: unknown): RouteFailure | undefined {
  if (error instanceof Unreachable)
    return error.reason ?? (error.status === undefined ? undefined : 'host-error');
  if (error instanceof CredentialRefused || error instanceof MethodRefused) return undefined;
  const own = error instanceof Error ? routeFailureOfMessage(error.message) : undefined;
  return own ?? routeFailure(networkDiagnosticReason(error));
}

export function hostLacksMethod(error: unknown): boolean {
  return error instanceof Unreachable && error.status === 404;
}

export class MethodRefused extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export function olderHostArgs(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error as Error & { code?: unknown }).code === 'gateway/arguments-invalid'
  );
}

export function hostKeyRejected(error: unknown): error is MethodRefused {
  return error instanceof MethodRefused && HOST_KEY_REJECTIONS.has(error.code);
}

export function unreachableRouteCheck(error: unknown): RouteCheck {
  const reason = routeFailureOf(error);
  return reason === undefined ? { status: 'unreachable' } : { status: 'unreachable', reason };
}

export function failedRouteCheck(error: unknown): RouteCheck {
  return error instanceof CredentialRefused ? { status: 'refused' } : unreachableRouteCheck(error);
}
