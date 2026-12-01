import type { HostPreferenceSettings } from '../features/host-preferences/methods.js';
import type { WorkspaceLooks } from '../workspaces/workspace-looks.js';
import { createBotDetails } from '../features/personabots/bot-details.js';
import { createMessagingCall } from '../features/messaging/methods.js';
import type { IdleCompactionDeps, SessionEngineQuota } from '../features/sessions/methods.js';
import { createModelRoutingHelpers } from '../features/models/routing.js';
import { contributedBridgeMethods, type ContributedBridgeDeps } from '../feature-contributions.js';
import { invalidInput } from '../kernel/method-utils.js';
import type { NativeSessions } from '../features/sessions/host-sessions.js';
import type { ChannelsSendAdapterMethods } from '../features/channels/send-methods.js';
import type { OrchestratorRunner } from '@botharness/host-protocol/wire';
import { TeamError } from '../team-policy/error.js';
import { guardHumanBridge } from '../features/team/bridge-access.js';
import { botOwner } from '../team-policy/bot-access.js';
import { privateBotRegistry } from '../features/team/private-bot-registry.js';
import { privateBotCreations } from '../bots/creation.js';
import { createHash } from 'node:crypto';
import type { TeamService } from '../team/service.js';
import { OWNER_HUMAN_CONTEXT, type HumanContext, type HumanId } from '../humans/context.js';
import type { BotContact } from '../runtime/bot-contact-discovery.js';
import { createBotImports, type BotImportsService } from '../bots/imports.js';
import type { BotContextWindow } from '../runtime/context-window.js';
import { type CloudWork } from '../cloud/work.js';
import type { CloudConnections } from '../cloud/connections.js';
import { type ChannelManagementService } from '../channels/management.js';
import { BotZipUploadError } from '../bots/zip-upload.js';
import { validBotCreationKey, type BotCreationService } from '../bots/creation.js';
import { type TobService } from '../tob/service.js';
import type { BotOnboarding } from '../onboarding/service.js';
import type { ClientAcknowledgements } from '../onboarding/acknowledgements.js';
import { type UsageOverviewBuckets, type UsageOverviewResult } from '../usage/overview.js';
import type { OutboundMessaging } from '../messaging/outbound.js';
import type { ActiveDay } from '../telemetry/active-day.js';
import type { TelemetryCapture, TelemetryStatus } from '../telemetry/service.js';
import type { SessionLiveStreams } from '../runtime/session-live.js';
import { type PresentToolResult } from '../runtime/session-tool-detail.js';
import { type PublicToolCall } from '../runtime/assignment-timeline.js';
import type { AttachmentStore } from '../attachments/store.js';
import { type ChannelMessage, type ChannelRecord } from '../channels/channel.js';
import { type BotBannerSummary } from '../bots/banner-http.js';
import type { AvatarAppearance, RetainedAvatarAppearance } from '../bots/avatar-appearance.js';
import { type BotPrimaryColor } from '../bots/primary-color.js';
import type { CallTextHarvest, CallTextInput } from '../voice/call-text.js';
import type { ComposerRecoveryIdentity } from './composer-recovery.js';
import type { ChannelStore } from '../channels/store.js';
import type { ChannelChangeCursor } from '../channels/timeline.js';
import type { PersonaBotRecord } from '../bots/persona-bot.js';
import type { PersonaBotRegistry } from '../bots/registry.js';
import type { PersonaBotDeletions } from '../bots/deletion.js';
import { RosterStore } from '../roster/store.js';
import type { SessionOwnership, SessionRootRole } from '../sessions/ownership.js';
import type {
  UsageProjection,
  DshUsageSessionLogReader,
  SessionUsageSummary,
} from '../usage/usage.js';
import { type PersonaBotModelPlan } from '../models/presets.js';
import { type StandingLimits } from '../memory/soul.js';
import { type FolderBrowser } from '../workspaces/folder-browse.js';
import type { ChannelToolApproval } from '../workspaces/tool-approval.js';
import type { BotAttentionQuery } from '../runtime/attention.js';
import type { BotSourcePolicyStore } from '../channels/bot-source-policy-store.js';
import type { GitService } from '../memory/managed-git.js';
import {
  type HumanAttentionQuery,
  type HumanAttentionDecisions,
} from '../runtime/human-attention.js';
import type { BotRuntime } from '../runtime/bot-runtime.js';
import type { AggregatedState, BotStateTracker, SessionState } from '../state/bot-state.js';
import { createChannelViews, authorizeChannelBridgeMethods } from '../features/channels/methods.js';
import { createDmMemoryReader } from '../features/memory/methods.js';

