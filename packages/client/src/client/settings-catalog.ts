import type { TeamViewer } from './team-bridge.js';

export type SettingsEnvironment = 'device' | 'host';

export type SettingsAccess = 'any' | 'owner' | `${string}.${string}`;

export interface SettingsCatalogEntry {
  readonly id: string;
  readonly icon: string;
  readonly environment: SettingsEnvironment;
  readonly access: SettingsAccess;
  readonly cli: readonly string[];
}

export const HOST_LOOKS_SECTION = 'host-looks';

const ENTRIES: readonly SettingsCatalogEntry[] = [
  {
    id: 'appearance',
    icon: 'palette',
    environment: 'device',
    access: 'any',
    cli: ['appearance-set', 'wallpaper-select', 'client-layout-set', 'window-zoom-set'],
  },
  {
    id: HOST_LOOKS_SECTION,
    icon: 'paintbrush',
    environment: 'device',
    access: 'any',
    cli: ['host-look'],
  },
  {
    id: 'notifications',
    icon: 'bell',
    environment: 'device',
    access: 'any',
    cli: ['client-preferences-set'],
  },
  {
    id: 'shortcuts',
    icon: 'keyboard',
    environment: 'device',
    access: 'any',
    cli: ['client-shortcuts-set'],
  },
  { id: 'companions', icon: 'bot', environment: 'device', access: 'owner', cli: [] },
  {
    id: 'account',
    icon: 'user',
    environment: 'host',
    access: 'any',
    cli: ['human-name-set', 'human-avatar-set', 'marketplace-author'],
  },
  {
    id: 'general',
    icon: 'settings',
    environment: 'host',
    access: 'any',
    cli: ['settings-set', 'window-zoom-setup-enable', 'onboarding'],
  },
  {
    id: 'model-providers',
    icon: 'server',
    environment: 'host',
    access: 'modelSources.manage',
    cli: ['model-providers', 'model-provider-add', 'engine-account-add'],
  },
  {
    id: 'models',
    icon: 'cpu',
    environment: 'host',
    access: 'any',
    cli: [
      'bot-mode-default-set',
      'idle-compaction-set',
      'compaction-threshold-set',
      'settings-set',
    ],
  },
  {
    id: 'model-presets',
    icon: 'list',
    environment: 'host',
    access: 'any',
    cli: ['model-presets', 'model-preset-update', 'model-group-update'],
  },
  {
    id: 'auto-approval',
    icon: 'shield-check',
    environment: 'host',
    access: 'owner',
    cli: ['approval-reviewer-model-set', 'approval-template-global-set'],
  },
  {
    id: 'prompts',
    icon: 'file-text',
    environment: 'host',
    access: 'owner',
    cli: ['prompt-presets', 'prompt-global-set'],
  },
  {
    id: 'voice',
    icon: 'audio-lines',
    environment: 'host',
    access: 'owner',
    cli: ['voice-providers', 'voice-default-set'],
  },
  {
    id: 'connectors',
    icon: 'cable',
    environment: 'host',
    access: 'owner',
    cli: ['connectors', 'connector-key-set'],
  },
  {
    id: 'messaging',
    icon: 'message-square',
    environment: 'host',
    access: 'owner',
    cli: ['settings-set'],
  },
  {
    id: 'im-apps',
    icon: 'message-square-share',
    environment: 'host',
    access: 'owner',
    cli: ['im-apps', 'im-bind', 'messaging-defaults-set'],
  },
  {
    id: 'computer',
    icon: 'monitor',
    environment: 'host',
    access: 'owner',
    cli: ['computer-target', 'settings-set'],
  },
  { id: 'browser', icon: 'globe', environment: 'host', access: 'owner', cli: ['settings-set'] },
  {
    id: 'team',
    icon: 'users',
    environment: 'host',
    access: 'any',
    cli: ['team-mode', 'members', 'roles'],
  },
  {
    id: 'devices',
    icon: 'smartphone',
    environment: 'host',
    access: 'owner',
    cli: ['devices', 'device-offer', 'relationships'],
  },
  {
    id: 'data-privacy',
    icon: 'lock',
    environment: 'host',
    access: 'owner',
    cli: ['profile-backup-export', 'telemetry-set', 'storage-usage', 'data-reset-preview'],
  },
  {
    id: 'advanced',
    icon: 'sliders-horizontal',
    environment: 'host',
    access: 'owner',
    cli: ['settings-set', 'git-status'],
  },
  { id: 'plugins', icon: 'puzzle', environment: 'host', access: 'owner', cli: ['plugin-check'] },
  {
    id: 'about',
    icon: 'info',
    environment: 'host',
    access: 'owner',
    cli: ['release-check', 'plugin-check'],
  },
  {
    id: 'environment-models',
    icon: 'cpu',
    environment: 'host',
    access: 'owner',
    cli: ['model-catalog', 'home-model-set', 'model-presets'],
  },
  {
    id: 'environment-notifications',
    icon: 'bell',
    environment: 'device',
    access: 'any',
    cli: ['browser-notifications'],
  },
  {
    id: 'environment-approvals',
    icon: 'shield-check',
    environment: 'host',
    access: 'owner',
    cli: ['approval-reviewer-model-set', 'approval-template-global-set'],
  },
  {
    id: 'environment-prompts',
    icon: 'file-text',
    environment: 'host',
    access: 'owner',
    cli: ['prompt-presets', 'prompt-global-set'],
  },
  {
    id: 'environment-messaging',
    icon: 'message-square',
    environment: 'host',
    access: 'owner',
    cli: ['human-name-set', 'settings-set', 'messaging-defaults-set'],
  },
  {
    id: 'environment-voice',
    icon: 'audio-lines',
    environment: 'host',
    access: 'owner',
    cli: ['voice-providers', 'voice-default-set'],
  },
  {
    id: 'environment-usage',
    icon: 'gauge',
    environment: 'host',
    access: 'owner',
    cli: ['overview-usage', 'overview-memory'],
  },
  {
    id: 'environment-storage',
    icon: 'files',
    environment: 'host',
    access: 'owner',
    cli: ['storage-usage', 'storage-cleanup-preview'],
  },
  {
    id: 'environment-connections',
    icon: 'plug',
    environment: 'host',
    access: 'any',
    cli: ['connection-host', 'connect-account-hosts'],
  },
];

export const SETTINGS_CATALOG: ReadonlyMap<string, SettingsCatalogEntry> = new Map(
  ENTRIES.map((entry) => [entry.id, entry]),
);

const UNLISTED: Omit<SettingsCatalogEntry, 'id'> = {
  icon: 'settings-2',
  environment: 'host',
  access: 'owner',
  cli: [],
};

export function settingsCatalogEntry(id: string): SettingsCatalogEntry {
  return SETTINGS_CATALOG.get(id) ?? { id, ...UNLISTED };
}

export const DEVICE_SETTINGS_SECTIONS: ReadonlySet<string> = new Set(
  ENTRIES.filter((entry) => entry.environment === 'device').map((entry) => entry.id),
);

export function settingsSectionIcon(id: string): string {
  return settingsCatalogEntry(id).icon;
}

export function settingsSectionVisible(
  id: string,
  viewer: { readonly member: boolean; readonly team: TeamViewer | undefined },
): boolean {
  const { access } = settingsCatalogEntry(id);
  if (access === 'any') return true;
  if (access === 'owner') return !viewer.member;
  return (
    viewer.team !== undefined && (viewer.team.owner || viewer.team.permissions.includes(access))
  );
}
