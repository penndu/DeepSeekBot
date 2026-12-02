import { toolEffectLabels } from '../../../../packages/core/src/workspaces/tool-effect-labels';
import { locale } from './strings';
import { Text } from './primitives/system-text';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  Platform,
  ScrollView,
  View,
  type ScrollViewInstance,
  type ViewInstance,
} from 'react-native';

import {
  readableInput,
  type ApprovalChoice,
  type ApprovalRequest,
  type DecisionResult,
} from '@botharness/host-client/requests';
import { visibleInput } from '@botharness/host-client/shared/connector-action';
import { homeShortPath } from '@botharness/host-client/shared/host-place';
import { alwaysNote, executionNote, expiryLabel, riskNote } from './approval-note';
import {
  ActionButton,
  errorText,
  LoadFailed,
  Loading,
  Notice,
  type NoticeTone,
} from './request-parts';
import { connectorActionLines, connectorActionSentence } from './chat/connector-action-lines';
import { ConnectorMail } from './chat/connector-mail';
import { ConnectorScene } from './chat/connector-scene';
import { RequestSceneSubject, requestScene, requestSceneTitle } from './chat/request-scene';
import { REVEAL_TOP, RevealContext, type RevealTarget } from './chat/reveal-context';
import { useMounted } from './mounted';
import { haptic } from './haptics';
import { useStrings, t } from './strings';
import { surfaceEdge } from './design/surface-edge';
import { useTheme } from './theme';

const MONO = Platform.select({ ios: 'Menlo', default: 'monospace' });

export interface ApprovalPort {
  load(): Promise<ApprovalRequest>;
  decide(outcome: ApprovalChoice): Promise<DecisionResult>;
}

type Phase =
  | { kind: 'loading' }
  | { kind: 'failed'; error: string }
  | {
      kind: 'ready';
      request: ApprovalRequest;
      busy?: ApprovalChoice;
      notice?: { tone: NoticeTone; text: string };
    };

function settledNotice(request: ApprovalRequest): { tone: NoticeTone; text: string } | undefined {
  if (request.status === 'expired') return { tone: 'warning', text: t.expired };
  if (request.status === 'stopped') return { tone: 'warning', text: t.stopped };
  if (request.status === 'decided')
    return {
      tone: 'warning',
      text:
        request.outcome === undefined
          ? t.alreadyDecided
          : t.alreadyDecidedAs(t.outcome[request.outcome]),
    };
  return undefined;
}

