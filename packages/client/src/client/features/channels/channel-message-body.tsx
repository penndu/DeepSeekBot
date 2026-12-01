import { Icon } from '../../ds/icon.js';
import { Tag } from '../../ds/tag.js';
import { ApprovalDecider, MaskedApprovalCard, OpaqueToolWarning } from '../../approval-mask.js';
import { ActionButton, ActionGroup } from '../../ds/action-button.js';
import { InlineTokenButton } from '../../ds/inline-token-button.js';
import { useSessionMaintenance, sessionMaintenanceText } from '../../session-maintenance.js';
import {
  turnContinuationText,
  useIsLatestMessage,
  useNow,
  useTurnContinuation,
} from '../../turn-continuation.js';
import { autoContinueSeconds } from '@botharness/host-client/shared/turn-continuation';
import { MessageFeedbackDialog } from '../../message-feedback.js';
import { ENGINE_MEMBER_UNISOLATED } from '../../member-engine-policy.js';
import { useMessageHost } from '../../message-host.js';
import { useTeamMode } from '../../team-state.js';
import { BridgeAudio } from '../../bridge-audio.js';
import { BridgeFile } from '../../bridge-file.js';
import { BridgeVideo } from '../../bridge-video.js';
import { UserQuestionCard } from '../approvals/user-question-card.js';
import { PrivateInputCard } from '../../private-input-card.js';
import { TakeoverCard } from '../../takeover-card.js';
import { ToolApprovalCard } from '../../tool-approval-card.js';
import { OnboardingWelcome } from '../../onboarding-view.js';
import { BridgeImage } from '../../bridge-image.js';
import { ExternalMessageText } from '../../external-message-text.js';
import { ClearedMessageAttachment, MessageAttachment } from '../../message-attachment.js';
import { MessageAlbum, messageFileAttachments } from '../../message-album.js';
import { useMemo, useState, type ReactElement, type ReactNode } from 'react';
import {
  fileSizeText,
  MarkdownDelegateProvider,
  MarkdownText,
  StateDot,
  useMarkdownDelegate,
  type MarkdownLabels,
} from '@deepseek-ai/dsh-client-ui-primitives';
import { FileTypeIcon } from '../../ds/file-type-icon.js';
import { PersonaBotAvatar } from '../../avatar.js';
import { botNameSource, paintBotName } from '../../bot-primary-color.js';
import { openModelsSettings } from '../../bot-settings-open.js';
import { currentMentionLabel } from '../../actor-names.js';
import type { ChannelHumanMember } from '../../store.js';
import { referenceRuns } from '../../channel-refs.js';
import { skillOwnerKey } from '../../../../../core/src/skills/entries.js';
import { preserveHumanLineBreaks, rendersHumanMarkdown } from '../../human-markdown.js';
import { attachmentReferenceRuns, messageAttachmentReferences } from '../../attachment-refs.js';
import type { BridgeActions } from '../../actions.js';
import { GrantRequestCard } from '../workspaces/grant-request-card.js';
import type { BotHarnessKey, BotHarnessTranslate } from '../../locale.js';
import { toolApprovalText } from '../../approval-text.js';
import { useFooterPreferences } from '../../composer-footer-preferences.js';
import { messagePerfView } from '../../message-perf.js';
import {
  SessionLinkRail,
  hasSessionMentions,
  sessionMentionId,
  useOpenSession,
  withSessionMentionLinks,
} from '../../session-links.js';
import { type BotSummary, type ChannelMessage } from '../../store.js';
import { sessionReferenceRuns } from '../../session-refs.js';
import { ASSIGNMENT_SESSION_ICON, ChannelSidebarIcon } from '../../channel-sidebar-icon.js';
import { useConversationStore } from '../../use-client-store.js';
import { skillOwnerLabel, skillSummary, useSkillPeek } from '../../skill-preview.js';
import { renderGenuiCard } from '../genui/message-card.js';
import { leadingBotMentions } from './leading-bot-mentions.js';

const ChannelMarkdownText = MarkdownText as unknown as (
  props: Parameters<typeof MarkdownText>[0],
) => ReactElement;

