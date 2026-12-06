import type { BrowserSessionRevokeResult } from '../../browser-sessions/revoke.js';
import { unwrapAsync } from '../../kernel/rpc-result.js';
import type { BrowserSessionsMethods } from './methods.js';

export const browserSessionsRpc = {
  browserSessionsRevoke(confirm: boolean): Promise<{ revoked: BrowserSessionRevokeResult }> {
    return unwrapAsync(this.methods.browserSessionsRevoke({ confirm }));
  },
} satisfies ThisType<{ methods: BrowserSessionsMethods }>;