export function ApprovalView({
  port,
  botName,
  listed = true,
}: {
  port: ApprovalPort;
  botName: string;
  listed?: boolean;
}) {
  const t = useStrings();
  const theme = useTheme();
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const own = useRef(false);
  const scroll = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);
  const revealTarget = useMemo<RevealTarget>(
    () => ({
      top: REVEAL_TOP,
      reveal: (delta) =>
        scroll.current?.scrollTo({ y: Math.max(0, offset.current + delta), animated: false }),
    }),
    [],
  );
  const current = useRef({ port, pending: false, active: false });
  if (current.current.port !== port) current.current = { port, pending: false, active: false };
  const submission = current.current;

  const load = useCallback(async () => {
    setPhase({ kind: 'loading' });
    try {
      const request = await port.load();
      if (!submission.active || current.current !== submission) return;
      const notice = settledNotice(request);
      setPhase({ kind: 'ready', request, ...(notice === undefined ? {} : { notice }) });
    } catch (error) {
      if (!submission.active || current.current !== submission) return;
      setPhase({ kind: 'failed', error: errorText(error) });
    }
  }, [port, submission]);

  const seen = useRef<{ port: ApprovalPort; listed: boolean } | undefined>(undefined);
  const mount = useMounted<ViewInstance>(() => {
    submission.active = true;
    const changed = seen.current?.port !== port;
    const dropped = seen.current?.listed === true && !listed;
    seen.current = { port, listed };
    if (changed) own.current = false;
    if (changed || (dropped && !own.current)) void load();
    return () => {
      submission.active = false;
    };
  }, [load, listed, port, submission]);

  if (phase.kind !== 'ready')
    return (
      <View ref={mount} style={{ flex: 1 }}>
        {phase.kind === 'loading' ? (
          <Loading />
        ) : (
          <LoadFailed error={phase.error} onRetry={() => void load()} />
        )}
      </View>
    );

  const { request } = phase;
  const subject = requestScene(request);
  const decide = async (outcome: ApprovalChoice) => {
    if (
      submission.pending ||
      !submission.active ||
      current.current !== submission ||
      request.status !== 'pending'
    )
      return;
    submission.pending = true;
    own.current = true;
    setPhase({ kind: 'ready', request, busy: outcome });
    try {
      const result = await port.decide(outcome);
      if (!submission.active || current.current !== submission) return;
      if (result === 'accepted') {
        haptic(outcome === 'rejected' ? 'deny' : 'approve');
        setPhase({
          kind: 'ready',
          request: { ...request, status: 'decided', outcome },
          notice: { tone: 'success', text: outcome === 'rejected' ? t.rejected : t.approved },
        });
        return;
      }
      const now = await port
        .load()
        .catch(() => ({ ...request, status: result }) as ApprovalRequest);
      if (!submission.active || current.current !== submission) return;
      setPhase({
        kind: 'ready',
        request: now,
        notice: settledNotice(now.status === 'stopped' ? now : { ...now, status: result })!,
      });
    } catch (error) {
      if (!submission.active || current.current !== submission) return;
      submission.pending = false;
      own.current = false;
      setPhase({
        kind: 'ready',
        request,
        notice: { tone: 'danger', text: `${t.decideFailed} ${errorText(error)}` },
      });
    }
  };

  return (
    <View ref={mount} style={{ flex: 1 }}>
      <RevealContext.Provider value={revealTarget}>
        <ScrollView
          ref={scroll}
          scrollEventThrottle={32}
          onScroll={({ nativeEvent }) => {
            offset.current = nativeEvent.contentOffset.y;
          }}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={{ padding: 16, gap: 16 }}
          style={{ backgroundColor: theme.background }}
        >
          <Text style={{ color: theme.ink, fontSize: 22, fontWeight: '700' }}>
            {t.wantsToRun(
              botName,
              request.connectorAction === undefined
                ? (requestSceneTitle(subject) ?? request.toolName)
                : connectorActionSentence(request.connectorAction),
            )}
          </Text>
          {request.connectorAction === undefined
            ? null
            : connectorActionLines(request.connectorAction, 'all').map(
                ({ key, label, value, mail, scene }) =>
                  mail !== undefined ? (
                    <ConnectorMail key={key} view={mail} surface={theme.background} />
                  ) : scene !== undefined ? (
                    <ConnectorScene key={key} {...scene} surface={theme.background} />
                  ) : (
                    <View key={key} style={{ gap: 4 }}>
                      {label === undefined ? null : (
                        <Text style={{ color: theme.inkSoft, fontSize: 13, fontWeight: '600' }}>
                          {label}
                        </Text>
                      )}
                      <Text selectable style={{ color: theme.ink, fontSize: 14 }}>
                        {value}
                      </Text>
                    </View>
                  ),
              )}
          {subject === undefined ? null : <RequestSceneSubject scene={subject} />}
          {request.effects === undefined ? null : (
            <Text>{toolEffectLabels(request.effects, locale).join(' · ')}</Text>
          )}
          <View style={{ gap: 4 }}>
            <Text style={{ color: theme.inkSoft, fontSize: 13, fontWeight: '600' }}>
              {t.workingFolder}
            </Text>
            <Text selectable style={{ color: theme.ink, fontFamily: MONO, fontSize: 13 }}>
              {homeShortPath(request.cwd)}
            </Text>
          </View>
          <View style={{ gap: 8 }}>
            <Text style={{ color: theme.inkSoft, fontSize: 13, fontWeight: '600' }}>
              {t.arguments}
            </Text>
            {readableInput(request.input).map((row, index) => (
              <View
                key={`${row.label}-${index}`}
                style={{
                  backgroundColor: theme.surface,
                  ...surfaceEdge(theme.border),
                  borderRadius: 10,
                  padding: 12,
                  gap: 4,
                }}
              >
                {row.label === '' ? null : (
                  <Text style={{ color: theme.inkSoft, fontSize: 13 }}>
                    {request.connectorAction === undefined && subject === undefined
                      ? row.label
                      : visibleInput(row.label)}
                  </Text>
                )}
                <Text selectable style={{ color: theme.ink, fontFamily: MONO, fontSize: 14 }}>
                  {request.connectorAction === undefined && subject === undefined
                    ? row.value
                    : visibleInput(row.value)}
                </Text>
              </View>
            ))}
          </View>
          {phase.notice === undefined ? null : (
            <Notice tone={phase.notice.tone}>{phase.notice.text}</Notice>
          )}
          {request.status === 'pending' ? (
            <View style={{ gap: 12 }}>
              {[
                expiryLabel(request.expiresAt, Date.now()),
                executionNote(request),
                riskNote(request.toolName),
                alwaysNote(request),
              ].map((note) =>
                note === undefined ? null : (
                  <Text key={note} style={{ color: theme.inkSoft, fontSize: 13 }}>
                    {note}
                  </Text>
                ),
              )}
              <ActionButton
                label={t.allowOnce}
                disabled={phase.busy !== undefined}
                busy={phase.busy === 'allowed-once'}
                onPress={() => void decide('allowed-once')}
              />
              <ActionButton
                label={t.alwaysAllow}
                tone="secondary"
                disabled={phase.busy !== undefined || !request.allowAlways}
                busy={phase.busy === 'allowed-always-tool'}
                onPress={() => void decide('allowed-always-tool')}
              />
              <ActionButton
                label={t.reject}
                tone="danger"
                disabled={phase.busy !== undefined}
                busy={phase.busy === 'rejected'}
                onPress={() => void decide('rejected')}
              />
            </View>
          ) : null}
        </ScrollView>
      </RevealContext.Provider>
    </View>
  );
}