export type {
  ActivityOverview,
  ProfileActivityDay,
  ProfileActivityReasonDay,
  ProfileTokenBuckets,
  ProfileActivityTokensDay,
  ProfileModelUsageRow,
  ProfileActivity,
} from '../features/activity/methods.js';

export type { MessagingAppsView } from '../features/messaging/methods.js';

export type {
  IdleCompactionView,
  IdleCompactionDeps,
  SessionEngineQuota,
  OwnedSessionSummary,
  OwnedSessionBot,
} from '../features/sessions/methods.js';

export { SESSION_PROGRESS_LIMIT } from '../features/assignments/methods.js';
export type { SessionProgressEntry } from '../features/assignments/methods.js';

export type {
  ApprovalTemplateEntry,
  ApprovalReviewerModelView,
} from '../features/approvals/methods.js';

export type { ModelCatalogGroup } from '../features/models/routing.js';

export type { SkillDetail } from '../features/skills/methods.js';

export type { BridgeError, BridgeResult } from '../kernel/method-utils.js';

export type {
  BotPromptView,
  PromptLimitView,
  PromptPartView,
} from '../features/prompts/methods.js';

export type SharedBotSummary = ReturnType<
  import('../team/bots.js').TeamBots['sharedRoster']
>[number] & { orchestratorRunner?: OrchestratorRunner };

export interface PersonaBotSummary {
  orchestratorRunner?: OrchestratorRunner;
  modelAllowed?: boolean;
  ownerHumanId?: string;
  owner?: boolean;
  lastActivityAt?: number;
  tob?: { defaultName: boolean; defaultAvatar: boolean };
  slug: string;
  displayName: string;
  roles: string[];
  description?: string;
  avatar?: string;
  appearance?: AvatarAppearance | RetainedAvatarAppearance;
  banner?: BotBannerSummary;
  primaryColor?: BotPrimaryColor;
  avatarSeed?: 2;
  paused?: boolean;
  deleted?: boolean;
  approvalTemplate?: string;
  uploadedListing?: string;
  installedListing?: string;
  standingLimits: StandingLimits;
  aggregateState: AggregatedState;
  workspaces: string[];
  createdAt: string;
}

export interface PersonaBotDetail extends PersonaBotSummary {
  model?: string;
  modelPlan?: PersonaBotModelPlan;
  preset?: string;
  memoryDir?: string;
  sessions: Record<string, SessionState>;
}

export interface OverviewUsage extends Omit<UsageOverviewResult, 'bots'> {
  bots: Array<
    UsageOverviewBuckets & {
      slug: string;
      displayName: string;
      current: boolean;
      primaryColor: string;
    }
  >;
}

export interface ProfileSessionUsage {
  slug: string;
  weeks: number;
  since: string;
  rows: Array<
    SessionUsageSummary & {
      sessionId: string;
      role: SessionRootRole;
      label: string;
      updatedAt: string;
    }
  >;
}

export interface ChannelListItem extends ChannelRecord {
  readOnly?: boolean;
  proactiveOptOut?: boolean;
  memberBots?: Array<{ slug: string; displayName: string; avatar?: string }>;
  remoteAvailability?: import('../runtime/bot-network.js').NetworkBotAvailability;
  remoteContact?: BotContact;
  humanMembers?: Array<{ humanId: string; displayName: string; avatarVersion?: string }>;
  humanNickname?: string | null;
  latestMessage?: ChannelMessage;
}

