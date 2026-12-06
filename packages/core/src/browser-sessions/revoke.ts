import { join } from 'node:path';
import { credentialKey, type CredentialProvider } from '@deepseek-ai/dsh-credentials';

export const BROWSER_SESSION_RECORD = credentialKey('client-connection', 'browser-session');

export type BrowserSessionRevokeStatus = 'restarting' | 'restart-required';

export interface BrowserSessionRevokeResult {
  status: BrowserSessionRevokeStatus;
  record: 'removed' | 'absent';
  audited: boolean;
  signIn: { launchUrlFile: string };
}

export type BrowserSessionRevokeErrorCode =
  | 'browser-sessions-revoke-pending'
  | 'credentials-unavailable'
  | 'credentials-read-only'
  | 'credentials-write-failed';

export class BrowserSessionRevokeError extends Error {
  constructor(
    readonly code: BrowserSessionRevokeErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'BrowserSessionRevokeError';
  }
}

export interface BrowserSessionRevokeDependencies {
  dshHome: string;
  credentials(): Pick<CredentialProvider, 'describeRecord' | 'deleteRecord'> | undefined;
  restarter(): { restart(): void } | undefined;
  audit(entry: { humanId: string; record: 'removed' | 'absent'; restart: boolean }): void;
  log(message: string): void;
}

export interface BrowserSessionRevoke {
  revoke(humanId: string): Promise<BrowserSessionRevokeResult>;
}

export function launchUrlFile(dshHome: string): string {
  return join(dshHome, 'botharness', 'launch-url');
}

export function createBrowserSessionRevoke(
  deps: BrowserSessionRevokeDependencies,
): BrowserSessionRevoke {
  let running = false;
  let accepted = false;
  return {
    async revoke(humanId) {
      if (running || accepted)
        throw new BrowserSessionRevokeError(
          'browser-sessions-revoke-pending',
          'Browser sign-ins are already being revoked; wait for the Host to restart',
        );
      running = true;
      try {
        const credentials = deps.credentials();
        if (credentials === undefined)
          throw new BrowserSessionRevokeError(
            'credentials-unavailable',
            'The Host credential store is not available',
          );
        const before = await credentials.describeRecord(BROWSER_SESSION_RECORD);
        if (before.configured && !before.writable)
          throw new BrowserSessionRevokeError(
            'credentials-read-only',
            'The Host credential store is read-only',
          );
        if (before.configured) {
          await credentials.deleteRecord(BROWSER_SESSION_RECORD);
          if ((await credentials.describeRecord(BROWSER_SESSION_RECORD)).configured)
            throw new BrowserSessionRevokeError(
              'credentials-write-failed',
              'The browser sign-in key could not be removed',
            );
        }
        accepted = true;
        const record = before.configured ? 'removed' : 'absent';
        const restarter = deps.restarter();
        let audited = true;
        try {
          deps.audit({ humanId, record, restart: restarter !== undefined });
        } catch {
          audited = false;
        }
        deps.log(
          `browser-sessions phase=revoked initiator=human record=${record} restart=${restarter === undefined ? 'required' : 'requested'} audited=${String(audited)}`,
        );
        const signIn = { launchUrlFile: launchUrlFile(deps.dshHome) };
        if (restarter === undefined) return { status: 'restart-required', record, audited, signIn };
        restarter.restart();
        return { status: 'restarting', record, audited, signIn };
      } finally {
        running = false;
      }
    },
  };
}
