import { toolEffectLabels } from '../../../../../packages/core/src/workspaces/tool-effect-labels';
import { useCallback, useRef, useState } from 'react';
import { View, type ViewInstance } from 'react-native';

import type { CardResolution } from '@botharness/host-client/conversation';
import {
  approvalCommand,
  previewInput,
  readableInput,
  type ApprovalChoice,
  type ApprovalContent,
  type ApprovalRequest,
  type DecisionResult,
} from '@botharness/host-client/requests';
import type { ShellPrefixApproval, ToolApprovalOutcome } from '@botharness/host-protocol/wire';
import { approvalFileChange } from '@botharness/host-client/shared/approval-diff';
import {
  connectorRequestView,
  type ConnectorRequestChoice,
} from '@botharness/host-client/shared/connector-request';
import { alwaysNote, executionNote, expiryLabel, highRisk, riskNote } from '../approval-note';
import { useMounted } from '../mounted';
import { Button } from '../primitives/button';
import { errorText } from '../request-parts';
import { haptic } from '../haptics';
import { useStrings, t, locale } from '../strings';
import {
  connectorActionUnread,
  visibleInput,
} from '@botharness/host-client/shared/connector-action';
import { homeShortPath, toolDisplayName } from '@botharness/host-client/shared/host-place';
import { imConnectPlatform } from '@botharness/host-client/shared/im-connect';
import { ConnectorActionDetails } from './connector-action-details';
import { RequestSceneSubject, requestScene, requestSceneTitle } from './request-scene';
import {
  connectorActionFolded,
  connectorActionMail,
  connectorActionSentence,
} from './connector-action-lines';
import {
  ActionCard,
  CardButtons,
  CardEmbed,
  CardNote,
  CardPreview,
  DetailRow,
} from './action-card';
import type { CardLineTone } from './card-line';
import {
  ConnectorAccountBlock,
  ConnectorReasonBlock,
  ConnectorSourceBlock,
  ImConnectBlock,
  connectorRequestName,
  requestBotName,
} from './connect-request';
import type { RequestAsker } from './request-mark';
import { FileDiff } from './approval-diff';
import type { BubbleGroup } from './bubble-shape';
import type { ApprovalPresetPort } from './approval-preset';
import { ApprovalPresetRow } from './approval-preset-row';
import { ContextMenuArea, nativeContextMenu } from '../primitives/context-menu';
import { showActionMenu } from '../primitives/app-dialog';
import {
  shellScopeActions,
  shellScopeErrorText,
  shellScopeMenu,
  type CustomShellScope,
} from './shell-scope-actions';
import { ShellScopeSheet } from './shell-scope-sheet';
import { ImConnectActions, type ImConnectPort } from './im-connect-actions';

export interface ApprovalCardPort {
  load(): Promise<ApprovalRequest>;
  decide(outcome: ApprovalChoice, rule?: ShellPrefixApproval): Promise<DecisionResult>;
  decideConnector?(choice: ConnectorRequestChoice): Promise<DecisionResult>;
  imConnect?: ImConnectPort;
}

type Phase =
  | { kind: 'known' }
  | { kind: 'loading' }
  | { kind: 'failed' }
  | {
      kind: 'pending';
      request: ApprovalRequest;
      busy?: ApprovalChoice;
      error?: string;
    }
  | {
      kind: 'settled';
      request: ApprovalRequest;
      status: 'decided' | 'expired' | 'stopped';
      outcome?: ToolApprovalOutcome;
      mine: boolean;
      label?: string;
    };

type Line = { text: string; tone: CardLineTone };

const LABEL_LIMIT = 80;

function requestLabel(request: ApprovalContent): string {
  if (request.connectorAction !== undefined)
    return connectorActionSentence(request.connectorAction);
  const connector = connectorRequestView(request);
  if (connector !== undefined && connector.name !== '') return connectorRequestName(connector);
  const platform = imConnectPlatform(request.toolName, request.input);
  if (platform !== undefined) return t.imApps.platform(platform);
  const command = approvalCommand(request.toolName, request.input);
  if (command === undefined) return requestSceneTitle(requestScene(request)) ?? request.toolName;
  return briefCommand(command);
}

