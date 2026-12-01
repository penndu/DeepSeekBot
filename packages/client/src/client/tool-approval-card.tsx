import * as stylex from '@stylexjs/stylex';
import { observeHostResource } from './messaging-defaults-live.js';
import { useMessageHost } from './message-host.js';
import { ActionButton, ActionGroup } from './ds/action-button.js';
import { Button } from './ds/button.js';
import { hooked } from './ds/hooked.js';
import {
  RequestCard,
  RequestHeading,
  RequestOutcome,
  requestCardStyles as styles,
} from './ds/request-card.js';
import {
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
} from 'react';
import { errorMessage, type ToolApprovalExecutionState } from './bridge.js';
import type { BridgeActions } from './actions.js';
import type { BotHarnessTranslate } from './locale.js';
import type { ChannelMessage } from './store.js';
import { useClientStore, useConversationStore } from './use-client-store.js';
import { useMountedResource } from './mounted-resource.js';
import { subscribeWorkspaceGrantChanges } from './workspace-grant-events.js';
import type { CompanionRequestTarget } from './companion-requests.js';
import { connectorRuleScope } from './connector-rule-text.js';
import { approvalCountdown } from './approval-countdown.js';
import { ApprovalInput } from './approval-input.js';
import { approvalMemoryEdit, approvalSummary } from '@botharness/host-client/shared/approval-diff';
import { InfoTip } from './ds/info-tip.js';
import { ImConnectAction, imConnectPlatform } from './im-connect-action.js';
import { externalPlatformLabel } from './bridge-source-label.js';
import { BotCreateApprovalPreview, botCreateArgs } from './bot-create-approval.js';
import { ApprovalPresetPicker } from './approval-preset-picker.js';
import type { TemplateActions } from './approval-template-entry.js';
import { shellScopeErrorText, useShellScopeMenu } from './shell-approval-scope-menu.js';
import type {
  ShellPrefixApproval,
  WireShellApprovalSuggestions,
} from '@botharness/host-protocol/wire';
import type { ConnectorRequestChoice } from '@botharness/host-client/shared/connector-request';
import type { ConnectorActions } from './features/connectors/bridge.js';
import { ConnectorRequestSubject, connectorRequestOf } from './connector-request-card.js';
import { ConnectorActionSubject, connectorActionSentence } from './connector-action-card.js';
import { RequestSceneSubject, requestSceneSentence, useRequestScene } from './request-scene.js';
import { visibleInput } from '@botharness/host-client/shared/connector-action';
import { openSettingsSection } from './environment-settings-source.js';

function sourceBlockSentence(
  toolName: string,
  input: string,
  t: BotHarnessTranslate,
): string | undefined {
  if (toolName !== 'bridge_source_block') return undefined;
  let args: Record<string, unknown>;
  try {
    args = JSON.parse(input) as Record<string, unknown>;
  } catch {
    return undefined;
  }
  const name = typeof args['target_name'] === 'string' ? args['target_name'] : undefined;
  if (name === undefined) return undefined;
  if (args['action'] === 'unblock') return t('approval.sourceBlock.unblock', { name });
  if (args['action'] !== 'block') return undefined;
  const app = typeof args['app'] === 'string' ? args['app'] : '';
  return t(
    args['scope'] === 'sender'
      ? 'approval.sourceBlock.sender'
      : 'approval.sourceBlock.conversation',
    { name, app },
  );
}

const TIP_ACTIONS = 5;
const local = stylex.create({ lines: { whiteSpace: 'pre-line', overflowWrap: 'anywhere' } });

function isReadTimeout(error: unknown): boolean {
  const cause: unknown = error instanceof Error ? error.cause : undefined;
  const failure = cause ?? error;
  if (typeof failure !== 'object' || failure === null) return false;
  return (
    ('name' in failure && (failure.name === 'TimeoutError' || failure.name === 'AbortError')) ||
    ('message' in failure &&
      typeof failure.message === 'string' &&
      /\b(?:timed out|did not answer in time)\b/iu.test(failure.message))
  );
}

