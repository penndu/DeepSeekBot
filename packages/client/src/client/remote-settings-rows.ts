import type { BotHarnessTranslate } from './locale.js';
import type { TeamViewer } from './team-bridge.js';
import { settingsCatalogEntry, settingsSectionVisible } from './settings-catalog.js';

export const REMOTE_SETTINGS_SECTIONS = {
  hostModels: 'environment-models',
  hostModelProviders: 'environment-model-providers',
  hostBotRun: 'environment-bot-run',
  hostApprovals: 'environment-approvals',
  hostPrompts: 'environment-prompts',
  hostVoice: 'environment-voice',
  hostImApps: 'environment-im-apps',
  hostImDefaults: 'environment-im-defaults',
  hostImCollaboration: 'environment-im-collaboration',
  hostNotifications: 'environment-notifications',
  hostConnections: 'environment-connections',
  hostTeam: 'environment-team',
  hostUsage: 'environment-usage',
  hostStorage: 'environment-storage',
  hostAccount: 'environment-account',
  hostAdvanced: 'environment-advanced',
} as const;

export const REMOTE_MESSAGING_ALIAS = 'environment-messaging';
export const REMOTE_HOST_LOOK_ALIAS = 'environment-appearance';

export type RemoteSettingsSection =
  (typeof REMOTE_SETTINGS_SECTIONS)[keyof typeof REMOTE_SETTINGS_SECTIONS];

const REMOTE_IDS: readonly RemoteSettingsSection[] = Object.values(REMOTE_SETTINGS_SECTIONS);

export interface RemoteSettingsRow {
  readonly id: RemoteSettingsSection;
  readonly order: number;
  readonly label: string;
}

export function remoteSettingsRows(
  t: BotHarnessTranslate,
  options: {
    member?: boolean;
    team?: TeamViewer | undefined;
    name?: string;
    environment?: 'device' | 'host';
  } = {},
): readonly RemoteSettingsRow[] {
  const viewer = { member: options.member === true, team: options.team };
  const environment = options.environment ?? 'host';
  return REMOTE_IDS.map((id) => settingsCatalogEntry(id))
    .filter((item) => item.environment === environment && settingsSectionVisible(item.id, viewer))
    .map((item, order) => ({
      id: item.id as RemoteSettingsSection,
      order,
      label: t(item.labelKey, { name: options.name ?? '' }),
    }));
}

export function isRemoteSettingsSection(id: string): id is RemoteSettingsSection {
  return (REMOTE_IDS as readonly string[]).includes(id);
}