function loadedPhase(request: ApprovalRequest): Phase {
  return request.status === 'pending'
    ? { kind: 'pending', request }
    : {
        kind: 'settled',
        request,
        status: request.status,
        mine: false,
        label: requestLabel(request),
        ...(request.outcome === undefined ? {} : { outcome: request.outcome }),
      };
}

export function approvalCategory(request: ApprovalContent): string {
  if (imConnectPlatform(request.toolName, request.input) !== undefined)
    return t.chatPlatform.category;
  if (request.connectorAction !== undefined || connectorRequestView(request) !== undefined)
    return t.connector.category;
  return requestScene(request)?.kind === 'skill' ? t.scene.skill : t.toolCategory(request.toolName);
}

function briefCommand(command: string): string {
  const first = command.split('\n', 1)[0]!.trim();
  return first.length <= LABEL_LIMIT && first.length === command.trim().length
    ? first
    : `${first.slice(0, LABEL_LIMIT).trimEnd()}…`;
}

function outcomeTone(outcome: ToolApprovalOutcome | undefined): CardLineTone {
  if (outcome === undefined) return 'subtle';
  return outcome === 'rejected' ? 'danger' : 'success';
}

function outcomeLabel(outcome: ToolApprovalOutcome, chatPlatform: boolean): string {
  if (!chatPlatform) return t.cardOutcome[outcome];
  return outcome === 'rejected'
    ? t.chatPlatform.outcome.declined
    : t.chatPlatform.outcome.connected;
}

function settledLine(
  subject: string,
  phase: Phase,
  resolution: Extract<CardResolution, { kind: 'tool-approval' }> | undefined,
  decidedHere: boolean,
  chatPlatform: boolean,
): Line | undefined {
  const state = (outcome: ToolApprovalOutcome | undefined, elsewhere: boolean): Line => {
    const label = outcome === undefined ? t.cardDecided : outcomeLabel(outcome, chatPlatform);
    return {
      text: t.cardLine(subject, elsewhere && !decidedHere ? t.elsewhere(label) : label),
      tone: outcomeTone(outcome),
    };
  };
  if (phase.kind === 'settled' && phase.mine) return state(phase.outcome, false);
  if (resolution !== undefined) {
    if (phase.kind === 'pending' && phase.busy !== undefined)
      return state(resolution.outcome, false);
    return state(resolution.outcome, phase.kind !== 'known');
  }
  if (phase.kind !== 'settled') return undefined;
  if (phase.status === 'expired')
    return { text: t.cardLine(subject, t.cardExpired), tone: 'subtle' };
  if (phase.status === 'stopped')
    return { text: t.cardLine(subject, t.cardStopped), tone: 'subtle' };
  return state(phase.outcome, true);
}

interface ApprovalCardProps {
  port: ApprovalCardPort;
  asker?: RequestAsker;
  subject?: string;
  command?: string;
  content?: ApprovalContent;
  contentCleared?: boolean;
  resolution?: Extract<CardResolution, { kind: 'tool-approval' }>;
  decidedHere?: boolean;
  focused?: boolean;
  group?: BubbleGroup;
  wide?: boolean;
  alwaysAllow?: boolean;
  preset?: ApprovalPresetPort;
  onSettled?(result: DecisionResult): void;
}

export function ApprovalCard(props: ApprovalCardProps) {
  return <ApprovalCardContent key={props.contentCleared ? 'cleared' : 'available'} {...props} />;
}

