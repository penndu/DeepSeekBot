import type { ReactElement } from 'react';

import type { BridgeActions } from './actions.js';
import { useChannelSettings } from './channel-settings-state.js';
import { Button } from './ds/button.js';
import { SettingsRow } from './ds/settings-row.js';
import { canOpenHostSection, openHostSection } from './environment-settings-source.js';
import type { BotHarnessTranslate } from './locale.js';
import { useMessageHost } from './message-host.js';
import { remoteHosts } from './remote-hosts.js';
import { remoteTwinOf, settingsSectionVisible } from './settings-catalog.js';
import { useTeamMember, useTeamMode } from './team-state.js';

export type BotDefaultSection = 'auto-approval' | 'prompts' | 'voice' | 'connectors' | 'models';

export function useHostDefaultLink(
  section: BotDefaultSection,
  actions: Pick<BridgeActions, 'teamCall'>,
): (() => void) | undefined {
  const host = useMessageHost();
  const settings = useChannelSettings();
  const localMember = useTeamMember();
  const viewer = useTeamMode(actions.teamCall)?.viewer;
  const saved =
    host === undefined
      ? undefined
      : remoteHosts()
          .getSnapshot()
          .hosts.find((entry) => entry.host.hostId === host.hostId)?.host;
  if (!canOpenHostSection()) return undefined;
  if (host !== undefined && (saved === undefined || remoteTwinOf(section) === undefined))
    return undefined;
  const member =
    viewer === undefined
      ? host === undefined
        ? localMember
        : saved?.member !== undefined
      : !viewer.owner;
  if (section === 'auto-approval' && member) return undefined;
  if (!settingsSectionVisible(section, { member, team: viewer })) return undefined;
  return () => {
    settings.close();
    openHostSection(section, saved && { hostId: saved.hostId, hostName: saved.hostName });
  };
}

export function BotDefaultRow({
  section,
  value,
  actions,
  disabled = false,
  t,
}: {
  section: BotDefaultSection;
  value: string | undefined;
  actions: Pick<BridgeActions, 'teamCall'>;
  disabled?: boolean;
  t: BotHarnessTranslate;
}): ReactElement | null {
  const open = useHostDefaultLink(section, actions);
  if (value === undefined) return null;
  return (
    <SettingsRow
      title={t('botDefault.title', { value })}
      data={{ 'data-bot-default': section }}
      control={
        open === undefined ? undefined : (
          <Button variant="outline" size="sm" disabled={disabled} onClick={open}>
            {t('botDefault.change')}
          </Button>
        )
      }
    />
  );
}
