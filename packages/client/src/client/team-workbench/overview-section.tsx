import { useState, useSyncExternalStore, type ReactElement } from 'react';
import * as stylex from '@stylexjs/stylex';

import { readExternalContacts } from '@botharness/host-client/external-contacts';
import type { BridgeActions } from '../actions.js';
import { bridgeHost, type BridgeCall } from '../bridge.js';
import { channelSettings } from '../channel-settings-state.js';
import { Button } from '../ds/button.js';
import { PanelEmptyState } from '../ds/empty-state.js';
import { Icon } from '../ds/icon.js';
import { IconButton } from '../ds/icon-button.js';
import { Note } from '../ds/note.js';
import { SettingsRow, SettingsRows, SettingsSection, SettingsValue } from '../ds/settings-row.js';
import { Tag } from '../ds/tag.js';
import { space } from '../ds/tobs.stylex.js';
import { hostAcknowledgementsOf } from '../host-acknowledgements.js';
import type { BotHarnessKey, BotHarnessTranslate } from '../locale.js';
import { useMountedResource } from '../mounted-resource.js';
import { loadAuditLog, type AuditRecord } from '../team-audit-bridge.js';
import { auditLabel } from '../team-audit.js';
import { privateTime } from '../team-private-open.js';
import { DetailColumn } from './frame.js';
import { BOT_IM_SETTINGS_ENTRY } from './im-connections-section.js';
import {
  blockedContacts,
  openSteps,
  overviewSteps,
  pendingPairingBot,
  type OverviewState,
  type OverviewStep,
} from './overview-model.js';
import { keepKnownPolicies, readPairingPolicies } from './pairing-policy-read.js';
import { followRosterRead } from './roster-read.js';
import { useMessageHost } from '../message-host.js';
import type { TeamSectionId } from './sections.js';

const RECENT_LIMIT = 5;

const styles = stylex.create({
  contents: { display: 'contents' },
  control: { display: 'inline-flex', alignItems: 'center', gap: space.x2 },
});

export type RequestCount = number | 'failed';

type Reads = Omit<OverviewState, 'teamMode'>;

const CHECKLIST_ACK = 'team-setup-checklist';

const noSubscription = (): (() => void) => () => undefined;

function useChecklistClosed(call: BridgeCall): { readonly closed: boolean; close(): void } {
  const acks = hostAcknowledgementsOf(call);
  const [closedHere, setClosedHere] = useState(false);
  const closed = useSyncExternalStore(
    acks?.subscribe ?? noSubscription,
    () => acks !== undefined && (!acks.settled || acks.remote(CHECKLIST_ACK) !== undefined),
  );
  return {
    closed: closed || closedHere,
    close: () => {
      setClosedHere(true);
      acks?.record(CHECKLIST_ACK, '1');
    },
  };
}

async function readOverview(call: BridgeCall, signal: AbortSignal): Promise<Reads> {
  const [pairing, contacts] = await Promise.all([
    readPairingPolicies(call, signal),
    readExternalContacts(bridgeHost(call, signal)),
  ]);
  return { ...pairing, contacts: contacts.contacts };
}

