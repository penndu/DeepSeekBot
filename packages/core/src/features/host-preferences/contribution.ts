import type { FeatureContribution } from '../../kernel/feature-contribution.js';
import { createHostPreferencesMethods, type HostPreferencesBridgeContext } from './methods.js';
import { hostPreferencesRpc } from './rpc.js';

export function createHostPreferencesContribution() {
  return {
    id: 'host-preferences',
    bridgeMethods: createHostPreferencesMethods,
    rpc: hostPreferencesRpc,
  } satisfies FeatureContribution<HostPreferencesBridgeContext>;
}
