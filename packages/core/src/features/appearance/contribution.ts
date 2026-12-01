import type { HumanContext } from '../../humans/context.js';
import type { TeamService } from '../../team/service.js';
import type { FeatureContribution } from '../../kernel/feature-contribution.js';
import { createBotModeBridgeMethods, type BotModesDeps } from './methods.js';
import { mountCompanionRoute, mountDesktopRoutes } from './plugin.js';
import { appearanceStreams, botModeRpc } from './rpc.js';

export interface AppearanceBridgeContext {
  human: HumanContext;
  isHostOwner(): boolean;
  deps: {
    team?: TeamService;
    botModes?: BotModesDeps;
    registry: Parameters<typeof createBotModeBridgeMethods>[0]['registry'];
  };
  globalRegistry: NonNullable<Parameters<typeof createBotModeBridgeMethods>[0]['everyone']>;
}

export interface AppearanceHostHooks {
  beforeVoiceRoutes(...args: Parameters<typeof mountDesktopRoutes>): void;
  afterLiveRoute(...args: Parameters<typeof mountCompanionRoute>): void;
}

export function createAppearanceContribution() {
  return {
    id: 'appearance',
    bridgeMethods: ({ deps, globalRegistry, human, isHostOwner }) =>
      createBotModeBridgeMethods({
        modes: deps.botModes,
        registry: deps.registry,
        everyone: globalRegistry,
        canNameBot: (slug) => isHostOwner() || deps.team?.bots.canReach(human, slug) === true,
      }),
    rpc: botModeRpc,
    streams: appearanceStreams,
    host: { beforeVoiceRoutes: mountDesktopRoutes, afterLiveRoute: mountCompanionRoute },
  } satisfies FeatureContribution<AppearanceBridgeContext, never, AppearanceHostHooks>;
}