export function MessageMarkdown({
  text,
  t,
}: {
  text: string;
  t: BotHarnessTranslate;
}): ReactElement {
  const labels = useMemo<MarkdownLabels>(
    () => ({
      code: { copyLabel: t('message.code.copy'), copiedLabel: t('message.code.copied') },
      footnotes: t('message.footnotes'),
    }),
    [t],
  );
  return <ChannelMarkdownText text={text} labels={labels} />;
}

function SessionMentionScope({
  enabled,
  botSlug,
  body,
  children,
}: {
  enabled: boolean;
  botSlug: string | undefined;
  body: string;
  children: ReactNode;
}): ReactNode {
  return enabled ? (
    <SessionMentionDelegate botSlug={botSlug} body={body}>
      {children}
    </SessionMentionDelegate>
  ) : (
    children
  );
}

function SessionMentionDelegate({
  botSlug,
  body,
  children,
}: {
  botSlug: string | undefined;
  body: string;
  children: ReactNode;
}): ReactNode {
  const parent = useMarkdownDelegate();
  const open = useOpenSession();
  if (open === undefined) return children;
  return (
    <MarkdownDelegateProvider
      {...parent}
      openExternalLink={(href) => {
        const sessionId = sessionMentionId(href);
        if (sessionId !== undefined)
          open(
            botSlug,
            sessionId,
            sessionReferenceRuns(body).find((run) => run.session?.sessionId === sessionId)?.session
              ?.title ?? '',
          );
        else if (parent.openExternalLink !== undefined) parent.openExternalLink(href);
        else window.open(href, '_blank', 'noopener,noreferrer');
      }}
    >
      {children}
    </MarkdownDelegateProvider>
  );
}

export type NativeChatFailureText = (key: 'message.turnError' | 'message.failure.auth') => string;

const REFUSAL_TEXT: Record<string, readonly [BotHarnessKey, BotHarnessKey?]> = {
  MEMORY_CWD_MISMATCH: ['failure.refused.memoryCwd', 'failure.refused.memoryCwdHint'],
  SESSION_PERMISSION_MISMATCH: [
    'failure.refused.sessionPermission',
    'failure.refused.sessionPermissionHint',
  ],
  ASSIGNMENT_PERMISSION_MISMATCH: [
    'failure.refused.assignmentPermission',
    'failure.refused.assignmentPermissionHint',
  ],
  GRANT_UNAVAILABLE: ['failure.refused.grant', 'failure.refused.grantHint'],
  PERMISSION_UNAVAILABLE: [
    'failure.refused.permissionServices',
    'failure.refused.permissionServicesHint',
  ],
  BOT_UNAVAILABLE: ['failure.refused.bot'],
  'model-not-allowed': ['failure.refused.modelNotAllowed', 'failure.refused.modelNotAllowedHint'],
  [ENGINE_MEMBER_UNISOLATED]: ['failure.refused.memberEngine', 'failure.refused.memberEngineHint'],
  SESSION_OWNER_MISSING: ['failure.refused.owner', 'failure.refused.ownerHint'],
  SESSION_REFUSED: ['failure.refused.generic'],
  HOST_INCOMPATIBLE: ['failure.hostIncompatible', 'failure.hostIncompatibleHint'],
};

function failureSummary(
  failure: NonNullable<ChannelMessage['sessionFailure']>,
  t: BotHarnessTranslate,
  nativeChatT?: NativeChatFailureText,
): string {
  const refusal = failure.code === undefined ? undefined : REFUSAL_TEXT[failure.code];
  if (refusal !== undefined) return t(refusal[0]);
  switch (failure.code) {
    case 'AUTH':
      return nativeChatT?.('message.failure.auth') ?? t('failure.auth');
    case 'MISSING_CREDENTIAL':
      return t('failure.missingCredential');
    case 'INVALID_CREDENTIAL':
      return t('failure.invalidCredential');
    case 'QUOTA':
      return t('failure.quota');
    case 'RATE_LIMIT':
      return t('failure.rateLimit');
    case 'TRANSPORT':
      return t('failure.transport');
    case 'TIMEOUT':
      return t('failure.timeout');
    case 'SERVER':
      return t('failure.server');
    case 'CONTEXT_WINDOW_EXCEEDED':
      return t('failure.contextWindow');
    case 'OUTPUT_TOKEN_LIMIT':
      return t('failure.outputLimit');
    case undefined:
    default:
      return t('failure.generic');
  }
}

