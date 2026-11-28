import {
  HOST_COMPATIBILITY_PATH,
  readDshCompatibility,
} from '@botharness/host-protocol/host-compatibility';
import { readTobsVersion } from '../../../core/src/diagnostics/connection-analysis.js';

export type RosterHostFailure =
  | { code: 'unsupported-dsh-version'; dshVersion: string }
  | { code: 'plugin-not-loaded'; dshVersion: string | undefined };

export type LocalHostCompatibility = NonNullable<ReturnType<typeof readDshCompatibility>>;

let lastVersions: { dsh?: string; tobs?: string } = {};

export function localHostVersions() {
  return lastVersions;
}

export async function readLocalHostCompatibility(signal: AbortSignal) {
  if (typeof window === 'undefined') return;
  try {
    const response = await fetch(`.${HOST_COMPATIBILITY_PATH}`, {
      credentials: 'same-origin',
      signal: AbortSignal.any([signal, AbortSignal.timeout(1500)]),
    });
    if (!response.ok) return;
    const body: unknown = await response.json();
    if (signal.aborted) return;
    const compatibility = readDshCompatibility(body);
    const tobs = readTobsVersion(body);
    lastVersions = {
      ...lastVersions,
      ...(compatibility === undefined ? {} : { dsh: compatibility.dshVersion }),
      ...(tobs === undefined ? {} : { tobs }),
    };
    return compatibility;
  } catch {
    return undefined;
  }
}

export function missingRosterRoute(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.message === 'transport failure for /api/botharness/list: HTTP 404' ||
      error.message === 'transport failure for /api/botharness/channels: HTTP 404')
  );
}
