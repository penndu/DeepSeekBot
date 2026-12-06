import type { FeatureContribution } from './kernel/feature-contribution.js';
import { createBrowserContribution } from './features/browser/contribution.js';
import { createComputerContribution } from './features/computer/contribution.js';
import { createConnectorsContribution } from './features/connectors/contribution.js';
import { createHumansContribution } from './features/humans/contribution.js';
import { createPromptsContribution } from './features/prompts/contribution.js';
import { createCloudContribution } from './features/cloud/contribution.js';
import { createDiagnosticsContribution } from './features/diagnostics/contribution.js';
import { createBotOverridesContribution } from './features/bot-overrides/contribution.js';
import { createHostPreferencesContribution } from './features/host-preferences/contribution.js';
import { createUsageContribution } from './features/usage/contribution.js';
import { createProfileStorageContribution } from './features/profile-storage/contribution.js';
import { createBrowserSessionsContribution } from './features/browser-sessions/contribution.js';
import { createReleaseContribution } from './features/release/contribution.js';
import { createMarketplaceContribution } from './features/marketplace/contribution.js';
import { createAppearanceContribution } from './features/appearance/contribution.js';
import { createAvatarsContribution } from './features/avatars/contribution.js';
import { createSkillsContribution } from './features/skills/contribution.js';
import { createGenuiContribution } from './features/genui/contribution.js';
import type { GenuiToolOptions } from './features/genui/tools.js';
import { createSchedulesContribution } from './features/schedules/contribution.js';
import { createVoiceContribution } from './features/voice/contribution.js';
import { createTakeoverContribution } from './features/takeover/contribution.js';
import { createEnvironmentsContribution } from './features/environments/contribution.js';
import { createMessagingContribution } from './features/messaging/contribution.js';
import { createChannelFilesContribution } from './features/channel-files/contribution.js';
import { createChannelsContribution } from './features/channels/contribution.js';
import { createMemoryContribution } from './features/memory/contribution.js';
import { createWorkspacesContribution } from './features/workspaces/contribution.js';
import { createApprovalsContribution } from './features/approvals/contribution.js';
import { createModelsContribution } from './features/models/contribution.js';
import { createPersonaBotsContribution } from './features/personabots/contribution.js';
import { createActivityContribution } from './features/activity/contribution.js';
import { createTobContribution } from './features/tob/contribution.js';
import { createSessionsContribution } from './features/sessions/contribution.js';
import { createAssignmentsContribution } from './features/assignments/contribution.js';
import { createTeamContribution } from './features/team/contribution.js';
import type { InboxWakeSource } from './kernel/runtime-host.js';
import type { AgentFeatureContext, AssignmentAgentHooks } from './runtime/agent-feature-context.js';

export function createFeatureContributions(options?: {
  genui?: GenuiToolOptions;
  scheduleWakeSource?: InboxWakeSource;
}) {
  return [
    createPersonaBotsContribution(),
    createActivityContribution(),
    createSchedulesContribution(options?.scheduleWakeSource),
    createGenuiContribution(options?.genui),
    createBrowserContribution(),
    createComputerContribution(),
    createConnectorsContribution(),
    createHumansContribution(),
    createPromptsContribution(),
    createCloudContribution(),
    createProfileStorageContribution(),
    createBrowserSessionsContribution(),
    createDiagnosticsContribution(),
    createHostPreferencesContribution(),
    createBotOverridesContribution(),
    createUsageContribution(),
    createChannelsContribution(),
    createAppearanceContribution(),
    createAvatarsContribution(),
    createSkillsContribution(),
    createReleaseContribution(),
    createMarketplaceContribution(),
    createVoiceContribution(),
    createTakeoverContribution(),
    createEnvironmentsContribution(),
    createMessagingContribution(),
    createChannelFilesContribution(),
    createMemoryContribution(),
    createWorkspacesContribution(),
    createApprovalsContribution(),
    createModelsContribution(),
    createTobContribution(),
    createSessionsContribution(),
    createAssignmentsContribution(),
    createTeamContribution(),
  ] as const;
}