function ApprovalCardContent({
  port,
  asker,
  subject,
  command,
  content,
  contentCleared = false,
  resolution,
  decidedHere = false,
  focused = false,
  wide = false,
  alwaysAllow = true,
  preset,
  onSettled,
}: ApprovalCardProps) {
  const t = useStrings();
  const known = useRef(contentCleared || resolution !== undefined);
  const current = useRef({ port, pending: false, active: false });
  if (current.current.port !== port) {
    current.current = { port, pending: false, active: false };
    known.current = contentCleared || resolution !== undefined;
  }
  const submission = current.current;
  const [phase, setPhase] = useState<Phase>(
    known.current ? { kind: 'known' } : { kind: 'loading' },
  );
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [customScope, setCustomScope] = useState<CustomShellScope>();
  const [connectorChoice, setConnectorChoice] = useState<ConnectorRequestChoice>();
  const [pendingChoice, setPendingChoice] = useState<ConnectorRequestChoice>();

  const load = useCallback(async () => {
    if (contentCleared) return;
    setPhase({ kind: 'loading' });
    try {
      const request = await port.load();
      if (!submission.active || current.current !== submission) return;
      setPhase(loadedPhase(request));
    } catch {
      if (!submission.active || current.current !== submission) return;
      setPhase({ kind: 'failed' });
    }
  }, [contentCleared, port, submission]);

  const mount = useMounted<ViewInstance>(() => {
    submission.active = true;
    if (!known.current) void load();
    return () => {
      submission.active = false;
    };
  }, [load, submission]);

  const live = phase.kind === 'pending' || phase.kind === 'settled' ? phase.request : undefined;
  const request = contentCleared ? undefined : (live ?? content);
  const tool = contentCleared ? '' : (request?.toolName ?? subject ?? '');
  const label =
    request === undefined
      ? contentCleared || command === undefined
        ? tool
        : briefCommand(command)
      : requestLabel(request);
  const action = request?.connectorAction;
  const platform = request === undefined ? undefined : imConnectPlatform(tool, request.input);
  const line = settledLine(label, phase, resolution, decidedHere, platform !== undefined);
  const scene = request === undefined ? undefined : requestScene(request);
  const category = request === undefined ? t.toolCategory(tool) : approvalCategory(request);
  const title =
    platform !== undefined
      ? t.chatPlatform.join(requestBotName(asker), t.imApps.platform(platform))
      : action === undefined
        ? (requestSceneTitle(scene) ?? t.runTool(tool))
        : connectorActionSentence(action);
  if (request === undefined)
    return (
      <View ref={mount}>
        <ActionCard
          category={category}
          title={title}
          focused={focused}
          wide={wide}
          busy={phase.kind === 'loading' && resolution === undefined}
          {...(phase.kind === 'known' || resolution !== undefined
            ? { error: t.cardContentUnavailable }
            : phase.kind === 'failed'
              ? { error: t.cardLoadFailed }
              : {})}
        >
          {line === undefined ? null : (
            <CardNote testID="approval-result" live>
              {line.text}
            </CardNote>
          )}
          {contentCleared || resolution !== undefined ? null : (
            <CardButtons>
              <Button
                testID="approval-retry"
                symbol="refresh"
                label={t.tryAgain}
                onPress={() => void load()}
              />
            </CardButtons>
          )}
        </ActionCard>
      </View>
    );
  const viewOnly = phase.kind === 'pending' && phase.request.canDecide === false;
  const actionable = phase.kind === 'pending' && resolution === undefined && !viewOnly;
  const busy = phase.kind === 'pending' ? phase.busy : undefined;
  const outcome =
    phase.kind === 'settled' && phase.mine
      ? phase.outcome
      : (resolution?.outcome ?? (phase.kind === 'settled' ? phase.outcome : undefined));
  const selected =
    outcome === 'allowed-always-exact' ||
    outcome === 'allowed-always-prefix' ||
    outcome === 'allowed-always-all'
      ? 'allowed-always-tool'
      : outcome;
  const submit = async (
    outcome: ApprovalChoice,
    send: () => Promise<DecisionResult>,
    {
      rethrow = false,
      choice,
      failure,
    }: { rethrow?: boolean; choice?: ConnectorRequestChoice; failure?: string } = {},
  ): Promise<boolean> => {
    if (
      phase.kind !== 'pending' ||
      submission.pending ||
      !submission.active ||
      current.current !== submission ||
      resolution !== undefined
    )
      return false;
    submission.pending = true;
    setPhase({ kind: 'pending', request: phase.request, busy: outcome });
    try {
      const result = await send();
      if (!submission.active || current.current !== submission) return true;
      if (result === 'accepted') {
        if (choice !== undefined) setConnectorChoice(choice);
        haptic(outcome === 'rejected' ? 'deny' : 'approve');
        setPhase({
          kind: 'settled',
          request: phase.request,
          status: 'decided',
          outcome,
          mine: true,
          label: requestLabel(request),
        });
        onSettled?.(result);
        return true;
      }
      const now = await port.load().catch(() => undefined);
      if (!submission.active || current.current !== submission) return true;
      setPhase({
        kind: 'settled',
        request: now ?? phase.request,
        status: now?.status === 'stopped' ? 'stopped' : result,
        mine: false,
        label: requestLabel(request),
        ...(now?.outcome === undefined ? {} : { outcome: now.outcome }),
      });
      onSettled?.(result);
      return true;
    } catch (error) {
      if (!submission.active || current.current !== submission) return false;
      submission.pending = false;
      if (rethrow) {
        setPhase({ kind: 'pending', request: phase.request });
        throw error;
      }
      setPhase({
        kind: 'pending',
        request: phase.request,
        error: failure ?? shellScopeErrorText(error) ?? `${t.decideFailed} ${errorText(error)}`,
      });
      return false;
    }
  };
  const decide = (
    outcome: ApprovalChoice,
    rule?: ShellPrefixApproval,
    rethrow = false,
    choice?: ConnectorRequestChoice,
  ) =>
    submit(
      outcome,
      () =>
        choice !== undefined && port.decideConnector !== undefined
          ? port.decideConnector(choice)
          : rule === undefined
            ? port.decide(outcome)
            : port.decide(outcome, rule),
      { rethrow, ...(choice === undefined ? {} : { choice }) },
    );
  const imConnect = port.imConnect;
  const endedIm = async () => {
    const now = await port.load().catch(() => undefined);
    if (
      now === undefined ||
      now.status === 'pending' ||
      !submission.active ||
      current.current !== submission
    )
      return false;
    setPhase(loadedPhase(now));
    return true;
  };
  const connectIm = async (id: string, confirmMove?: true) => {
    if (imConnect === undefined) return false;
    const done = await submit('allowed-once', () => imConnect.use(id, confirmMove), {
      failure: t.chatPlatform.accountChanged,
    });
    if (!done) await endedIm();
    return done;
  };
  const failIm = (error: string | undefined) =>
    setPhase((now) =>
      now.kind !== 'pending'
        ? now
        : error === undefined
          ? {
              kind: 'pending',
              request: now.request,
              ...(now.busy === undefined ? {} : { busy: now.busy }),
            }
          : { ...now, error },
    );
  const offerAlways = alwaysAllow && platform === undefined;
  const scopeActions =
    actionable && offerAlways && busy === undefined && request.allowAlways
      ? shellScopeActions(live?.shellSuggestions, request.toolName, {
          decide: (decision) =>
            void decide(
              decision.outcome,
              decision.outcome === 'allowed-always-prefix' ? decision.rule : undefined,
            ),
          custom: setCustomScope,
        })
      : [];
  const alwaysAllowButton = (
    <Button
      label={t.alwaysAllow}
      testID="approval-always-allow"
      variant="card-solid"
      disabled={!actionable || busy !== undefined || !request.allowAlways}
      selected={selected === 'allowed-always-tool'}
      busy={busy !== undefined && busy.startsWith('allowed-always')}
      onPress={() => void decide('allowed-always-tool')}
      {...(scopeActions.length === 0 || nativeContextMenu
        ? {}
        : {
            onLongPress: () => {
              haptic('menu');
              showActionMenu(t.shellScope.title, shellScopeMenu(scopeActions));
            },
          })}
    />
  );
  const connector = connectorRequestView(request);
  if (connector !== undefined) {
    const name = connector.name === '' ? t.connector.category : connectorRequestName(connector);
    const account = connector.account;
    const bot = requestBotName(asker);
    const decideConnector = (choice: ConnectorRequestChoice) => {
      setPendingChoice(choice);
      void decide(choice === 'deny' ? 'rejected' : 'allowed-once', undefined, false, choice);
    };
    const connectorLine =
      connectorChoice !== undefined && phase.kind === 'settled' && phase.mine
        ? { text: t.connector.outcome[connectorChoice], tone: outcomeTone(phase.outcome) }
        : line;
    const canDecideHere = port.decideConnector !== undefined;
    return (
      <View ref={mount}>
        <ActionCard
          category={t.connector.category}
          {...(actionable
            ? { status: expiryLabel(live?.expiresAt, Date.now()) ?? t.needsYou }
            : {})}
          title={bot === undefined ? t.connector.use(name) : t.connector.asks(bot, name)}
          focused={focused}
          wide={wide}
          {...(phase.kind === 'failed'
            ? { error: t.cardLoadFailed }
            : phase.kind === 'pending' && phase.error !== undefined
              ? { error: phase.error }
              : {})}
          busy={phase.kind === 'loading' && resolution === undefined}
          preview={<ConnectorAccountBlock request={connector} content={request} />}
        >
          <ConnectorReasonBlock reason={connector.reason} asker={asker} />
          <ConnectorSourceBlock content={request} />
          {account === undefined && actionable ? (
            <CardNote>{t.connector.connectOnComputer}</CardNote>
          ) : null}
          {connectorLine === undefined ? null : (
            <CardNote testID="approval-result" live>
              {connectorLine.text}
            </CardNote>
          )}
          {phase.kind !== 'failed' ? null : (
            <CardButtons>
              <Button
                testID="approval-retry"
                symbol="refresh"
                label={t.tryAgain}
                onPress={() => void load()}
              />
            </CardButtons>
          )}
          {viewOnly ? (
            <CardNote testID="approval-view-only" live>
              {t.viewOnly}
            </CardNote>
          ) : null}
          {viewOnly || !canDecideHere || !actionable ? null : (
            <CardButtons stack>
              {account === undefined ? null : (
                <>
                  <Button
                    label={t.connector.turnOn}
                    testID="connector-turn-on"
                    variant="card-solid"
                    tone="primary"
                    disabled={busy !== undefined}
                    busy={busy !== undefined && pendingChoice === 'persistent'}
                    onPress={() => decideConnector('persistent')}
                  />
                  <Button
                    label={t.connector.once}
                    testID="connector-once"
                    variant="card-solid"
                    disabled={busy !== undefined}
                    busy={busy !== undefined && pendingChoice === 'once'}
                    onPress={() => decideConnector('once')}
                  />
                </>
              )}
              <Button
                label={t.connector.no}
                testID="approval-deny"
                variant="card-solid"
                tone="danger"
                disabled={busy !== undefined}
                busy={busy !== undefined && pendingChoice === 'deny'}
                onPress={() => decideConnector('deny')}
              />
            </CardButtons>
          )}
        </ActionCard>
      </View>
    );
  }
  const rows = readableInput(request.input);
  const change = approvalFileChange(request.toolName, request.input);
  const shown = change === undefined ? approvalCommand(request.toolName, request.input) : undefined;
  const first =
    change !== undefined
      ? { label: '', value: `${change.path}  +${change.added} −${change.removed}` }
      : shown !== undefined
        ? { label: '', value: shown }
        : previewInput(request.input);
  const mailed = action !== undefined && connectorActionMail(action);
  const raw =
    (action !== undefined && !connectorActionUnread(action)) ||
    requestSceneTitle(scene) !== undefined ||
    first === undefined ||
    first.value === ''
      ? undefined
      : action === undefined
        ? first.value
        : visibleInput(first.value);
  const running = actionable && live !== undefined ? executionNote(live) : undefined;
  const effects =
    request.effects === undefined
      ? undefined
      : toolEffectLabels(request.effects, locale).join(' · ');
  const cardEffects = request.effects?.changes === 'irreversible' ? effects : undefined;
  return (
    <View ref={mount}>
      <ActionCard
        category={category}
        {...(actionable ? { status: expiryLabel(live?.expiresAt, Date.now()) ?? t.needsYou } : {})}
        title={title}
        focused={focused}
        wide={wide}
        {...(phase.kind === 'failed'
          ? { error: t.cardLoadFailed }
          : phase.kind === 'pending' && phase.error !== undefined
            ? { error: phase.error }
            : {})}
        busy={phase.kind === 'loading' && resolution === undefined}
        {...(platform !== undefined
          ? { preview: <ImConnectBlock platform={platform} asker={asker} /> }
          : action !== undefined || scene !== undefined || raw !== undefined
            ? {
                preview: (
                  <>
                    {action === undefined ? null : (
                      <ConnectorActionDetails
                        summary={action}
                        {...(mailed ? { onShowCall: () => setDetailsOpen(true) } : {})}
                      />
                    )}
                    {scene === undefined ? null : (
                      <CardEmbed>
                        <RequestSceneSubject scene={scene} />
                      </CardEmbed>
                    )}
                    {raw === undefined ? null : <CardPreview text={raw} mono maxLines={2} />}
                  </>
                ),
              }
            : {})}
        detailsOpen={detailsOpen}
        onDetails={setDetailsOpen}
        details={
          <>
            {action === undefined || !connectorActionFolded(action) ? null : (
              <ConnectorActionDetails summary={action} part="folded" />
            )}
            <DetailRow label={t.tool} value={toolDisplayName(request.toolName)} mono={false} />
            {request.cwd === '' ? null : (
              <DetailRow label={t.workingFolder} value={homeShortPath(request.cwd)} />
            )}
            {change !== undefined ? (
              <FileDiff change={change} />
            ) : (
              rows.map((row, index) => (
                <DetailRow
                  key={`${row.label}-${index}`}
                  label={
                    action !== undefined || scene !== undefined
                      ? visibleInput(row.label)
                      : Object.hasOwn(t.inputLabels, row.label)
                        ? t.inputLabels[row.label]!
                        : row.label
                  }
                  value={
                    action === undefined && scene === undefined
                      ? row.value
                      : visibleInput(row.value)
                  }
                />
              ))
            )}
            {effects === undefined || cardEffects !== undefined ? null : (
              <CardNote>{effects}</CardNote>
            )}
            {highRisk(request.toolName) ? null : <CardNote>{riskNote(request.toolName)}</CardNote>}
            {offerAlways ? <CardNote>{alwaysNote(request)}</CardNote> : null}
          </>
        }
      >
        {cardEffects === undefined ? null : (
          <CardNote testID="approval-effects">{cardEffects}</CardNote>
        )}
        {running === undefined ? null : <CardNote>{running}</CardNote>}
        {highRisk(request.toolName) ? <CardNote>{riskNote(request.toolName)}</CardNote> : null}
        {line === undefined ? null : (
          <CardNote testID="approval-result" live>
            {line.text}
          </CardNote>
        )}
        {phase.kind !== 'failed' ? null : (
          <CardButtons>
            <Button
              testID="approval-retry"
              symbol="refresh"
              label={t.tryAgain}
              onPress={() => void load()}
            />
          </CardButtons>
        )}
        {viewOnly ? (
          <CardNote testID="approval-view-only" live>
            {t.viewOnly}
          </CardNote>
        ) : null}
        {viewOnly ? null : platform !== undefined ? (
          actionable ? (
            <ImConnectActions
              platform={platform}
              port={imConnect}
              decision={busy}
              connect={connectIm}
              reject={() => void decide('rejected')}
              ended={endedIm}
              fail={failIm}
            />
          ) : null
        ) : (
          <CardButtons stack>
            <Button
              label={t.allowOnce}
              testID="approval-allow-once"
              variant="card-solid"
              tone="primary"
              disabled={!actionable || busy !== undefined}
              selected={selected === 'allowed-once'}
              busy={busy === 'allowed-once'}
              onPress={() => void decide('allowed-once')}
            />
            {!alwaysAllow ? null : nativeContextMenu && scopeActions.length > 0 ? (
              <ContextMenuArea actions={scopeActions}>{alwaysAllowButton}</ContextMenuArea>
            ) : (
              alwaysAllowButton
            )}
            <Button
              label={t.reject}
              testID="approval-deny"
              variant="card-solid"
              tone="danger"
              disabled={!actionable || busy !== undefined}
              selected={selected === 'rejected'}
              busy={busy === 'rejected'}
              onPress={() => void decide('rejected')}
            />
          </CardButtons>
        )}
        {actionable && preset !== undefined && platform === undefined ? (
          <CardEmbed>
            <ApprovalPresetRow port={preset} />
          </CardEmbed>
        ) : null}
      </ActionCard>
      {customScope === undefined || !actionable ? null : (
        <ShellScopeSheet
          choice={customScope}
          onSave={(rule) => decide('allowed-always-prefix', rule, true)}
          onClose={() => setCustomScope(undefined)}
        />
      )}
    </View>
  );
}
