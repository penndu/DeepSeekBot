import type { ReleaseRuntime } from '@botharness/host-protocol/node/dsh-runtime';

export {
  nativeReleaseRuntime,
  type ReleaseRuntime,
} from '@botharness/host-protocol/node/dsh-runtime';

export type ReleaseCompatibility =
  | { status: 'compatible'; dshVersion: string }
  | {
      status: 'incompatible';
      dshVersion: string;
      package: string;
      requirements: Record<string, string>;
    }
  | {
      status: 'unknown';
      reason: 'runtime-unavailable' | 'metadata-unavailable';
      dshVersion?: string;
    };

export function releaseMetadata(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

export function evaluateReleaseManifest(
  runtime: ReleaseRuntime,
  value: unknown,
  name: string,
  version: string,
): ReleaseCompatibility {
  const metadata = releaseMetadata(value);
  if (
    metadata?.['name'] !== name ||
    metadata['version'] !== version ||
    metadata['deprecated'] !== undefined
  )
    return { status: 'unknown', reason: 'metadata-unavailable', dshVersion: runtime.version };
  try {
    const mismatch = runtime.evaluate(metadata, {}, runtime.version);
    return mismatch === undefined
      ? { status: 'compatible', dshVersion: runtime.version }
      : {
          status: 'incompatible',
          dshVersion: runtime.version,
          package: name,
          requirements: mismatch.requirements,
        };
  } catch {
    return { status: 'unknown', reason: 'metadata-unavailable', dshVersion: runtime.version };
  }
}