function SessionFailureNotice({
  message,
  channelId,
  actions,
  t,
  nativeChatT,
}: {
  message: ChannelMessage;
  channelId?: string | undefined;
  actions?: BridgeActions | undefined;
  t: BotHarnessTranslate;
  nativeChatT?: NativeChatFailureText | undefined;
}): ReactElement {
  const host = useMessageHost();
  const failure = message.sessionFailure!;
  const [reportOpen, setReportOpen] = useState(false);
  const botSlug = message.author.kind === 'bot' ? message.author.slug : undefined;
  const maintenance = useSessionMaintenance(
    actions,
    channelId,
    failure.role === 'orchestrator' ? botSlug : undefined,
  );
  const continuation = useTurnContinuation(actions, {
    channelId,
    failureMessageId: message.id,
    botSlug,
    role: failure.role,
    requestMessageId: failure.requestMessageId,
  });
  const latest = useIsLatestMessage(channelId, message.id);
  const waiting =
    continuation.available &&
    latest &&
    !continuation.settled &&
    !continuation.cancelled &&
    failure.autoContinue !== undefined;
  const now = useNow(waiting);
  const seconds = waiting ? autoContinueSeconds(failure.autoContinue, now) : undefined;
  const progress = failure.progress;
  const busy = maintenance.pending !== undefined || continuation.pending !== undefined;
  const canRecover = maintenance.available;
  const recover = maintenance.run;
  const title = nativeChatT?.('message.turnError') ?? t('failure.title');
  const memberEngine = failure.code === ENGINE_MEMBER_UNISOLATED;
  const teamOwner =
    useTeamMode(memberEngine ? actions?.teamCall : undefined)?.viewer.kind === 'owner';
  const refusalHint =
    failure.code === undefined
      ? undefined
      : memberEngine && teamOwner
        ? 'failure.refused.memberEngineOwnerHint'
        : REFUSAL_TEXT[failure.code]?.[1];
  const needsModels =
    host === undefined &&
    ['AUTH', 'MISSING_CREDENTIAL', 'INVALID_CREDENTIAL', 'QUOTA'].includes(failure.code ?? '');
  return (
    <div className="bh-session-failure-row" role="alert">
      <div className="bh-session-failure-heading">
        <StateDot state="error" />
        <span className="bh-session-failure-title">{title}</span>
        <span className="bh-session-failure-summary">
          {failureSummary(failure, t, nativeChatT)}
        </span>
        {failure.code === undefined ? null : (
          <code className="bh-session-failure-code">{failure.code}</code>
        )}
      </div>
      {failure.code === 'CONTEXT_WINDOW_EXCEEDED' ? (
        <div className="bh-session-failure-context">{t('failure.contextWindowHint')}</div>
      ) : null}
      {refusalHint === undefined ? null : (
        <div className="bh-session-failure-context">{t(refusalHint)}</div>
      )}
      {failure.repeated === undefined || failure.repeated < 2 ? null : (
        <div className="bh-session-failure-context">
          {t('failure.repeated', { count: String(failure.repeated) })}
        </div>
      )}
      {failure.context === undefined ? null : (
        <div className="bh-session-failure-context">
          {t('failure.assignmentContext', { context: failure.context })}
        </div>
      )}
      {progress === undefined ||
      progress.completedSteps + (progress.lastTool ? 1 : 0) === 0 ? null : (
        <div className="bh-session-failure-context">
          {progress.lastTool === undefined
            ? t('failure.progressNoTool', {
                steps: String(progress.completedSteps),
              })
            : t('failure.progress', {
                steps: String(progress.completedSteps),
                tool: progress.lastTool,
              })}
          {progress.unknownTools === undefined
            ? null
            : ` · ${t('failure.unknownTools', { tools: progress.unknownTools.join(', ') })}`}
        </div>
      )}
      {seconds === undefined || failure.autoContinue === undefined ? null : (
        <div className="bh-session-failure-context">
          {t('failure.autoContinue', {
            seconds: String(seconds),
            attempt: String(failure.autoContinue.attempt),
            max: String(failure.autoContinue.maxAttempts),
          })}
        </div>
      )}
      <details className="bh-session-failure-details">
        <summary>{t('failure.details')}</summary>
        <div>
          {t('failure.role', {
            role:
              failure.role === 'assignment' ? t('approval.assignment') : t('approval.orchestrator'),
          })}
        </div>
        {failure.status === undefined ? null : <div>HTTP {failure.status}</div>}
        <div className="bh-session-failure-raw">{failure.detail}</div>
        <code>{failure.sessionId}</code>
      </details>
      <ActionGroup>
        {continuation.available && !continuation.settled ? (
          <ActionButton
            icon="refresh"
            tone="primary"
            title={t('failure.continueHint')}
            disabled={busy}
            busy={continuation.pending === 'continue'}
            onClick={() => void continuation.continueTurn()}
          >
            {t('failure.continue')}
          </ActionButton>
        ) : null}
        {seconds === undefined ? null : (
          <ActionButton
            icon="x"
            disabled={busy}
            busy={continuation.pending === 'cancel'}
            onClick={() => void continuation.cancelAuto()}
          >
            {t('failure.autoContinueCancel')}
          </ActionButton>
        )}
        {canRecover ? (
          <>
            <ActionButton
              icon="archive"
              disabled={busy}
              busy={maintenance.pending === 'compact'}
              onClick={() => void recover('compact')}
            >
              {t('composerContext.compactNow')}
            </ActionButton>
            <ActionButton
              icon="plus"
              busy={maintenance.pending === 'new-session'}
              disabled={busy}
              onClick={() => void recover('new-session')}
            >
              {t('composerCommand.newSession')}
            </ActionButton>
          </>
        ) : null}
        {channelId && host === undefined ? (
          <ActionButton icon="message-square" onClick={() => setReportOpen(true)}>
            {t('feedback.reportFailure')}
          </ActionButton>
        ) : null}
        {needsModels ? (
          <ActionButton icon="settings" onClick={() => openModelsSettings()}>
            {t('failure.openModels')}
          </ActionButton>
        ) : null}
      </ActionGroup>
      {maintenance.notice ? (
        <p role="status">{sessionMaintenanceText(maintenance.notice, t)}</p>
      ) : null}
      {continuation.notice ? (
        <p role="status">{turnContinuationText(continuation.notice, t)}</p>
      ) : null}
      {reportOpen && channelId ? (
        <MessageFeedbackDialog
          channelId={channelId}
          messageId={message.id}
          failureTurn
          onClose={() => setReportOpen(false)}
          t={t}
        />
      ) : null}
    </div>
  );
}

