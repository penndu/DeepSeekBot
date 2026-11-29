import { useState, type ReactElement } from 'react';
import * as stylex from '@stylexjs/stylex';

import { readExternalContacts } from '@botharness/host-client/external-contacts';
import type { BridgeActions } from '../actions.js';
import { bridgeHost, type BridgeCall } from '../bridge.js';
import { channelSettings } from '../channel-settings-state.js';
import { Button } from '../ds/button.js';
import { PanelEmptyState } from '../ds/empty-state.js';
import { Icon } from '../ds/icon.js';
import { Note } from '../ds/note.js';
import { SettingsRow, SettingsSection, SettingsValue } from '../ds/settings-row.js';
import { Tag } from '../ds/tag.js';
import { space } from '../ds/tobs.stylex.js';
import type { BotHarnessKey, BotHarnessTranslate } from '../locale.js';
import { useMountedResource } from '../mounted-resource.js';
import { loadAuditLog, type AuditRecord } from '../team-audit-bridge.js';
import { auditLabel } from '../team-audit.js';
import { privateTime } from '../team-private-open.js';
import { DetailColumn } from './frame.js';
import { BOT_IM_SETTINGS_ENTRY } from './im-connections-section.js';
import {
  blockedContacts,
  hasTeamData,
  openSteps,
  overviewSteps,
  pendingPairingBot,
  type OverviewState,
  type OverviewStep,
} from './overview-model.js';
import { readPairingPolicies } from './pairing-policy-read.js';
import { followRosterRead } from './roster-read.js';
import type { TeamSectionId } from './sections.js';

const RECENT_LIMIT = 5;

const styles = stylex.create({
  contents: { display: 'contents' },
  control: { display: 'inline-flex', alignItems: 'center', gap: space.x2 },
});

type Reads = Omit<OverviewState, 'requests' | 'teamMode' | 'members'>;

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
  members,
  requests,
  actions,
  onOpen,
}: {
  call: BridgeCall;
  t: BotHarnessTranslate;
  teamMode: boolean;
  members: number;
  requests: number | undefined;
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
      followRosterRead((signal) => {
        void readOverview(call, signal).then(
          (next) => {
            if (signal.aborted) return;
            setReads(next);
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
      }),
    [call, attempt],
  );

  const state: OverviewState | undefined =
    reads === undefined ? undefined : { ...reads, requests: requests ?? 0, teamMode, members };

  const openStep = (step: OverviewStep): void => {
    const slug = state === undefined ? undefined : pendingPairingBot(state);
    const row = state?.connections.find((item) => item.botSlug === slug);
    if (step.id !== 'pairing' || actions === undefined || row?.canOpenSettings !== true) {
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
        <Button
          size="sm"
          variant="outline"
          data-team-overview-retry=""
          onClick={() => setAttempt((value) => value + 1)}
        >
          {t('team.workbench.retry')}
        </Button>
      </Note>
    ) : state === undefined ? (
      <PanelEmptyState icon="house">{t('team.workbench.loading')}</PanelEmptyState>
    ) : hasTeamData(state) ? (
      <Summary
        t={t}
        state={state}
        recent={recent}
        recentFailed={recentFailed}
        onOpen={onOpen}
        onStep={openStep}
      />
    ) : (
      <Onboarding t={t} steps={overviewSteps(state)} onOpen={openStep} />
    );

  return (
    <div ref={mount} {...stylex.props(styles.contents)} data-panel-columns="">
      <DetailColumn
        icon={<Icon name="house" />}
        title={t('team.overview.title')}
        data={{
          'data-team-overview':
            state === undefined ? 'loading' : hasTeamData(state) ? 'summary' : 'onboarding',
        }}
      >
        {body}
      </DetailColumn>
    </div>
  );
}

function Onboarding({
  t,
  steps,
  onOpen,
}: {
  t: BotHarnessTranslate;
  steps: readonly OverviewStep[];
  onOpen(step: OverviewStep): void;
}): ReactElement {
  const required = steps.filter((step) => !step.optional);
  return (
    <SettingsSection
      title={t('team.overview.setup')}
      description={t('team.overview.setupHint')}
      action={
        <Tag tone="quiet">
          {t('team.overview.progress', {
            done: required.filter((step) => step.done).length,
            total: required.length,
          })}
        </Tag>
      }
      data={{ 'data-team-overview-steps': '' }}
    >
      {steps.map((step) => (
        <SettingsRow
          key={step.id}
          icon={<Icon name={step.done ? 'check' : step.icon} />}
          title={t(step.title)}
          description={t(step.hint)}
          data={{
            'data-team-overview-step': step.id,
            'data-done': step.done ? 'true' : 'false',
          }}
          control={
            <span {...stylex.props(styles.control)}>
              <Tag tone={step.done ? 'success' : 'quiet'}>
                {t(
                  step.done
                    ? 'team.overview.done'
                    : step.optional
                      ? 'team.overview.optional'
                      : 'team.overview.todo',
                )}
              </Tag>
              <Button
                size="sm"
                variant="outline"
                data-team-overview-go={step.id}
                onClick={() => onOpen(step)}
              >
                {t('team.overview.go')}
              </Button>
            </span>
          }
        />
      ))}
    </SettingsSection>
  );
}

function Summary({
  t,
  state,
  recent,
  recentFailed,
  onOpen,
  onStep,
}: {
  t: BotHarnessTranslate;
  state: OverviewState;
  recent: readonly AuditRecord[] | undefined;
  recentFailed: boolean;
  onOpen(section: TeamSectionId): void;
  onStep(step: OverviewStep): void;
}): ReactElement {
  const unfinished = openSteps(state);
  const figures: readonly {
    id: string;
    icon: string;
    title: BotHarnessKey;
    value: number;
    target: TeamSectionId;
  }[] = [
    {
      id: 'requests',
      icon: 'user-plus',
      title: 'team.overview.requests',
      value: state.requests,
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
      target: 'externalContacts',
    },
    {
      id: 'connections',
      icon: 'messages-square',
      title: 'team.overview.connections',
      value: state.connections.length,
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
            data={{ 'data-team-overview-figure': figure.id, 'data-value': String(figure.value) }}
            control={
              <span {...stylex.props(styles.control)}>
                <SettingsValue>{String(figure.value)}</SettingsValue>
                <Button
                  size="sm"
                  variant="outline"
                  data-team-overview-open={figure.id}
                  onClick={() => onOpen(figure.target)}
                >
                  {t('team.overview.go')}
                </Button>
              </span>
            }
          />
        ))}
      </SettingsSection>
      {unfinished.length === 0 ? null : (
        <SettingsSection
          title={t('team.overview.unfinished')}
          data={{ 'data-team-overview-unfinished': '' }}
        >
          {unfinished.map((step) => (
            <SettingsRow
              key={step.id}
              icon={<Icon name={step.icon} />}
              title={t(step.title)}
              description={t(step.hint)}
              data={{ 'data-team-overview-step': step.id, 'data-done': 'false' }}
              control={
                <Button
                  size="sm"
                  variant="outline"
                  data-team-overview-go={step.id}
                  onClick={() => onStep(step)}
                >
                  {t('team.overview.go')}
                </Button>
              }
            />
          ))}
        </SettingsSection>
      )}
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
