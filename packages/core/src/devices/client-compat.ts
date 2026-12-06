import { compareVersions, isReleaseVersion } from '../release/version.js';

export const APP_VERSION_HEADER = 'x-tobs-app-version';
export const MIN_PHONE_APP_VERSION = '1.6.0';
export const MIN_HOST_VERSION = '1.7.0';

export function belowMinimum(version: string | undefined, minimum: string): boolean {
  return (
    version !== undefined &&
    isReleaseVersion(version) &&
    !version.startsWith('0.') &&
    compareVersions(version, minimum) < 0
  );
}

export const FIRST_PREVIEW_LIST_APP_VERSION = '1.8.1';
const PREVIEW_LIST_PATHS: ReadonlySet<string> = new Set([
  '/botharness-device/api/botharness/channels',
  '/botharness-device/api/botharness/channelListChanges',
]);

function objectOf(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

export function previewListRequestBody(
  path: string,
  body: Buffer,
  appVersion: string | undefined,
): Buffer {
  if (
    !belowMinimum(appVersion, FIRST_PREVIEW_LIST_APP_VERSION) ||
    !PREVIEW_LIST_PATHS.has(path.split('?')[0]!)
  )
    return body;
  let request: Record<string, unknown> | undefined;
  try {
    request = objectOf(JSON.parse(body.toString('utf8')));
  } catch {
    return body;
  }
  const payload = request === undefined ? undefined : objectOf(request['payload'] ?? {});
  const args = payload === undefined ? undefined : objectOf(payload['args'] ?? {});
  if (args === undefined || 'preview' in args) return body;
  return Buffer.from(
    JSON.stringify({ ...request, payload: { ...payload, args: { ...args, preview: true } } }),
  );
}

export function appVersionHeader(input: Record<string, unknown>): Record<string, string> {
  const version = input['appVersion'];
  return typeof version === 'string' && version.length <= 32 && /^[0-9A-Za-z.+-]+$/u.test(version)
    ? { [APP_VERSION_HEADER]: version }
    : {};
}