export function OverviewSection({
  call,
  t,
  teamMode,
  requests,
  actions,
  onOpen,
}: {
  call: BridgeCall;
  t: BotHarnessTranslate;
  teamMode: boolean;
  requests: RequestCount | undefined;
  actions?: BridgeActions | undefined;
  onOpen(section: TeamSectionId): void;
}): ReactElement {
  const [reads, setReads] = useState<Reads>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [recent, setRecent] = useState<readonly AuditRecord[]>();
  const [recentFailed, setRecentFailed] = useState(false);

  const mount = useMountedResource<HTMLDivElement>(
    () =>
      followRosterRead(
        call,
        (signal) => {
          void readOverview(call, signal).then(
            (next) => {
              if (signal.aborted) return;
              setReads((previous) => keepKnownPolicies(previous, next));
              setFailed(false);
            },
            () => {
              if (!signal.aborted) setFailed(true);
            },
          );
          void loadAuditLog(call, undefined, signal).then(
            (page) => {
              if (signal.aborted) return;
              setRecent(page.records.slice(0, RECENT_LIMIT));
              setRecentFailed(false);
            },
            () => {
              if (!signal.aborted) setRecentFailed(true);
            },
          );
        },
        { pairing: true },
      ),
    [call, attempt],
  );

  const checklist = useChecklistClosed(call);
  const remote = useMessageHost() !== undefined;
  const [reopened, setReopened] = useState(false);
  const state: OverviewState | undefined = reads === undefined ? undefined : { ...reads, teamMode };
  const unfinished = state !== undefined && openSteps(state).length > 0;
  const showBanner = unfinished && (reopened || !checklist.closed);
  const reload = (): void => setAttempt((value) => value + 1);

  const openStep = (step: OverviewStep): void => {
    const slug = state === undefined ? undefined : pendingPairingBot(state);
    const row = state?.connections.find((item) => item.botSlug === slug);
    if (step.id !== 'pairing' || remote || actions === undefined || row?.canOpenSettings !== true) {
      onOpen(step.target);
      return;
    }
    void actions.openBot(row.botSlug).then(
      () => channelSettings.open(BOT_IM_SETTINGS_ENTRY),
      () => onOpen(step.target),
    );
  };

  const body =
    failed && state === undefined ? (
      <Note tone="danger">
        {t('team.error.load')}
        <Button size="sm" variant="outline" data-team-overview-retry="" onClick={reload}>
          {t('team.workbench.retry')}
        </Button>
      </Note>
    ) : state === undefined ? (
      <PanelEmptyState icon="house">{t('team.workbench.loading')}</PanelEmptyState>
    ) : (
      <>
        {showBanner ? (
          <SetupBanner
            t={t}
            steps={overviewSteps(state)}
            onOpen={openStep}
            onRetry={reload}
            onClose={() => {
              setReopened(false);
              checklist.close();
            }}
          />
        ) : null}
        <Summary
          t={t}
          state={state}
          requests={requests}
          recent={recent}
          recentFailed={recentFailed}
          onOpen={onOpen}
        />
      </>
    );

  return (
    <div ref={mount} {...stylex.props(styles.contents)} data-panel-columns="">
      <DetailColumn
        icon={<Icon name="house" />}
        title={t('team.overview.title')}
        action={
          unfinished && !showBanner ? (
            <IconButton
              aria-label={t('team.overview.reopen')}
              title={t('team.overview.reopen')}
              data-team-overview-reopen=""
              onClick={() => setReopened(true)}
            >
              <Icon name="list-checks" />
            </IconButton>
          ) : undefined
        }
        data={{ 'data-team-overview': state === undefined ? 'loading' : 'summary' }}
      >
        {body}
      </DetailColumn>
    </div>
  );
}

const STEP_LABEL = {
  done: 'team.overview.done',
  todo: 'team.overview.todo',
  unknown: 'team.overview.unread',
} as const;

function SetupBanner({
  t,
  steps,
  onOpen,
  onRetry,
  onClose,
}: {
  t: BotHarnessTranslate;
  steps: readonly OverviewStep[];
  onOpen(step: OverviewStep): void;
  onRetry(): void;
  onClose(): void;
}): ReactElement {
  const required = steps.filter((step) => !step.optional);
  return (
    <div role="region" aria-label={t('team.overview.setup')} data-team-overview-banner="">
      <SettingsRows>
        <SettingsRow
          icon={<Icon name="list-checks" />}
          title={t('team.overview.setup')}
          description={t('team.overview.setupHint')}
          control={
            <span {...stylex.props(styles.control)}>
              <Tag tone="quiet">
                {t('team.overview.progress', {
                  done: required.filter((step) => step.state === 'done').length,
                  total: required.length,
                })}
              </Tag>
              <IconButton
                aria-label={t('team.overview.close')}
                title={t('team.overview.close')}
                data-team-overview-close=""
                onClick={onClose}
              >
                <Icon name="x" />
              </IconButton>
            </span>
          }
        />
        {steps.map((step) => (
          <SettingsRow
            key={step.id}
            icon={<Icon name={step.state === 'done' ? 'check' : step.icon} />}
            title={t(step.title)}
            info={{ label: t(step.title), text: t(step.hint) }}
            data={{
              'data-team-overview-step': step.id,
              'data-done':
                step.state === 'unknown' ? 'unknown' : step.state === 'done' ? 'true' : 'false',
            }}
            control={
              <span {...stylex.props(styles.control)}>
                <Tag tone={step.state === 'done' ? 'success' : 'quiet'}>
                  {t(
                    step.optional && step.state === 'todo'
                      ? 'team.overview.optional'
                      : STEP_LABEL[step.state],
                  )}
                </Tag>
                {step.state === 'unknown' ? (
                  <Button size="sm" variant="outline" data-team-overview-retry="" onClick={onRetry}>
                    {t('team.workbench.retry')}
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    data-team-overview-go={step.id}
                    onClick={() => onOpen(step)}
                  >
                    {t('team.overview.go')}
                  </Button>
                )}
              </span>
            }
          />
        ))}
      </SettingsRows>
    </div>
  );
}

