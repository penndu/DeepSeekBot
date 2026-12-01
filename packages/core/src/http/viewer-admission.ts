import type { Context } from '@deepseek-ai/cordis';
import type { IncomingHttpHeaders } from 'node:http';
import { isAuthenticatedOwner } from '../bridge/owner-compat.js';

export type ViewerAdmission = (headers: Headers | IncomingHttpHeaders) => number | undefined;

function rejectionStatus(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 400 && value <= 599
    ? value
    : 503;
}

export function createViewerAdmission(connection: unknown): ViewerAdmission {
  return (headers) => {
    try {
      if (connection === null || typeof connection !== 'object') return 503;
      if ('requestRejection' in connection && typeof connection.requestRejection === 'function') {
        const rejection: unknown = connection.requestRejection({ headers });
        return rejection === undefined ? undefined : rejectionStatus(rejection);
      }
      if ('admit' in connection && typeof connection.admit === 'function') {
        const admission: unknown = connection.admit({ headers });
        if (admission === null || typeof admission !== 'object') return 503;
        if ('rejection' in admission) return rejectionStatus(admission.rejection);
        if ('peer' in admission) {
          return isAuthenticatedOwner(admission.peer, connection) ? undefined : 403;
        }
      }
    } catch {
      return 503;
    }
    return 503;
  };
}

export function injectViewerAdmission(
  ctx: Context,
  mount: (scope: Context, rejection: ViewerAdmission) => void | (() => void),
): void {
  const register = (scope: Context) => mount(scope, createViewerAdmission(scope.get('connection')));
  ctx.inject(['connection', 'webServer'], (scope) => {
    const authentication = 'connection.authentication';
    if (scope.get(authentication) === undefined) return register(scope);
    scope.inject(['connection', 'webServer', authentication], register);
  });
}