export const featureContributions = createFeatureContributions();
type BuiltInFeatures = typeof featureContributions;

type Intersection<T> = (T extends unknown ? (value: T) => void : never) extends (
  value: infer Result,
) => void
  ? Result
  : never;

type HostHooks = Partial<ContributionTable<'host'>>;

type BuiltInTable<Key extends keyof FeatureContribution> = Extract<
  BuiltInFeatures[number],
  Record<Key, object>
>[Key];

export type ContributionTable<Key extends keyof FeatureContribution> = Intersection<
  BuiltInTable<Key>
>;

type BridgeFeature = Extract<
  BuiltInFeatures[number],
  { bridgeMethods: NonNullable<FeatureContribution['bridgeMethods']> }
>;
type RegisteredBridgeContext = Parameters<BridgeFeature['bridgeMethods']>[0];
type InvocationContext<T> = T extends unknown ? Omit<T, 'deps'> : never;
type BridgeInvocation = Intersection<InvocationContext<RegisteredBridgeContext>>;
type BridgeDependencies = Intersection<RegisteredBridgeContext['deps']>;

export type AdditionalFeature = FeatureContribution<
  BridgeInvocation & { deps: BridgeDependencies },
  AgentFeatureContext,
  HostHooks,
  AssignmentAgentHooks
>;

export type RegisteredFeatures = readonly [...BuiltInFeatures, ...AdditionalFeature[]];

export function forEachHostFeature(
  features: RegisteredFeatures,
  visit: (hooks: HostHooks) => void,
) {
  for (const feature of features) {
    if ('host' in feature && feature.host !== undefined) visit(feature.host);
  }
}

export function requireHostFeatureHook<Name extends keyof HostHooks>(
  features: RegisteredFeatures,
  name: Name,
): NonNullable<HostHooks[Name]> {
  const hooks: NonNullable<HostHooks[Name]>[] = [];
  forEachHostFeature(features, (feature) => {
    const hook = feature[name];
    if (hook !== undefined && hook !== null) hooks.push(hook);
  });
  const [hook] = hooks;
  if (hooks.length !== 1 || hook === undefined) {
    throw new Error(`Expected one Host feature hook for ${name}, found ${hooks.length}`);
  }
  return hook;
}

export function mergeFeatureMethods<T extends object>(tables: readonly T[]): Intersection<T> {
  const methods = {};
  for (const table of tables) {
    for (const name of Object.keys(table)) {
      if (Object.hasOwn(methods, name)) throw new Error(`Duplicate feature method: ${name}`);
    }
    Object.assign(methods, table);
  }
  return methods as Intersection<T>;
}

export function contributedRuntimeServices(
  features: RegisteredFeatures,
): ContributionTable<'runtimeServices'> {
  return mergeFeatureMethods(
    features.flatMap<
      BuiltInTable<'runtimeServices'> | NonNullable<AdditionalFeature['runtimeServices']>
    >((feature) =>
      'runtimeServices' in feature && feature.runtimeServices !== undefined
        ? [feature.runtimeServices]
        : [],
    ),
  );
}

export type ContributedBridgeDeps = BridgeDependencies & {
  featureContributions?: RegisteredFeatures;
};

export function contributedBridgeMethods(
  deps: ContributedBridgeDeps,
  invocation: BridgeInvocation,
): Intersection<ReturnType<BridgeFeature['bridgeMethods']>> {
  return mergeFeatureMethods(
    (deps.featureContributions ?? featureContributions).flatMap<
      ReturnType<BridgeFeature['bridgeMethods'] | NonNullable<AdditionalFeature['bridgeMethods']>>
    >((feature) =>
      'bridgeMethods' in feature && feature.bridgeMethods !== undefined
        ? [feature.bridgeMethods({ ...invocation, deps })]
        : [],
    ),
  );
}