function Summary({
  t,
  state,
  requests,
  recent,
  recentFailed,
  onOpen,
}: {
  t: BotHarnessTranslate;
  state: OverviewState;
  requests: RequestCount | undefined;
  recent: readonly AuditRecord[] | undefined;
  recentFailed: boolean;
  onOpen(section: TeamSectionId): void;
}): ReactElement {
  const figures: readonly {
    id: string;
    icon: string;
    title: BotHarnessKey;
    value: RequestCount | undefined;
    empty?: BotHarnessKey;
    action?: BotHarnessKey;
    target: TeamSectionId;
  }[] = [
    {
      id: 'requests',
      icon: 'user-plus',
      title: 'team.overview.requests',
      value: requests,
      target: 'requests',
    },
    {
      id: 'blocked',
      icon: 'ban',
      title: 'team.overview.blocked',
      value: blockedContacts(state.contacts),
      target: 'externalContacts',
    },
    {
      id: 'contacts',
      icon: 'user',
      title: 'team.overview.contacts',
      value: state.contacts.length,
      empty: 'team.overview.contacts.empty',
      target: 'externalContacts',
    },
    {
      id: 'connections',
      icon: 'messages-square',
      title: 'team.overview.connections',
      value: state.connections.length,
      action: 'team.overview.next.connectIm',
      target: 'imConnections',
    },
  ];
  return (
    <>
      <SettingsSection
        title={t('team.overview.summary')}
        data={{ 'data-team-overview-summary': '' }}
      >
        {figures.map((figure) => (
          <SettingsRow
            key={figure.id}
            icon={<Icon name={figure.icon} />}
            title={t(figure.title)}
            description={
              figure.value === 0 && figure.empty !== undefined ? t(figure.empty) : undefined
            }
            data={{
              'data-team-overview-figure': figure.id,
              'data-value': typeof figure.value === 'number' ? String(figure.value) : '',
            }}
            control={
              <span {...stylex.props(styles.control)}>
                <SettingsValue>
                  {figure.value === undefined
                    ? t('team.workbench.loading')
                    : figure.value === 'failed'
                      ? t('team.overview.unread')
                      : figure.value === 0
                        ? t('team.overview.none')
                        : String(figure.value)}
                </SettingsValue>
                <Button
                  size="sm"
                  variant="outline"
                  data-team-overview-open={figure.id}
                  onClick={() => onOpen(figure.target)}
                >
                  {t(
                    figure.value === 0 && figure.action !== undefined
                      ? figure.action
                      : 'team.overview.go',
                  )}
                </Button>
              </span>
            }
          />
        ))}
      </SettingsSection>
      <SettingsSection title={t('team.overview.recent')} data={{ 'data-team-overview-recent': '' }}>
        {recentFailed ? (
          <Note tone="warning">{t('team.overview.recentFailed')}</Note>
        ) : recent === undefined ? (
          <SettingsRow title={t('team.workbench.loading')} />
        ) : recent.length === 0 ? (
          <SettingsRow title={t('team.overview.recentEmpty')} />
        ) : (
          recent.map((row) => (
            <SettingsRow
              key={row.auditId}
              title={auditLabel(t, row)}
              description={privateTime(row.at)}
              data={{ 'data-team-overview-change': row.auditId }}
            />
          ))
        )}
      </SettingsSection>
    </>
  );
}
