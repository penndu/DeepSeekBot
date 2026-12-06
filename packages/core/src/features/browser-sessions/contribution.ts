import type { FeatureContribution } from '../../kernel/feature-contribution.js';
import { createBrowserSessionsMethods, type BrowserSessionsBridgeContext } from './methods.js';
import { browserSessionsRpc } from './rpc.js';

export function createBrowserSessionsContribution() {
  return {
    id: 'browser-sessions',
    bridgeMethods: createBrowserSessionsMethods,
    rpc: browserSessionsRpc,
  } satisfies FeatureContribution<BrowserSessionsBridgeContext>;
}