export function ChannelMessageBody({
  message: storedMessage,
  requestCard,
  channelId,
  t,
  actions,
  bots = [],
  humanMembers = [],
  grantRequestResolved = false,
  workspacePickerRequest,
  toolApprovalDecision,
  userQuestionResolution,
  nativeChatT,
}: {
  message: ChannelMessage;
  requestCard?: ReactNode;
  channelId?: string | undefined;
  t: BotHarnessTranslate;
  actions?: BridgeActions;
  bots?: readonly BotSummary[];
  humanMembers?: readonly ChannelHumanMember[];
  grantRequestResolved?: boolean;
  workspacePickerRequest?: number | undefined;
  nativeChatT?: NativeChatFailureText | undefined;
  toolApprovalDecision?:
    | 'allowed-once'
    | 'allowed-always-tool'
    | 'allowed-always-exact'
    | 'allowed-always-prefix'
    | 'allowed-always-all'
    | 'rejected'
    | undefined;
  userQuestionResolution?: 'answered' | 'cancelled' | undefined;
}): ReactElement {
  const store = useConversationStore();
  const labels = useMemo<MarkdownLabels>(
    () => ({
      code: {
        copyLabel: t('message.code.copy'),
        copiedLabel: t('message.code.copied'),
      },
      footnotes: t('message.footnotes'),
    }),
    [t],
  );
  const host = useMessageHost();
  const skillPeek = useSkillPeek(t);
  const openSession = useOpenSession();
  const approvalBody = toolApprovalText(storedMessage, t);
  const message =
    approvalBody === undefined ? storedMessage : { ...storedMessage, body: approvalBody };
  const humanMarkdown = rendersHumanMarkdown(message);
  const footer = useFooterPreferences();
  const perf = footer.hidden.includes('avg-perf') ? undefined : messagePerfView(message);
  const format =
    message.format ?? (message.author.kind === 'human' && !humanMarkdown ? 'text' : 'markdown');
  if (message.unavailable) return <div className="bh-bubble-body">{t('message.unavailable')}</div>;
  if (message.contentPurged) return <div className="bh-bubble-body">{t('purge.purged')}</div>;
  if (requestCard !== undefined)
    return (
      <>
        <OpaqueToolWarning approval={message.approval} t={t} />
        {requestCard}
        <ApprovalDecider approval={message.approval} t={t} />
      </>
    );
  if (message.onboardingWelcome?.kind === 'tob')
    return (
      <div className="bh-bubble-body">
        {t('home.greeting')} — {t('home.description')}
      </div>
    );
  if (message.onboardingWelcome !== undefined && actions !== undefined && channelId !== undefined)
    return <OnboardingWelcome actions={actions} channelId={channelId} t={t} />;
  if (message.sessionFailure !== undefined)
    return (
      <SessionFailureNotice
        message={message}
        channelId={channelId}
        actions={actions}
        t={t}
        nativeChatT={nativeChatT}
      />
    );
  if (message.approval?.masked === true)
    return <MaskedApprovalCard approval={message.approval} t={t} />;
  if (message.toolApprovalRequest !== undefined && actions !== undefined) {
    return (
      <>
        <ToolApprovalCard
          message={message}
          actions={actions}
          decision={toolApprovalDecision}
          channelId={channelId}
          t={t}
        />
        <ApprovalDecider approval={message.approval} t={t} />
      </>
    );
  }
  if (message.privateInputRequest !== undefined && actions !== undefined) {
    return (
      <>
        <PrivateInputCard message={message} actions={actions} channelId={channelId} t={t} />
        <ApprovalDecider approval={message.approval} t={t} />
      </>
    );
  }
  if (message.takeoverRequest !== undefined && actions !== undefined)
    return <TakeoverCard message={message} channelId={channelId} actions={actions} t={t} />;
  if (message.userQuestionRequest !== undefined && actions !== undefined) {
    return (
      <>
        <UserQuestionCard
          message={message}
          actions={actions}
          resolution={userQuestionResolution}
          channelId={channelId}
          t={t}
        />
        <ApprovalDecider approval={message.approval} t={t} />
      </>
    );
  }
  if (message.grantRequest === true && actions !== undefined) {
    return (
      <GrantRequestCard
        message={message}
        actions={actions}
        resolved={grantRequestResolved || message.grantRequestResolved === true}
        channelId={channelId}
        workspacePickerRequest={workspacePickerRequest}
        t={t}
      />
    );
  }
  if (message.bridgeMedia && message.bridgeOrigin && channelId) {
    const media = message.bridgeMedia;
    const renderMedia = (id: string, index: number) => {
      const item = media.items.find((item) => item.id === id);
      if (id === media.video?.posterAttachmentId) return null;
      return item?.kind === 'video' ? (
        <BridgeVideo
          key={index}
          channelId={channelId}
          sourceEventId={message.bridgeOrigin!.sourceEventId}
          attachmentId={id}
          name={item.name}
          sizeBytes={item.sizeBytes}
          durationMs={media.video?.durationMs}
          posterAttachmentId={media.video?.posterAttachmentId}
          t={t}
        />
      ) : item?.kind === 'audio' ? (
        <BridgeAudio
          key={index}
          channelId={channelId}
          sourceEventId={message.bridgeOrigin!.sourceEventId}
          attachmentId={id}
          name={item.name}
          sizeBytes={item.sizeBytes}
          t={t}
        />
      ) : item?.kind === 'file' ? (
        <BridgeFile
          key={index}
          actions={actions}
          channelId={channelId}
          sourceEventId={message.bridgeOrigin!.sourceEventId}
          attachmentId={id}
          name={item.name}
          sizeBytes={item.sizeBytes}
          t={t}
        />
      ) : item ? (
        <BridgeImage
          key={index}
          channelId={channelId}
          sourceEventId={message.bridgeOrigin!.sourceEventId}
          attachmentId={id}
          name={item.name}
          t={t}
        />
      ) : null;
    };
    return (
      <div className="bh-bubble-content bh-bridge-media-content">
        {media.voice ? (
          <div className="bh-external-message-head">
            <Tag tone={media.voice.transcript === 'platform' ? 'info' : 'warning'}>
              {t(
                media.voice.transcript === 'platform'
                  ? 'im.voiceTranscriptPlatform'
                  : 'im.voiceTranscriptUnavailable',
              )}
            </Tag>
          </div>
        ) : null}
        {media.parts ? (
          media.parts.map((part, index) =>
            part.kind === 'text' ? (
              <span key={index} className="bh-bubble-body">
                <ExternalMessageText
                  text={part.text}
                  mentions={message.bridgeOrigin!.mentions ?? []}
                  chip
                />
              </span>
            ) : (
              renderMedia(part.id, index)
            ),
          )
        ) : (
          <>
            {message.body ? (
              <div className="bh-bubble-body">
                <ExternalMessageText
                  text={message.body}
                  mentions={message.bridgeOrigin!.mentions ?? []}
                  chip
                />
              </div>
            ) : null}
            {media.items.map((item, index) => renderMedia(item.id, index))}
          </>
        )}
      </div>
    );
  }
  const leading = format === 'markdown' ? leadingBotMentions(message) : undefined;
  const renderMention = (
    mention:
      | NonNullable<ChannelMessage['mentions']>[number]
      | NonNullable<ChannelMessage['humanMentions']>[number],
    key: number,
  ) => {
    const label = currentMentionLabel(mention, bots, humanMembers);
    if ('humanId' in mention)
      return (
        <span
          key={key}
          className="bh-inline-mention bh-inline-mention-sent"
          data-human-id={mention.humanId}
          title={t('message.mention.humanType')}
        >
          @{label}
        </span>
      );
    if (host !== undefined)
      return (
        <span key={key} className="bh-inline-mention bh-inline-mention-sent">
          @{label}
        </span>
      );
    const bot = bots.find((candidate) => candidate.slug === mention.botSlug);
    const badge = (
      <>
        <span className="bh-inline-mention-avatar" aria-hidden="true">
          <PersonaBotAvatar
            personaBotId={mention.botSlug}
            name={bot?.displayName ?? mention.label}
            src={bot?.avatar}
            appearance={bot?.appearance}
            avatarSeed={bot?.avatarSeed}
            size={16}
            indicator={false}
            t={t}
          />
        </span>
        <span ref={(element) => paintBotName(element, botNameSource(bot))}>{label}</span>
      </>
    );
    if (actions === undefined)
      return (
        <span
          key={key}
          className="bh-inline-mention bh-inline-mention-sent"
          data-bot-id={mention.botSlug}
          title={t('message.mention.botType')}
        >
          {badge}
        </span>
      );
    return (
      <button
        key={key}
        type="button"
        className="bh-inline-mention bh-inline-mention-sent bh-inline-mention-link"
        data-bot-id={mention.botSlug}
        aria-label={t('message.mention.openDm', { bot: label })}
        onClick={() => void actions.openBot(mention.botSlug)}
      >
        {badge}
      </button>
    );
  };
  const renderChannelRef = (
    ref: NonNullable<ChannelMessage['channelRefs']>[number],
    key: number,
  ) => {
    const badge = <span>#{ref.label}</span>;
    if (
      actions === undefined ||
      !store.getSnapshot().channels.some((channel) => channel.id === ref.channelId)
    )
      return (
        <span key={key} className="bh-inline-mention bh-inline-mention-sent">
          {badge}
        </span>
      );
    return (
      <InlineTokenButton
        key={key}
        data-channel-id={ref.channelId}
        aria-label={`Open channel ${ref.label}`}
        onClick={() => void actions.openChannel(ref.channelId)}
      >
        {badge}
      </InlineTokenButton>
    );
  };
  const renderSkill = (
    skill: NonNullable<ChannelMessage['skillInvocations']>[number],
    key: number,
  ) => {
    const ownerBot =
      skill.owner.kind === 'bot'
        ? [...bots, ...store.getSnapshot().bots].find(
            (bot) => skill.owner.kind === 'bot' && bot.slug === skill.owner.botSlug,
          )
        : undefined;
    const owner = skillOwnerLabel(skill.owner, ownerBot, t);
    const peek = { name: skill.name, owner, description: skillSummary(skill.content) };
    return (
      <InlineTokenButton
        key={key}
        className="bh-inline-skill"
        data-skill-owner={skillOwnerKey(skill.owner)}
        aria-label={`/${skill.name} · ${owner}`}
        onPointerEnter={(event) => skillPeek.show(peek, event.currentTarget)}
        onPointerLeave={skillPeek.hide}
        onFocus={(event) => skillPeek.show(peek, event.currentTarget)}
        onBlur={skillPeek.hide}
        onClick={() =>
          skillPeek.open({
            ...peek,
            owner: t('composer.skillSnapshot', { owner }),
            description: '',
            load: () => Promise.resolve({ description: '', content: skill.content }),
          })
        }
      >
        {skill.owner.kind === 'bot' && host === undefined ? (
          <span className="bh-inline-mention-avatar" aria-hidden="true">
            <PersonaBotAvatar
              personaBotId={skill.owner.botSlug}
              name={owner}
              src={ownerBot?.avatar}
              appearance={ownerBot?.appearance}
              avatarSeed={ownerBot?.avatarSeed}
              size={16}
              indicator={false}
              t={t}
            />
          </span>
        ) : skill.owner.kind === 'workspace' && host === undefined ? (
          <span className="bh-inline-mention-avatar" aria-hidden="true">
            <Icon name="folder-open" size={16} />
          </span>
        ) : null}
        <span>/{skill.name}</span>
      </InlineTokenButton>
    );
  };
  const voice = message.voice;
  const {
    voice: voiceAttachment,
    images: albumImages,
    files: fileAttachments,
    all: allAttachments,
  } = messageFileAttachments(message);
  const attachedFiles = messageAttachmentReferences(allAttachments);
  const channel = store.getSnapshot().conversation.channel;
  const interactiveReport =
    host === undefined && channel?.id === channelId && channel?.type === 'dm';
  const renderSessionText = (text: string) =>
    sessionReferenceRuns(text).map((part, index) => {
      const session = part.session;
      if (session === undefined) return <span key={index}>{part.text}</span>;
      return (
        <InlineTokenButton
          key={index}
          data-session-mention={session.sessionId}
          disabled={openSession === undefined}
          onClick={() => openSession?.(undefined, session.sessionId, session.title)}
        >
          <ChannelSidebarIcon name={ASSIGNMENT_SESSION_ICON} size={14} />
          <span>{session.title}</span>
        </InlineTokenButton>
      );
    });
  const renderAttachmentText = (text: string) =>
    attachmentReferenceRuns(text, attachedFiles).map((part, index) => {
      const item = part.attachment;
      if (item === undefined) return <span key={index}>{renderSessionText(part.text)}</span>;
      return (
        <button
          key={index}
          type="button"
          className="bh-inline-mention bh-composer-inline-attachment"
          aria-label={t('composer.locateAttachment', { name: item.file.name })}
          onClick={(event) => {
            const attachmentIndex = attachedFiles.findIndex(
              (candidate) => candidate.id === item.id,
            );
            const content = event.currentTarget.closest('.bh-bubble-content');
            const card =
              content?.querySelector(`[data-attachment-index="${attachmentIndex}"]`) ??
              content?.querySelector('.bh-message-album');
            card?.scrollIntoView({ block: 'nearest' });
            card?.querySelector<HTMLElement>('button, a')?.focus();
          }}
        >
          <span className="bh-attachment-ordinal">{attachedFiles.indexOf(item) + 1}</span>
          <FileTypeIcon path={item.file.name} size={16} />
          <span className="bh-composer-inline-attachment-name">{item.file.name}</span>
          <span className="bh-composer-inline-attachment-size">{fileSizeText(item.file.size)}</span>
        </button>
      );
    });
  return (
    <div className="bh-bubble-content">
      {albumImages.length === 0 ? null : (
        <MessageAlbum
          images={albumImages}
          channelId={channelId}
          messageId={message.id}
          actions={actions}
          indexOf={(ref) => allAttachments.indexOf(ref)}
          t={t}
        />
      )}
      {voice === undefined ? null : (
        <div className="bh-message-voice" data-voice-state={voice.state}>
          {voiceAttachment !== undefined ? (
            <MessageAttachment
              attachment={voiceAttachment}
              channelId={channelId}
              messageId={message.id}
              actions={actions}
              displayName={t('message.voice.label')}
              durationMs={voice.durationMs}
              t={t}
            />
          ) : voice.state === 'pending' ? (
            <span className="bh-message-voice-note" role="status">
              {t('message.voice.pending')}
            </span>
          ) : voice.state === 'failed' ? (
            <span className="bh-message-voice-note" role="status">
              {t('message.voice.failed', {
                reason: voice.error ?? voice.code ?? '',
              })}
            </span>
          ) : null}
        </div>
      )}
      {message.body.length === 0 ? null : format === 'text' ? (
        <div className="bh-bubble-body">
          {referenceRuns(
            message.body,
            message.mentions ?? [],
            message.channelRefs ?? [],
            message.humanMentions ?? [],
            message.skillInvocations ?? [],
          ).map((run, index) =>
            run.skill !== undefined ? (
              renderSkill(
                message.skillInvocations?.find((skill) => skill.start === run.skill.start) ?? {
                  ...run.skill,
                  content: '',
                },
                index,
              )
            ) : run.mention !== undefined ? (
              renderMention(run.mention, index)
            ) : run.humanMention !== undefined ? (
              renderMention(run.humanMention, index)
            ) : run.channelRef !== undefined ? (
              renderChannelRef(run.channelRef, index)
            ) : (
              <span key={index}>
                {message.author.kind === 'bridged' ? (
                  <ExternalMessageText
                    chip
                    text={run.text}
                    mentions={message.bridgeOrigin?.mentions ?? []}
                  />
                ) : (
                  renderAttachmentText(run.text)
                )}
              </span>
            ),
          )}
          {skillPeek.layer}
        </div>
      ) : (
        <div
          className={`bh-bubble-body bh-bubble-body-markdown${leading === undefined ? '' : ' bh-bubble-body-bot-mentions'}`}
        >
          {message.author.kind === 'bot' && message.sessionLinks !== undefined ? (
            <SessionLinkRail
              botSlug={message.author.slug}
              kind="sent"
              links={message.sessionLinks}
              t={t}
            />
          ) : null}
          {leading === undefined ? null : (
            <span className="bh-bot-mention-prefix">
              {leading.mentions.map((mention, index) => renderMention(mention, index))}
              {leading.text.length > 0 ? ' ' : null}
            </span>
          )}
          {leading === undefined || leading.text.length > 0 ? (
            <SessionMentionScope
              enabled={
                (message.author.kind === 'bot' || humanMarkdown) && hasSessionMentions(message.body)
              }
              botSlug={message.author.kind === 'bot' ? message.author.slug : undefined}
              body={message.body}
            >
              <ChannelMarkdownText
                text={
                  humanMarkdown
                    ? withSessionMentionLinks(
                        preserveHumanLineBreaks(leading?.text ?? message.body),
                      )
                    : message.author.kind === 'bot'
                      ? withSessionMentionLinks(leading?.text ?? message.body)
                      : (leading?.text ?? message.body)
                }
                streaming={message.streaming === true}
                labels={labels}
              />
            </SessionMentionScope>
          ) : null}
          {message.author.kind === 'bot' && message.sessionLinks !== undefined ? (
            <SessionLinkRail
              botSlug={message.author.slug}
              kind="created"
              links={message.sessionLinks}
              t={t}
            />
          ) : null}
        </div>
      )}
      {message.genuiUnavailable && <p role="status">{t('genui.documentUnsupported')}</p>}
      {message.genui !== undefined &&
        renderGenuiCard({
          genui: message.genui,
          channelId,
          messageId: message.id,
          interactiveReport,
          actions,
          t,
        })}
      {fileAttachments.length ? (
        <div className="bh-message-attachments">
          {fileAttachments.map((ref, index) => (
            <MessageAttachment
              key={`${ref.fileId ?? ref.hash}-${index}`}
              attachment={ref}
              channelId={channelId}
              messageId={message.id}
              actions={actions}
              index={allAttachments.indexOf(ref)}
              t={t}
            />
          ))}
        </div>
      ) : null}
      {message.clearedAttachments?.length ? (
        <div className="bh-message-attachments">
          {message.clearedAttachments.map((item, index) => (
            <ClearedMessageAttachment key={`${item.name}-${index}`} attachment={item} t={t} />
          ))}
        </div>
      ) : null}
      {perf === undefined ? null : (
        <div className="bh-message-perf">
          {t('message.perf.speed', { tps: perf.tokensPerSecond })}
        </div>
      )}
    </div>
  );
}
