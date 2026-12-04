import { Fragment, useState, type ReactElement } from 'react';
import * as stylex from '@stylexjs/stylex';

import { readRoleChannels, type RoleChannelsView } from '@botharness/host-client/team-roles';
import { bridgeHost, type BridgeCall } from '../bridge.js';
import { Button } from '../ds/button.js';
import { Icon } from '../ds/icon.js';
import { ReadFailure } from '../ds/read-failure.js';
import { SettingsRow, SettingsSection } from '../ds/settings-row.js';
import { space } from '../ds/tobs.stylex.js';
import type { BotHarnessKey, BotHarnessTranslate } from '../locale.js';
import { useMountedResource } from '../mounted-resource.js';
import type { ChannelTabId } from './channel-tabs.js';
import { GroupCaption } from './group-caption.js';
import { followRosterRead } from './roster-read.js';

const styles = stylex.create({
  root: { display: 'flex', flexDirection: 'column', gap: space.x3 },
});

type Link = RoleChannelsView['autoJoin'][number];

export interface ChannelFocus {
  readonly channelId: string;
  readonly tab: ChannelTabId;
}

const GROUPS = [
  {
    id: 'autoJoin',
    title: 'team.workbench.roleChannels.autoJoin',
    empty: 'team.workbench.roleChannels.noAutoJoin',
  },
  {
    id: 'overrides',
    title: 'team.workbench.roleChannels.overrides',
    empty: 'team.workbench.roleChannels.noOverrides',
  },
] as const satisfies readonly {
  id: 'autoJoin' | 'overrides';
  title: BotHarnessKey;
  empty: BotHarnessKey;
}[];

export function RoleChannels({
  call,
  t,
  roleId,
  revision,
  onOpen,
}: {
  call: BridgeCall;
  t: BotHarnessTranslate;
  roleId: string;
  revision: number;
  onOpen(focus: ChannelFocus): void;
}): ReactElement {
  const [view, setView] = useState<RoleChannelsView>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const mount = useMountedResource<HTMLDivElement>(
    () =>
      followRosterRead(call, (signal) => {
        void readRoleChannels(bridgeHost(call, signal), roleId)
          .then((next) => {
            if (signal.aborted) return;
            setView(next);
            setFailed(false);
          })
          .catch(() => {
            if (!signal.aborted) setFailed(true);
          });
      }),
    [call, roleId, revision, attempt],
  );
  const row = (group: (typeof GROUPS)[number]['id'], link: Link): ReactElement => (
    <SettingsRow
      key={`${group}:${link.channelId}`}
      icon={<Icon name="hash" />}
      title={link.name}
      data={{ 'data-team-role-channel': link.channelId, 'data-team-role-channel-group': group }}
      control={
        <Button
          size="sm"
          variant="outline"
          aria-label={`${link.name} · ${t('team.workbench.roleChannels.open')}`}
          data-team-role-channel-open={link.channelId}
          onClick={() => onOpen({ channelId: link.channelId, tab: link.tab })}
        >
          {t('team.workbench.roleChannels.open')}
        </Button>
      }
    />
  );
  const failure = failed ? (
    <ReadFailure
      retryLabel={t('team.workbench.retry')}
      onRetry={() => {
        setFailed(false);
        setAttempt((value) => value + 1);
      }}
    >
      {t('team.workbench.roleChannels.loadFailed')}
    </ReadFailure>
  ) : null;
  if (view === undefined && failed)
    return (
      <div ref={mount} data-team-role-channels={roleId}>
        {failure}
      </div>
    );
  return (
    <div ref={mount} data-team-role-channels={roleId} {...stylex.props(styles.root)}>
      <SettingsSection
        title={t('team.workbench.roleChannels.title')}
        description={t('team.workbench.roleChannels.private')}
      >
        {view === undefined ? (
          <SettingsRow title={t('team.workbench.loading')} />
        ) : (
          GROUPS.map((group) => (
            <Fragment key={group.id}>
              <GroupCaption data={{ 'data-team-role-channels-group': group.id }}>
                {t(group.title)}
              </GroupCaption>
              {view[group.id].length === 0 ? (
                <SettingsRow title={t(group.empty)} />
              ) : (
                view[group.id].map((link) => row(group.id, link))
              )}
            </Fragment>
          ))
        )}
      </SettingsSection>
      {failure}
    </div>
  );
}
