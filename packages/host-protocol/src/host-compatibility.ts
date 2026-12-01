import { compareVersions, isReleaseVersion } from './release-version.js';

export const HOST_COMPATIBILITY_PATH = '/api/botharness/host-compatibility';
export const TOBS_DSH_RANGE = '>=0.2.0-0 <0.2.4-0';
export const TOBS_DSH_RECOVERY_VERSION = '0.2.2-rc.5';

export function readDshCompatibility(value: unknown) {
  if (typeof value !== 'object' || value === null || !('dshVersion' in value)) return;
  const { dshVersion } = value;
  if (typeof dshVersion !== 'string') return;
  const precedence = dshVersion.split('+', 1)[0]!;
  if (!/^[^+]+(?:\+[\dA-Za-z-]+(?:\.[\dA-Za-z-]+)*)?$/u.test(dshVersion)) return;
  if (!isReleaseVersion(precedence)) return;
  return {
    dshVersion,
    supported:
      compareVersions(precedence, '0.2.0-0') >= 0 && compareVersions(precedence, '0.2.4-0') < 0,
  };
}
