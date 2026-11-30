import {
  APP_VERSION_HEADER,
  MIN_HOST_VERSION,
  belowMinimum,
} from '../../core/src/devices/client-compat';
import type { HostCompatibility } from './client-contract';
import { hostLacksMethod, MethodRefused } from './client-errors';
import { record } from './client-wire';

export { APP_VERSION_HEADER };

export function createCompatibilityProbe(options: {
  appVersion: string | undefined;
  ping(): Promise<unknown>;
  fallback(): Promise<unknown>;
  isCurrent(): () => boolean;
  update(compatibility: HostCompatibility): void;
}) {
  let pingAvailable = true;
  const read = async (): Promise<unknown> => {
    const current = options.isCurrent();
    try {
      const answer = record(await options.ping());
      if (!current()) return undefined;
      const version = typeof answer['version'] === 'string' ? answer['version'] : undefined;
      const minAppVersion = answer['minAppVersion'];
      options.update({
        ...(version === undefined ? {} : { hostVersion: version }),
        ...(version !== undefined && belowMinimum(version, MIN_HOST_VERSION)
          ? { update: 'host' }
          : typeof minAppVersion === 'string' && belowMinimum(options.appVersion, minAppVersion)
            ? { update: 'app' }
            : {}),
      });
      return answer;
    } catch (error) {
      if (
        !hostLacksMethod(error) &&
        !(error instanceof MethodRefused && error.code === 'gateway/method-not-found')
      )
        throw error;
      if (!current()) return undefined;
      pingAvailable = false;
      options.update({ update: 'host' });
      return undefined;
    }
  };
  return {
    reset() {
      pingAvailable = true;
      options.update({});
      void read().catch(() => undefined);
    },
    async probe() {
      if (pingAvailable) {
        const answer = await read();
        if (pingAvailable) return answer;
      }
      return options.fallback();
    },
  };
}
