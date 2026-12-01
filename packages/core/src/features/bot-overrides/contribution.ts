import type { FeatureContribution } from '../../kernel/feature-contribution.js';
import { createBotOverridesMethods, type BotOverridesBridgeContext } from './methods.js';
import { botOverridesRpc } from './rpc.js';

export function createBotOverridesContribution() {
  return {
    id: 'bot-overrides',
    bridgeMethods: createBotOverridesMethods,
    rpc: botOverridesRpc,
  } satisfies FeatureContribution<BotOverridesBridgeContext>;
}
