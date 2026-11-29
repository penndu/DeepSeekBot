import type { BotHarnessTranslate } from './locale.js';
import { settingsSectionVisible } from './settings-catalog.js';

export const REMOTE_SETTINGS_SECTIONS = {
  hostModels: 'environment-models',
  hostNotifications: 'environment-notifications',
  hostApprovals: 'environment-approvals',
  hostPrompts: 'environment-prompts',
  hostMessaging: 'environment-messaging',
  hostVoice: 'environment-voice',
  hostUsage: 'environment-usage',
  hostStorage: 'environment-storage',
  hostConnections: 'environment-connections',
} as const;

export const REMOTE_HOST_LOOK_ALIAS = 'environment-appearance';

export type RemoteSettingsSection =
  (typeof REMOTE_SETTINGS_SECTIONS)[keyof typeof REMOTE_SETTINGS_SECTIONS];

const REMOTE_IDS: ReadonlySet<string> = new Set(Object.values(REMOTE_SETTINGS_SECTIONS));

export function remoteSettingsRows(
  t: BotHarnessTranslate,
  options: { member?: boolean } = {},
): readonly { id: RemoteSettingsSection; order: number; label: string }[] {
  const rows: { id: RemoteSettingsSection; label: string }[] = [
    {
      id: REMOTE_SETTINGS_SECTIONS.hostModels,
      label: t('remoteHosts.settings.models'),
    },
    {
      id: REMOTE_SETTINGS_SECTIONS.hostApprovals,
      label: t('botSettings.section.autoApproval'),
    },
    { id: REMOTE_SETTINGS_SECTIONS.hostPrompts, label: t('botSettings.section.prompts') },
    { id: REMOTE_SETTINGS_SECTIONS.hostVoice, label: t('botSettings.section.voice') },
    {
      id: REMOTE_SETTINGS_SECTIONS.hostMessaging,
      label: t('botSettings.section.messaging'),
    },
    {
      id: REMOTE_SETTINGS_SECTIONS.hostNotifications,
      label: t('remoteHosts.notifications'),
    },
    { id: REMOTE_SETTINGS_SECTIONS.hostUsage, label: t('overviewUsage.title') },
    { id: REMOTE_SETTINGS_SECTIONS.hostStorage, label: t('storage.title') },
    {
      id: REMOTE_SETTINGS_SECTIONS.hostConnections,
      label: t('connections.remote.title'),
    },
  ];
  const viewer = { member: options.member === true, team: undefined };
  return rows
    .filter((row) => settingsSectionVisible(row.id, viewer))
    .map((row, order) => ({ ...row, order }));
}

export function isRemoteSettingsSection(id: string): id is RemoteSettingsSection {
  return REMOTE_IDS.has(id);
}
