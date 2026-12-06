import {
  BrowserSessionRevokeError,
  type BrowserSessionRevoke,
  type BrowserSessionRevokeResult,
} from '../../browser-sessions/revoke.js';
import type { HumanContext } from '../../humans/context.js';
import { asObject, invalidInput, type BridgeResult } from '../../kernel/method-utils.js';

export interface BrowserSessionsBridgeDeps {
  browserSessions?: BrowserSessionRevoke;
}

export interface BrowserSessionsBridgeContext {
  deps: BrowserSessionsBridgeDeps;
  human: HumanContext;
  isHostOwner(): boolean;
}

export type BrowserSessionsMethods = {
  browserSessionsRevoke(
    payload: unknown,
  ): Promise<BridgeResult<{ revoked: BrowserSessionRevokeResult }>>;
};

export function createBrowserSessionsMethods({
  deps,
  human,
  isHostOwner,
}: BrowserSessionsBridgeContext): BrowserSessionsMethods {
  return {
    async browserSessionsRevoke(payload) {
      if (human.caller === 'bot' || !isHostOwner())
        return {
          ok: false,
          error: {
            code: 'permission-required',
            message: 'Only the Host Owner can sign out every browser',
            details: { permission: 'owner' },
          },
        };
      if (asObject(payload)['confirm'] !== true)
        return invalidInput('Signing out every browser needs an explicit confirmation');
      if (deps.browserSessions === undefined)
        return {
          ok: false,
          error: {
            code: 'credentials-unavailable',
            message: 'The Host credential store is not available',
          },
        };
      try {
        return { ok: true, value: { revoked: await deps.browserSessions.revoke(human.humanId) } };
      } catch (error) {
        if (error instanceof BrowserSessionRevokeError)
          return { ok: false, error: { code: error.code, message: error.message } };
        return {
          ok: false,
          error: {
            code: 'browser-sessions-revoke-failed',
            message: 'Browser sign-ins could not be revoked',
          },
        };
      }
    },
  };
}
