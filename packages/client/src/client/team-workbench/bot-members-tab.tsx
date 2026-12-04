import { useState, type ReactElement } from 'react';
import * as stylex from '@stylexjs/stylex';

import {
  readBotInternalMembers,
  type BotInternalMembersView,
} from '@botharness/host-client/team-roles';
import { bridgeHost, type BridgeCall } from '../bridge.js';
import { Button } from '../ds/button.js';
import { Icon } from '../ds/icon.js';
import { Note } from '../ds/note.js';
import { ReadFailure } from '../ds/read-failure.js';
import { SettingsRow, SettingsSection } from '../ds/settings-row.js';
import { space } from '../ds/tobs.stylex.js';
import { formatRelativeTime } from '../labels.js';
import type { BotHarnessTranslate } from '../locale.js';
import { useMountedResource } from '../mounted-resource.js';
import type { ChannelFocus } from './role-channels.js';
import { followRosterRead } from './roster-read.js';

const styles = stylex.create({
  root: { display: 'flex', flexDirection: 'column', gap: space.x3 },
});

export function BotMembersTab({
  call,
  t,
  slug,
  memberName,
  seesAllMembers,
  onOpen,
}: {
  call: BridgeCall;
  t: BotHarnessTranslate;
  slug: string;
  memberName(humanId: string): string | undefined;
  seesAllMembers: boolean;
  onOpen(focus: ChannelFocus): void;
}): ReactElement {
  const [view, setView] = useState<BotInternalMembersView>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const mount = useMountedResource<HTMLDivElement>(
    () =>
      followRosterRead(call, (signal) => {
        void readBotInternalMembers(bridgeHost(call, signal), slug)
          .then((next) => {
            if (signal.aborted) return;
            setView(next);
            setFailed(false);
          })
          .catch(() => {
            if (!signal.aborted) setFailed(true);
          });
      }),
    [call, slug, attempt],
  );
  const failure = failed ? (
    <ReadFailure
      retryLabel={t('team.workbench.retry')}
      onRetry={() => {
        setFailed(false);
        setAttempt((value) => value + 1);
      }}
    >
      {t('team.workbench.botMembers.loadFailed')}
    </ReadFailure>
  ) : null;
  if (view === undefined)
    return (
      <div ref={mount} data-team-bot-members="">
        {failure ?? <Note>{t('team.workbench.loading')}</Note>}
      </div>
    );
  const name = (humanId: string): string =>
    view.dmMembers.find((member) => member.humanId === humanId)?.displayName ??
    memberName(humanId) ??
    humanId;
  const groups = view.channels.filter((channel) => channel.type === 'group');
  const now = Date.now();
  return (
    <div ref={mount} data-team-bot-members={slug} {...stylex.props(styles.root)}>
      <SettingsSection
        title={t('team.workbench.botMembers.dm')}
        description={t(
          seesAllMembers
            ? 'team.workbench.botMembers.dm.hint'
            : 'team.workbench.botMembers.dm.hint.self',
        )}
      >
        {view.dmMembers.length === 0 ? (
          <SettingsRow title={t('team.workbench.botMembers.noDm')} />
        ) : (
          view.dmMembers.map((member) => (
            <SettingsRow
              key={member.humanId}
              icon={<Icon name="user" />}
              title={member.displayName}
              data={{ 'data-team-bot-dm-member': member.humanId }}
            />
          ))
        )}
      </SettingsSection>
      <SettingsSection
        title={t('team.workbench.botMembers.recent')}
        description={t('team.workbench.botMembers.recent.hint')}
      >
        {view.recentInteractions.length === 0 ? (
          <SettingsRow title={t('team.workbench.botMembers.noRecent')} />
        ) : (
          view.recentInteractions.map((interaction) => (
            <SettingsRow
              key={interaction.channelId}
              icon={<Icon name="message-square" />}
              title={name(interaction.humanId)}
              description={formatRelativeTime(Date.parse(interaction.at), now, t)}
              data={{ 'data-team-bot-interaction': interaction.humanId }}
            />
          ))
        )}
      </SettingsSection>
      <SettingsSection
        title={t('team.workbench.botMembers.channels')}
        description={t('team.workbench.botMembers.channels.hint')}
      >
        {groups.length === 0 ? (
          <SettingsRow title={t('team.workbench.botMembers.noChannels')} />
        ) : (
          groups.map((channel) => (
            <SettingsRow
              key={channel.channelId}
              icon={<Icon name="hash" />}
              title={channel.name}
              data={{ 'data-team-bot-channel': channel.channelId }}
              control={
                <Button
                  size="sm"
                  variant="outline"
                  aria-label={`${channel.name} · ${t('team.workbench.botMembers.open')}`}
                  data-team-bot-channel-open={channel.channelId}
                  onClick={() => onOpen({ channelId: channel.channelId, tab: 'bots' })}
                >
                  {t('team.workbench.botMembers.open')}
                </Button>
              }
            />
          ))
        )}
      </SettingsSection>
      {failure}
    </div>
  );
}