export type ChannelListChanges =
  | { reset: true; cursor: ChannelChangeCursor }
  | {
      reset?: never;
      channels: ChannelListItem[];
      removed: string[];
      cursor: ChannelChangeCursor;
    };

export interface BridgeMethods extends ReturnType<typeof contributedBridgeMethods> {}

export interface BridgeMethodsDeps extends ContributedBridgeDeps {
  team?: TeamService;
  callText?: (input: CallTextInput) => Promise<CallTextHarvest | undefined>;
  botContext?(slug: string): Promise<BotContextWindow>;
  idleCompaction?: IdleCompactionDeps;
  cloudConnections?: CloudConnections;
  cloudWork?: CloudWork;
  composerIdentity?: (human: HumanContext) => ComposerRecoveryIdentity;
  warn?: (message: string) => void;
  registry: PersonaBotRegistry;
  creations?: BotCreationService;
  imports?: BotImportsService;
  channelManagement?: ChannelManagementService;
  deletions?: PersonaBotDeletions;
  attachments?: AttachmentStore;
  onboarding?: BotOnboarding;
  acknowledgements?: ClientAcknowledgements;
  tob?: TobService;
  onboardingNews?: (slug?: string) => Promise<boolean>;
  states: BotStateTracker;
  runningSessionIds?: () => ReadonlySet<string>;
  channels: ChannelStore;
  ownership: SessionOwnership;
  workspaceLooks?: WorkspaceLooks;
  sessionModels?: ReturnType<
    typeof import('../runtime/session-model-choices.js').sessionModelChoices
  >;
  usage?: UsageProjection;
  readUsageSessionLog?: DshUsageSessionLogReader;
  readSessionTitles?: (ids: readonly string[]) => Promise<ReadonlyMap<string, string>>;
  describeToolCall?(sessionId: string, name: string, args: unknown): PublicToolCall | undefined;
  orchestratorRunner?(botSlug: string): OrchestratorRunner | undefined;
  describeEngineSession?(sessionId: string):
    | {
        engine: string;
        account?: string;
        state: 'starting' | 'running' | 'waiting-approval' | 'idle';
        quota?: SessionEngineQuota;
      }
    | undefined;
  presentToolResult?: PresentToolResult;
  sessionLive?: SessionLiveStreams;
  nativeSessions?: NativeSessions;
  externalSessions?: import('../features/sessions/external-sessions.js').ExternalSessionReader;
  roster: RosterStore;
  runtime?: BotRuntime;
  attention?: BotAttentionQuery;
  sourcePolicy?: BotSourcePolicyStore;
  humanAttention?: HumanAttentionQuery;
  humanAttentionDecisions?: HumanAttentionDecisions;
  folders?: FolderBrowser;
  externalMessaging?: OutboundMessaging;
  toolApproval?: ChannelToolApproval;
  developerMode?: { set(enabled: boolean): void };
  hostPreferenceSettings?: () => HostPreferenceSettings | undefined;
  createBotId?: () => string;
  hostVersion?: () => string;
  telemetry?: {
    status(): TelemetryStatus;
    setPreference(enabled: boolean): TelemetryStatus;
    capture?: TelemetryCapture;
  };
  activeDay?: ActiveDay;
  git?: Pick<GitService, 'status' | 'install'>;
}

export function createBridgeMethodsForHumans(
  deps: BridgeMethodsDeps,
): (human: HumanContext) => BridgeMethods {
  const tables = new Map<HumanId, BridgeMethods>();
  return (human) => {
    const key = JSON.stringify([human.humanId, human.caller]);
    const existing = tables.get(key);
    if (existing !== undefined) return existing;
    const methods = createBridgeMethods(human, deps);
    tables.set(key, methods);
    return methods;
  };
}

