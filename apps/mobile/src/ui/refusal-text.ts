import { MethodRefused } from '@botharness/host-client/client';

import { t as current } from './strings';

const OWNER_ONLY_REFUSALS: ReadonlySet<string> = new Set([
  'permission-required',
  'owner-required',
  'forbidden',
]);

export function ownerOnlyRefusal(error: unknown): boolean {
  if (!(error instanceof MethodRefused)) return false;
  if (OWNER_ONLY_REFUSALS.has(error.code)) return true;
  return error.code === 'remote-access/denied' && deniedReason(error) === 'no-allow';
}

function deniedReason(error: MethodRefused): string | undefined {
  const details = error.details;
  if (typeof details === 'object' && details !== null && 'reason' in details)
    return typeof details.reason === 'string' ? details.reason : undefined;
  return /access denied \(([a-z-]+)\)/u.exec(error.message)?.[1];
}

export function errorText(error: unknown): string {
  if (ownerOnlyRefusal(error)) return current.ownerOnly.change;
  return error instanceof Error ? error.message : String(error);
}