export function ToolApprovalCard({
  message,
  actions,
  decision,
  t,
  companionTarget,
  channelId: sourceChannelId,
  surface = 'chat',
  hostScoped = false,
}: {
  surface?: 'chat' | 'activity';
  message: ChannelMessage;
  actions: Pick<
    BridgeActions,
    | 'requestHost'
    | 'toolApprovalStatus'
    | 'imConnectAccount'
    | 'reconnectImConnectAccount'
    | 'toolApprovalState'
    | 'toolApprovalExecutionState'
    | 'decideToolApproval'
  > &
    TemplateActions &
    Pick<ConnectorActions, 'connectorRequestDecide' | 'connectors' | 'connectorLogos'> &
    Partial<Pick<BridgeActions, 'appSetup' | 'messagingApps' | 'messagingIdentity'>>;
  hostScoped?: boolean;
  channelId?: string | undefined;
  decision?:
    | 'allowed-once'
    | 'allowed-always-tool'
    | 'allowed-always-exact'
    | 'allowed-always-prefix'
    | 'allowed-always-all'
    | 'rejected'
    | undefined;
  t: BotHarnessTranslate;
  companionTarget?: (CompanionRequestTarget & { callId: string }) | undefined;
}): ReactElement {
  const store = useConversationStore();
  const host = useMessageHost()?.client;
  const request = message.toolApprovalRequest!;
  const imPlatform = imConnectPlatform(request.toolName, request.input);
  const memoryEdit = approvalMemoryEdit(request.toolName, request.input);
  const memoryBot = useClientStore((state) =>
    memoryEdit === undefined
      ? undefined
      : state.bots.find((bot) => bot.slug === memoryEdit.target)?.displayName,
  );
  const scene = useRequestScene(request);
  const secretCli = request.toolName === 'secret_cli';
  const connector = connectorRequestOf(request);
  const { connectorAction, connectorRule } = request;
  const [connectorChoice, setConnectorChoice] = useState<ConnectorRequestChoice>();
  const [busyConnector, setBusyConnector] = useState<ConnectorRequestChoice>();
  const [connectorReady, setConnectorReady] = useState(connector?.account !== undefined);
  const canAlwaysAllow = request.allowAlways === true || connectorRule !== undefined;
  const [acceptedDecision, setAcceptedDecision] = useState<typeof decision>();
  const effectiveDecision = decision ?? acceptedDecision;
  const botSlug = message.author.kind === 'bot' ? message.author.slug : undefined;
  const cardChannelId = sourceChannelId ?? 'dm-' + botSlug;
  const [status, setStatus] = useState<
    'loading' | 'pending' | 'expired' | 'stopped' | 'decided' | 'unavailable'
  >(decision === undefined ? 'loading' : 'decided');
  const [busy, setBusy] = useState(false);
  const [busyChoice, setBusyChoice] = useState<typeof decision>();
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const [error, setError] = useState<string | undefined>();
  const [executionState, setExecutionState] = useState<ToolApprovalExecutionState | undefined>();
  const [retry, setRetry] = useState(0);
  const [expiresAt, setExpiresAt] = useState<string>();
  const [shellSuggestions, setShellSuggestions] = useState<WireShellApprovalSuggestions>();
  const [now, setNow] = useState(() => Date.now());
  const target = useRef(companionTarget);
  target.current = companionTarget;
  const mounted = useRef(false);
  const submitting = useRef(false);
  const qualified = (): boolean => {
    const current = target.current;
    return (
      current !== undefined &&
      current.live &&
      current.botSlug === botSlug &&
      current.channelId === cardChannelId &&
      current.sessionId === request.sessionId &&
      current.callId === request.callId
    );
  };
  const approvalMount = useMountedResource<HTMLDivElement>(() => {
    mounted.current = true;
    if (effectiveDecision !== undefined) setStatus('decided');
    let active = true;
    let loaded = false;
    const assignment = request.role === 'assignment';
    if (effectiveDecision === undefined) {
      setStatus('loading');
      setError(undefined);
    }
    const refresh = async () => {
      try {
        if (
          actions.toolApprovalState === undefined &&
          assignment &&
          actions.toolApprovalExecutionState !== undefined
        ) {
          try {
            const value = await actions.toolApprovalExecutionState(cardChannelId, message.id);
            if (active) setExecutionState(value);
          } catch (error) {
            if (active && !isReadTimeout(error)) setExecutionState(undefined);
          }
        }
        if (!active || (effectiveDecision !== undefined && actions.toolApprovalState === undefined))
          return;
        const snapshot = await (actions.toolApprovalState?.(cardChannelId, message.id) ??
          actions.toolApprovalStatus(cardChannelId, message.id).then((status) => ({
            status,
            expiresAt: undefined,
            execution: undefined,
            shellSuggestions: undefined,
          })));
        if (!active) return;
        loaded = true;
        if (assignment && actions.toolApprovalState !== undefined)
          setExecutionState(snapshot.execution);
        if (effectiveDecision === undefined) {
          setStatus((current) =>
            current === 'expired' || current === 'stopped' || current === 'decided'
              ? current
              : snapshot.status,
          );
          setExpiresAt(snapshot.expiresAt);
          setShellSuggestions(snapshot.shellSuggestions);
        }
        if (
          snapshot.status !== 'pending' &&
          (!assignment || snapshot.execution === 'settled' || snapshot.execution === 'needs-repair')
        )
          stop();
      } catch {
        if (active && !loaded && effectiveDecision === undefined)
          setStatus((current) => (current === 'loading' ? 'unavailable' : current));
      }
    };
    const watching = botSlug !== undefined && (assignment || effectiveDecision === undefined);
    const stop = watching
      ? observeHostResource(
          (change) =>
            change.resource === 'tool-approval' &&
            change.channelId === cardChannelId &&
            change.messageId === message.id,
          refresh,
          host ?? actions.requestHost?.(),
          (invalidate) => subscribeWorkspaceGrantChanges(botSlug, invalidate, actions),
        )
      : () => {};
    return () => {
      active = false;
      mounted.current = false;
      stop();
    };
  }, [
    actions,
    botSlug,
    cardChannelId,
    effectiveDecision,
    host,
    message.id,
    request.role,
    companionTarget?.live,
    retry,
    surface,
  ]);
  const countdown =
    status === 'pending' && effectiveDecision === undefined && expiresAt !== undefined
      ? approvalCountdown(expiresAt, now)
      : undefined;
  const countdownMount = useMountedResource<HTMLElement>(() => {
    if (expiresAt === undefined) return;
    const next = approvalCountdown(expiresAt, Date.now());
    if (next === undefined) return;
    const timer = setTimeout(
      () => {
        const at = Date.now();
        if (approvalCountdown(expiresAt, at) === undefined) setStatus('expired');
        else setNow(at);
      },
      Math.min(next.nextTick, 60_000),
    );
    return () => clearTimeout(timer);
  }, [expiresAt, now]);
  const viewOnly = message.approval?.masked === false && message.approval.canDecide === false;
  const actionable = status === 'pending' && effectiveDecision === undefined && !viewOnly;
  const focusMount = useMountedResource<HTMLDivElement>(
    (node) => {
      if (companionTarget !== undefined || surface === 'activity') return;
      const active = document.activeElement;
      if (active === null || active === document.body)
        node.closest<HTMLElement>('.bh-tool-approval-card')?.focus({ preventScroll: true });
    },
    [companionTarget, surface],
  );
  const decide = (
    outcome:
      | 'allowed-once'
      | 'allowed-always-tool'
      | 'allowed-always-exact'
      | 'allowed-always-prefix'
      | 'allowed-always-all'
      | 'rejected',
    rule?: ShellPrefixApproval,
    report?: (cause: unknown) => void,
    choice?: ConnectorRequestChoice,
  ): void => {
    if (botSlug === undefined || submitting.current || !actionable) return;
    if (connector !== undefined && choice === undefined) return;
    if (companionTarget && !qualified()) return;
    setBusy(true);
    setBusyChoice(outcome);
    setBusyConnector(choice);
    setError(undefined);
    const channelId = cardChannelId;
    if (
      !hostScoped &&
      !companionTarget &&
      surface !== 'activity' &&
      store.getSnapshot().selection?.kind !== 'inbox' &&
      store.getSnapshot().conversation.channel?.id !== channelId
    ) {
      setError(t('approval.channelChanged'));
      setBusy(false);
      return;
    }
    submitting.current = true;
    const submit = async (): Promise<void> => {
      if (companionTarget || surface === 'activity') {
        const current = await actions.toolApprovalStatus(channelId, message.id);
        if (!mounted.current || (companionTarget !== undefined && !qualified())) return;
        if (current !== 'pending') {
          setStatus(current);
          return;
        }
      }
      if (choice !== undefined)
        await actions.connectorRequestDecide!(channelId, message.id, choice);
      else
        await (rule === undefined
          ? actions.decideToolApproval(channelId, message.id, outcome)
          : actions.decideToolApproval(channelId, message.id, outcome, rule));
      if (mounted.current) {
        if (choice !== undefined) setConnectorChoice(choice);
        setAcceptedDecision(outcome);
        setStatus('decided');
      }
    };
    void submit()
      .then(
        () => undefined,
        (cause: unknown) => {
          return actions.toolApprovalStatus(channelId, message.id).then(
            (latest) => {
              if (!mounted.current) return;
              setStatus(latest);
              if (latest === 'pending' && report !== undefined) {
                setError(undefined);
                report(cause);
              } else
                setError(
                  latest !== 'pending'
                    ? undefined
                    : rule === undefined
                      ? errorMessage(cause)
                      : shellScopeErrorText(cause, t),
                );
            },
            () => {
              if (!mounted.current) return;
              setStatus('unavailable');
              setError(errorMessage(cause));
            },
          );
        },
      )
      .finally(() => {
        submitting.current = false;
        if (mounted.current) setBusy(false);
      });
  };
  const disabled = busy || !actionable || (companionTarget !== undefined && !qualified());
  const decideConnector = (choice: ConnectorRequestChoice): void =>
    decide(choice === 'deny' ? 'rejected' : 'allowed-once', undefined, undefined, choice);
  const scopeMenu = useShellScopeMenu({
    suggestions: shellSuggestions,
    toolName: request.toolName,
    enabled: canAlwaysAllow && actionable,
    busy,
    t,
    onDecide: (decision, report) =>
      decide(
        decision.outcome,
        decision.outcome === 'allowed-always-prefix' ? decision.rule : undefined,
        report,
      ),
  });
  const selectedChoice =
    effectiveDecision === undefined ||
    effectiveDecision === 'allowed-once' ||
    effectiveDecision === 'rejected'
      ? effectiveDecision
      : 'allowed-always-tool';
  const onKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    if (surface === 'activity') return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing) return;
    const target = event.target as HTMLElement;
    if (!event.currentTarget.contains(target)) return;
    if (
      target.closest(
        'input, textarea, select, [contenteditable="true"], [data-approval-preset]',
      ) !== null
    )
      return;
    if (!actionable) return;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (disabled) return;
    const onCard = target === event.currentTarget;
    if (connector !== undefined) {
      if (key === 'n' || key === 'Escape') decideConnector('deny');
      else if (connectorReady && (key === 'y' || (key === 'Enter' && onCard)))
        decideConnector('once');
      else if (connectorReady && key === 'a') decideConnector('persistent');
      else return;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if ((key === 'y' || (key === 'Enter' && onCard)) && imPlatform === undefined)
      decide('allowed-once');
    else if (key === 'n' || key === 'Escape') decide('rejected');
    else if (key === 'a' && canAlwaysAllow) decide('allowed-always-tool');
    else return;
    event.preventDefault();
    event.stopPropagation();
  };
  const compact = companionTarget !== undefined;
  const size = compact ? 'sm' : 'md';
  const summary = approvalSummary(request.toolName, request.input);
  const botCreate =
    request.toolName === 'bot_create' || request.toolName === 'deepseekbot create'
      ? botCreateArgs(request.input)
      : undefined;
  const category = t(
    connector !== undefined || connectorAction !== undefined
      ? 'approval.category.connector'
      : memoryEdit !== undefined
        ? 'approval.category.memory'
        : botCreate !== undefined
          ? 'approval.category.bot'
          : request.toolName === 'bash' || request.toolName === 'shell'
            ? 'approval.category.terminal'
            : summary.file !== undefined
              ? 'approval.category.file'
              : request.toolName.startsWith('browser')
                ? 'approval.category.browser'
                : scene?.kind === 'skill'
                  ? 'approval.skill.category'
                  : 'approval.category.tool',
  );
  const sentence =
    (connectorAction === undefined ? undefined : connectorActionSentence(connectorAction, t)) ??
    (imPlatform === undefined
      ? undefined
      : t('appSetup.requestPlatform', { platform: externalPlatformLabel(imPlatform, t) })) ??
    (memoryEdit === undefined
      ? undefined
      : t('approval.summaryMemory', { name: memoryBot ?? memoryEdit.target })) ??
    (botCreate === undefined
      ? undefined
      : t('approval.botCreate.summary', { name: botCreate.displayName })) ??
    (scene === undefined ? undefined : requestSceneSentence(scene, t)) ??
    sourceBlockSentence(request.toolName, request.input, t) ??
    summary.description ??
    (summary.command !== undefined
      ? t('approval.summaryCommand')
      : summary.file !== undefined
        ? t('approval.summaryFile')
        : t('approval.summaryTool', { tool: request.toolName }));
  const preview =
    summary.command !== undefined ? (
      <code {...hooked('bh-tool-approval-line', styles.well, styles.preview)}>
        {summary.command}
      </code>
    ) : summary.file !== undefined ? (
      <span {...hooked('bh-tool-approval-line', styles.well, styles.preview)}>
        <code>{memoryEdit?.label ?? summary.file.path}</code>{' '}
        <span {...stylex.props(styles.added)} data-kind="add">
          +{summary.file.added}
        </span>{' '}
        <span {...stylex.props(styles.removed)} data-kind="remove">
          −{summary.file.removed}
        </span>
      </span>
    ) : null;
  const soon = countdown !== undefined && countdown.key !== 'approval.expiresInHours';
  const settled =
    effectiveDecision !== undefined
      ? effectiveDecision === 'rejected'
        ? 'denied'
        : effectiveDecision === 'allowed-once'
          ? 'allowed'
          : 'remembered'
      : status === 'expired' || status === 'stopped'
        ? status
        : undefined;
  const scope =
    effectiveDecision !== undefined || actionable
      ? connectorRule !== undefined
        ? connectorRuleScope(connectorRule, t, TIP_ACTIONS)
        : canAlwaysAllow
          ? t(
              secretCli
                ? 'approval.allowKindRisk'
                : request.toolName === 'secret_mcp_connect'
                  ? 'approval.alwaysServiceScope'
                  : 'approval.alwaysToolScope',
              { tool: request.toolName },
            )
          : t(
              request.connectorRuleOff === undefined
                ? 'approval.alwaysUnavailable'
                : `approval.alwaysOff.${request.connectorRuleOff}`,
            )
      : undefined;
  const effects =
    request.effects === undefined
      ? undefined
      : `${t(`approval.effect.changes.${request.effects.changes}`)} · ${t(`approval.effect.reach.${request.effects.reach}`)}`;
  const origin = `${request.role === 'assignment' ? t('approval.assignment') : t('approval.orchestrator')} · ${request.toolName}`;
  const review =
    request.approvalReview === undefined
      ? undefined
      : request.approvalReview.kind === 'template-unavailable'
        ? t('autoApproval.unavailable')
        : request.approvalReview.fallback === undefined
          ? request.approvalReview.reason
          : t('autoApproval.reviewUnavailable');
  const secretRisk =
    canAlwaysAllow && (secretCli || request.toolName === 'secret_mcp_connect') ? scope : undefined;
  const hostAccess =
    message.approval?.masked === false && message.approval.opaque
      ? t('approval.opaqueWarning')
      : undefined;
  const info = (
    connector !== undefined
      ? [origin, review, hostAccess]
      : memoryEdit === undefined
        ? [
            origin,
            t('approval.cwd', { path: request.cwd }),
            effects,
            review,
            secretRisk === undefined ? scope : undefined,
            hostAccess,
          ]
        : [
            `${memoryBot ?? memoryEdit.target} · ${memoryEdit.label}${request.toolName === 'deepseekbot memory-save' ? ` @ ${memoryEdit.base}` : ''}`,
            effects,
            origin,
            review,
            scope !== undefined && canAlwaysAllow ? t('approval.alwaysMemoryScope') : scope,
            hostAccess,
          ]
  )
    .filter((line) => line !== undefined && line !== '')
    .join('\n');
  const details =
    memoryEdit !== undefined ? (
      <ApprovalInput
        toolName={request.toolName}
        input={request.input}
        t={t}
        caption={false}
        label={false}
        compact={compact}
      />
    ) : open ? (
      <div id={detailsId} {...hooked('bh-tool-approval-details-body', styles.group)}>
        <ApprovalInput
          toolName={request.toolName}
          input={
            connectorAction === undefined && scene === undefined
              ? request.input
              : visibleInput(request.input)
          }
          t={t}
          caption={summary.description === undefined}
          whole={connectorAction !== undefined || scene !== undefined}
          compact={compact}
        />
        {scope === undefined || connectorAction === undefined ? null : (
          <div {...hooked('bh-tool-approval-rule', styles.caption, local.lines)}>
            {connectorRule === undefined ? scope : connectorRuleScope(connectorRule, t)}
          </div>
        )}
        <div {...stylex.props(styles.caption)}>
          {t(
            request.toolName === 'channel_attachment_open'
              ? 'approval.originalRisk'
              : botCreate !== undefined
                ? 'approval.botCreateRisk'
                : request.toolName === 'secret_cli'
                  ? 'approval.secretCliRisk'
                  : request.toolName === 'secret_mcp_connect'
                    ? 'approval.secretMcpRisk'
                    : 'approval.risk',
          )}
        </div>
      </div>
    ) : null;
  const onCardClick = (event: MouseEvent<HTMLElement>): void => {
    const target = event.target as HTMLElement;
    if (!event.currentTarget.contains(target)) return;
    if (
      target.closest(
        'button, a, input, textarea, select, label, [role="group"], [data-approval-preset], [data-mail], [data-scene], .bh-tool-approval-details-body',
      ) !== null
    )
      return;
    if ((window.getSelection()?.toString() ?? '') !== '' || memoryEdit !== undefined) return;
    setOpen((current) => !current);
  };
  return (
    <RequestCard
      cardRef={approvalMount}
      hook="bh-tool-approval-card"
      focusable
      width={compact ? 'compact' : surface === 'activity' ? 'fill' : 'sized'}
      inset={surface === 'activity'}
      data-compact={compact || undefined}
      tabIndex={actionable ? 0 : undefined}
      aria-label={actionable ? t('approval.requestTitle') : undefined}
      aria-keyshortcuts={
        actionable && surface !== 'activity'
          ? connector !== undefined
            ? connectorReady
              ? 'Y Enter N Escape A'
              : 'N Escape'
            : canAlwaysAllow
              ? 'Y Enter N Escape A'
              : 'Y Enter N Escape'
          : undefined
      }
      data-open={open || undefined}
      onKeyDown={onKeyDown}
      onClick={onCardClick}
    >
      <RequestHeading
        urgent={countdown?.urgent === true}
        pendingRef={countdownMount}
        info={<InfoTip label={t('approval.details')} text={info} />}
        pending={
          !actionable ? undefined : countdown !== undefined && soon ? (
            <time dateTime={expiresAt} title={new Date(expiresAt!).toLocaleString()}>
              {t(countdown.key, { count: String(countdown.count) })}
            </time>
          ) : (
            <span
              title={expiresAt === undefined ? undefined : new Date(expiresAt).toLocaleString()}
            >
              {t('approval.outcome.pending')}
            </span>
          )
        }
      >
        {category}
      </RequestHeading>
      {connector !== undefined ? (
        <ConnectorRequestSubject
          request={connector}
          origin={request.connectorRequestOrigin}
          live={actionable}
          actions={actions}
          onReady={setConnectorReady}
          t={t}
        />
      ) : (
        <>
          {memoryEdit !== undefined ? (
            <div {...hooked('bh-request-summary', styles.group)}>
              <span {...hooked('bh-tool-approval-sentence', styles.prompt)}>{sentence}</span>
              {preview}
            </div>
          ) : (
            <Button
              type="button"
              className="bh-request-summary"
              xstyle={styles.summary}
              aria-expanded={open}
              aria-controls={open ? detailsId : undefined}
              title={t(open ? 'approval.hideDetails' : 'approval.showDetails')}
              onClick={() => setOpen((current) => !current)}
            >
              <span {...hooked('bh-tool-approval-sentence', styles.prompt)}>{sentence}</span>
              {preview}
            </Button>
          )}
          {connectorAction === undefined ? null : (
            <ConnectorActionSubject
              summary={connectorAction}
              logos={actions.connectorLogos}
              onShowCall={() => setOpen(true)}
              t={t}
            />
          )}
          {scene === undefined ? null : (
            <RequestSceneSubject scene={scene} onShowCall={() => setOpen(true)} t={t} />
          )}
          {botCreate === undefined ? null : (
            <BotCreateApprovalPreview
              args={botCreate}
              preview={request.botCreatePreview}
              compact={!open}
              t={t}
            />
          )}
          {request.effects?.changes !== 'irreversible' || memoryEdit !== undefined ? null : (
            <div {...hooked('bh-tool-approval-effects', styles.caption)}>{effects}</div>
          )}
          {details}
        </>
      )}
      {executionState === 'waiting-human' ||
      executionState === 'waiting-capacity' ||
      executionState === 'needs-repair' ? (
        <div role="status" {...stylex.props(styles.caption)}>
          {t(
            executionState === 'waiting-human'
              ? 'approval.waitingHumanCapacity'
              : executionState === 'waiting-capacity'
                ? 'approval.waitingCapacity'
                : 'approval.needsRepair',
          )}
        </div>
      ) : null}
      {secretRisk === undefined ? null : (
        <div {...hooked('bh-tool-approval-scope', styles.caption)}>{secretRisk}</div>
      )}
      {settled !== undefined && connector !== undefined ? (
        <RequestOutcome outcome={settled}>
          {t(
            settled === 'denied'
              ? 'approval.connector.declined'
              : settled === 'expired' || settled === 'stopped'
                ? `approval.outcome.${settled}`
                : connectorChoice === 'persistent'
                  ? 'approval.connector.turnedOn'
                  : connectorChoice === 'once'
                    ? 'approval.connector.allowedOnce'
                    : 'approval.connector.allowed',
          )}
        </RequestOutcome>
      ) : settled !== undefined ? (
        <RequestOutcome
          outcome={settled}
          title={t(
            settled === 'denied'
              ? 'approval.rejected'
              : settled === 'allowed'
                ? 'approval.approved'
                : settled === 'expired'
                  ? 'approval.expired'
                  : settled === 'stopped'
                    ? 'approval.stopped'
                    : request.toolName === 'secret_mcp_connect'
                      ? 'approval.serverRemembered'
                      : 'approval.ruleSaved',
          )}
        >
          {category + ' · ' + t(`approval.outcome.${settled}`)}
        </RequestOutcome>
      ) : null}
      {connector !== undefined && actionable ? (
        <ActionGroup groupRef={focusMount} className="bh-tool-approval-actions" stack>
          {connectorReady ? (
            <>
              <ActionButton
                pill
                tone="primary"
                size={size}
                disabled={disabled}
                busy={busy && busyConnector === 'persistent'}
                onClick={() => decideConnector('persistent')}
              >
                {t('approval.connector.turnOn')}
              </ActionButton>
              <ActionButton
                pill
                size={size}
                disabled={disabled}
                busy={busy && busyConnector === 'once'}
                onClick={() => decideConnector('once')}
              >
                {t('approval.connector.once')}
              </ActionButton>
            </>
          ) : (
            <ActionButton
              pill
              tone="primary"
              icon="settings"
              size={size}
              disabled={disabled}
              onClick={() => openSettingsSection('connectors')}
            >
              {t('approval.connector.openSettings')}
            </ActionButton>
          )}
          <ActionButton
            pill
            size={size}
            tone="danger"
            disabled={disabled}
            busy={busy && busyConnector === 'deny'}
            onClick={() => decideConnector('deny')}
          >
            {t('approval.connector.no')}
          </ActionButton>
        </ActionGroup>
      ) : connector !== undefined ? (
        viewOnly && status === 'pending' && effectiveDecision === undefined ? (
          <div role="status" data-approval-view-only="" {...stylex.props(styles.caption)}>
            {t('approval.viewOnly')}
          </div>
        ) : status === 'loading' || status === 'unavailable' ? (
          <div role="status" {...stylex.props(styles.caption)}>
            {t(status === 'loading' ? 'approval.loading' : 'companion.requestUnavailable')}
          </div>
        ) : null
      ) : effectiveDecision !== undefined || actionable ? (
        <ActionGroup groupRef={focusMount} className="bh-tool-approval-actions" stack>
          {imPlatform && botSlug && actions.messagingIdentity && actionable ? (
            <ImConnectAction
              actions={{ ...actions, messagingIdentity: actions.messagingIdentity }}
              botSlug={botSlug}
              channelId={cardChannelId}
              messageId={message.id}
              platform={imPlatform}
              size={size}
              disabled={disabled}
              approve={() => decide('allowed-once')}
              accepted={() => {
                setAcceptedDecision('allowed-once');
                setStatus('decided');
              }}
              t={t}
            />
          ) : imPlatform === undefined ? (
            <ActionButton
              pill
              tone="primary"
              size={size}
              disabled={disabled}
              aria-pressed={selectedChoice === 'allowed-once'}
              busy={busy && busyChoice === 'allowed-once'}
              onClick={() => decide('allowed-once')}
            >
              {t('approval.allowOnce')}
            </ActionButton>
          ) : null}
          {imPlatform === undefined ? (
            <ActionButton
              pill

              size={size}
              disabled={disabled || !canAlwaysAllow}
              aria-pressed={selectedChoice === 'allowed-always-tool'}
              busy={busy && busyChoice !== undefined && busyChoice.startsWith('allowed-always')}
              {...scopeMenu.trigger}
              onClick={() => {
                if (!scopeMenu.consumeClick()) decide('allowed-always-tool');
              }}
            >
              {t('approval.allowAlways')}
            </ActionButton>
          ) : null}
          <ActionButton
            pill

            size={size}
            tone="danger"
            disabled={disabled}
            aria-pressed={selectedChoice === 'rejected'}
            busy={busy && busyChoice === 'rejected'}
            onClick={() => decide('rejected')}
          >
            {t('approval.reject')}
          </ActionButton>
        </ActionGroup>
      ) : viewOnly && status === 'pending' && effectiveDecision === undefined ? (
        <div role="status" data-approval-view-only="" {...stylex.props(styles.caption)}>
          {t('approval.viewOnly')}
        </div>
      ) : status === 'loading' || status === 'unavailable' ? (
        <div role="status" {...stylex.props(styles.caption)}>
          {t(status === 'loading' ? 'approval.loading' : 'companion.requestUnavailable')}
        </div>
      ) : null}
      {scopeMenu.overlay}
      {actionable &&
      botSlug !== undefined &&
      connector === undefined &&
      imPlatform === undefined ? (
        <ApprovalPresetPicker botSlug={botSlug} actions={actions} manage={!hostScoped} t={t} />
      ) : null}
      {status === 'unavailable' ? (
        <ActionGroup>
          <ActionButton
            icon="refresh"
            pill

            disabled={companionTarget !== undefined && !qualified()}
            onClick={() => setRetry((value) => value + 1)}
          >
            {t('companion.retryRequest')}
          </ActionButton>
        </ActionGroup>
      ) : null}
      {error === undefined ? null : (
        <div {...stylex.props(styles.caption, styles.error)} role="alert">
          {error}
        </div>
      )}
    </RequestCard>
  );
}