export function createBridgeMethods(human: HumanContext, deps: BridgeMethodsDeps): BridgeMethods {
  const isOwner = () => deps.team?.isOwner(human) ?? human.humanId === OWNER_HUMAN_CONTEXT.humanId;
  const authorizeImport = () => {
    if (isOwner()) return;
    if (!deps.team)
      throw new TeamError('permission-required', undefined, { permission: 'bots.createPrivate' });
    deps.team.roles.require(human, 'bots.createPrivate');
  };
  const registry = deps.registry
    ? privateBotRegistry(deps.registry, human, authorizeImport)
    : deps.registry;
  const creations = deps.creations
    ? privateBotCreations(deps.creations, human, isOwner, authorizeImport)
    : undefined;
  const imports = creations
    ? (deps.imports?.withCreations(creations) ??
      createBotImports(creations, deps.warn === undefined ? {} : { log: deps.warn }))
    : undefined;
  const scoped: BridgeMethodsDeps = {
    ...deps,
    registry,
    roster:
      human.humanId === OWNER_HUMAN_CONTEXT.humanId
        ? deps.roster
        : deps.roster.forHuman(human.humanId),
  };
  delete scoped.creations;
  delete scoped.imports;
  delete scoped.zipImports;
  if (creations) scoped.creations = creations;
  if (imports) scoped.imports = imports;
  if (deps.zipImports && imports)
    scoped.zipImports = deps.zipImports.withContext(imports, registry, (key) => {
      if (!validBotCreationKey(key)) throw new BotZipUploadError('invalid-upload');
      return human.humanId === OWNER_HUMAN_CONTEXT.humanId
        ? key
        : 'member:' +
            createHash('sha256')
              .update(JSON.stringify([human.humanId, key]))
              .digest('hex');
    });
  return guardHumanBridge(human, deps, buildBridgeMethods(human, scoped, deps.registry), () =>
    buildBridgeMethods(human, deps),
  );
}

function buildBridgeMethods(
  human: HumanContext,
  deps: BridgeMethodsDeps,
  globalRegistry = deps.registry,
): BridgeMethods {
  const isHostOwner = () =>
    deps.team?.isOwner(human) ?? human.humanId === OWNER_HUMAN_CONTEXT.humanId;
  const channelSkillBots = (channel: ChannelRecord): string[] => {
    if (channel.type === 'group')
      return channel.members.filter((slug) => {
        const bot = deps.registry.get(slug);
        return bot !== undefined && bot.paused !== true;
      });
    const slug = channel.botSlug;
    if (slug === undefined || deps.team?.bots.canReach(human, slug) === false) return [];
    const bot = globalRegistry.get(slug);
    return bot === undefined || bot.paused === true ? [] : [slug];
  };
  const requireOwnedBot = (slug: string): void => {
    if (
      deps.team &&
      !deps.team.isOwner(human) &&
      (deps.registry.get(slug)?.ownerHumanId ?? deps.team.ownerContext().humanId) !== human.humanId
    )
      throw new TeamError('bot-not-found');
  };
  const modelRouting = createModelRoutingHelpers(human, deps, isHostOwner, requireOwnedBot);
  const { requireRoutes } = modelRouting;
  const { channelView, listedChannels, listItem } = createChannelViews(
    human,
    deps,
    globalRegistry,
    isHostOwner,
  );
  const sendReceipt = (listingId: string): void => {
    void deps.marketplaceReceipts?.send(listingId).catch(() => undefined);
  };
  const messagingCall = createMessagingCall(deps);
  const { runnerOf, detailOf } = createBotDetails(human, deps);

  const dmMemory = createDmMemoryReader(deps);

  const contributions = contributedBridgeMethods(deps, {
    channelSend: (payload): ReturnType<ChannelsSendAdapterMethods['channelSend']> =>
      contributions.channelSend(payload),
    human,
    modelRouting,
    runnerOf,
    detailOf,
    channelView,
    globalRegistry,
    isHostOwner,
    dmMemory,
    channelSkillBots,
    requireOwnedBot,
    sendReceipt,
    messagingCall,
    listedChannels,
    listItem,
  });
  return authorizeChannelBridgeMethods(contributions, human, deps, globalRegistry, isHostOwner);
}
