import type { BotHarnessKey } from './locale.js';
import type { TeamViewer } from './team-bridge.js';

export type SettingsEnvironment = 'device' | 'host';

export type SettingsAccess = 'any' | 'owner' | `${string}.${string}`;

export interface SettingsCatalogEntry {
  readonly id: string;
  readonly icon: string;
  readonly labelKey: BotHarnessKey;
  readonly environment: SettingsEnvironment;
  readonly read: SettingsAccess;
  readonly write: SettingsAccess;
  readonly cli: readonly string[];
  readonly twin?: string | undefined;
}

export const HOST_LOOKS_SECTION = 'host-looks';

function entry(
  id: string,
  icon: string,
  labelKey: BotHarnessKey,
  environment: SettingsEnvironment,
  [read, write]: readonly [SettingsAccess, SettingsAccess],
  cli: readonly string[],
): SettingsCatalogEntry {
  return { id, icon, labelKey, environment, read, write, cli };
}

const ANYONE = ['any', 'any'] as const;
const OWNER = ['owner', 'owner'] as const;
const REVIEWER = ['approvals.reviewer', 'approvals.reviewer'] as const;

const ENTRIES: readonly SettingsCatalogEntry[] = [
  entry('appearance', 'palette', 'botSettings.section.appearance', 'device', ANYONE, [
    'appearance-set',
    'wallpaper-select',
    'client-layout-set',
    'window-zoom-set',
  ]),
  entry(HOST_LOOKS_SECTION, 'paintbrush', 'environment.settings.hostLooks', 'device', OWNER, [
    'host-look',
  ]),
  entry('notifications', 'bell', 'botSettings.section.notifications', 'device', ANYONE, [
    'client-preferences-set',
  ]),
  entry('shortcuts', 'keyboard', 'shortcuts.title', 'device', ANYONE, ['client-shortcuts-set']),
  entry('companions', 'bot', 'botSettings.section.companions', 'device', OWNER, []),
  entry('account', 'user', 'botSettings.section.account', 'host', ANYONE, [
    'human-name-set',
    'human-avatar-set',
    'marketplace-author',
  ]),
  entry(
    'general',
    'settings',
    'botSettings.section.general',
    'host',
    ['any', 'owner'],
    ['client-preferences-set', 'settings-set', 'window-zoom-setup-enable', 'onboarding'],
  ),
  entry(
    'model-providers',
    'server',
    'botSettings.section.modelProviders',
    'host',
    ['modelSources.manage', 'modelSources.manage'],
    ['model-providers', 'model-provider-add', 'engine-account-add'],
  ),
  entry(
    'models',
    'cpu',
    'botSettings.section.models',
    'host',
    ['models.configure', 'models.configure'],
    ['loadout-default-set', 'idle-compaction-set', 'compaction-threshold-set', 'settings-set'],
  ),
  entry(
    'model-presets',
    'list',
    'botSettings.section.modelPresets',
    'host',
    ['any', 'models.configure'],
    ['model-presets', 'model-preset-update', 'model-group-update'],
  ),
  entry('auto-approval', 'shield-check', 'botSettings.section.autoApproval', 'host', REVIEWER, [
    'approval-reviewer-model-set',
    'approval-template-global-set',
  ]),
  entry('prompts', 'file-text', 'botSettings.section.prompts', 'host', OWNER, [
    'prompt-presets',
    'prompt-global-set',
  ]),
  entry('voice', 'audio-lines', 'botSettings.section.voice', 'host', OWNER, [
    'voice-providers',
    'voice-default-set',
  ]),
  entry('connectors', 'cable', 'botSettings.section.connectors', 'host', OWNER, [
    'connectors',
    'connector-key-set',
  ]),
  entry('messaging', 'message-square', 'botSettings.section.messaging', 'host', OWNER, [
    'settings-set',
  ]),
  entry(
    'im-apps',
    'message-square-share',
    'botSettings.section.imApps',
    'host',
    ['im.bind', 'im.bind'],
    ['im-apps', 'im-bind'],
  ),
  entry(
    'im-defaults',
    'message-square-share',
    'defaults.title',
    'host',
    ['team.settings', 'team.settings'],
    ['messaging-defaults-set'],
  ),
  entry('im-collaboration', 'message-square-share', 'messaging.section.bots', 'host', OWNER, [
    'host-preferences-set',
    'settings-set',
  ]),
  entry('computer', 'monitor', 'botSettings.section.computer', 'host', OWNER, [
    'computer-target',
    'settings-set',
  ]),
  entry('browser', 'globe', 'botSettings.section.browser', 'host', OWNER, ['settings-set']),
  entry('team', 'users', 'botSettings.section.team', 'host', ANYONE, [
    'team-mode',
    'members',
    'roles',
  ]),
  entry('devices', 'smartphone', 'botSettings.section.devices', 'host', OWNER, [
    'devices',
    'device-offer',
    'relationships',
  ]),
  entry('usage', 'gauge', 'botSettings.section.usage', 'host', OWNER, [
    'overview-usage',
    'overview-memory',
  ]),
  entry('data-privacy', 'archive', 'botSettings.section.dataPrivacy', 'host', OWNER, [
    'profile-backup-export',
    'telemetry-set',
    'storage-usage',
    'data-reset-preview',
  ]),
  entry('advanced', 'sliders-horizontal', 'botSettings.section.advanced', 'host', OWNER, [
    'settings-set',
    'git-status',
  ]),
  entry('plugins', 'puzzle', 'botSettings.section.plugins', 'host', OWNER, ['plugin-check']),
  entry('about', 'info', 'botSettings.section.about', 'host', OWNER, [
    'release-check',
    'plugin-check',
  ]),
  entry(
    'environment-models',
    'list',
    'botSettings.section.modelPresets',
    'host',
    ['any', 'models.configure'],
    ['model-presets', 'model-preset-update', 'model-group-update'],
  ),
  entry(
    'environment-model-providers',
    'server',
    'botSettings.section.modelProviders',
    'host',
    ['modelSources.manage', 'modelSources.manage'],
    ['model-providers', 'model-provider-remove', 'engine-account-add'],
  ),
  entry(
    'environment-bot-run',
    'cpu',
    'botSettings.section.models',
    'host',
    ['models.configure', 'models.configure'],
    [
      'loadout-default-set',
      'idle-compaction-set',
      'compaction-threshold-set',
      'host-preferences-set',
    ],
  ),
  entry('environment-team', 'users', 'botSettings.section.team', 'host', ANYONE, ['team-mode']),
  entry('environment-account', 'user', 'botSettings.section.account', 'host', ANYONE, [
    'human-name-set',
    'human-avatar-set',
  ]),
  entry(
    'environment-approvals',
    'shield-check',
    'botSettings.section.autoApproval',
    'host',
    REVIEWER,
    ['approval-reviewer-model-set', 'approval-template-global-set'],
  ),
  entry('environment-prompts', 'file-text', 'botSettings.section.prompts', 'host', OWNER, [
    'prompt-presets',
    'prompt-global-set',
  ]),
  entry('environment-voice', 'audio-lines', 'botSettings.section.voice', 'host', OWNER, [
    'voice-providers',
    'voice-default-set',
  ]),
  entry(
    'environment-im-apps',
    'message-square-share',
    'botSettings.section.imApps',
    'host',
    ['im.bind', 'im.bind'],
    ['im-apps', 'im-bind'],
  ),
  entry(
    'environment-im-defaults',
    'message-square-share',
    'defaults.title',
    'host',
    ['team.settings', 'team.settings'],
    ['messaging-defaults-set'],
  ),
  entry(
    'environment-im-collaboration',
    'message-square-share',
    'messaging.section.bots',
    'host',
    OWNER,
    ['host-preferences-set'],
  ),
  entry(
    'environment-advanced',
    'sliders-horizontal',
    'botSettings.section.advanced',
    'host',
    OWNER,
    ['host-preferences-set', 'git-status'],
  ),
  entry('environment-usage', 'gauge', 'botSettings.section.usage', 'host', OWNER, [
    'overview-usage',
    'overview-memory',
  ]),
  entry('environment-storage', 'files', 'storage.title', 'host', OWNER, [
    'storage-usage',
    'storage-cleanup-preview',
  ]),
  entry('environment-connections', 'plug', 'connections.remote.title', 'host', ANYONE, [
    'connection-host',
    'connect-account-hosts',
  ]),
  entry(
    'environment-notifications',
    'bell',
    'remoteHosts.notifications.forHost',
    'device',
    ANYONE,
    ['browser-notifications'],
  ),
];

const TWINS: Readonly<Record<string, string>> = {
  'environment-models': 'model-presets',
  'environment-model-providers': 'model-providers',
  'environment-bot-run': 'models',
  'environment-team': 'team',
  'environment-account': 'account',
  'environment-approvals': 'auto-approval',
  'environment-prompts': 'prompts',
  'environment-voice': 'voice',
  'environment-im-apps': 'im-apps',
  'environment-im-defaults': 'im-defaults',
  'environment-im-collaboration': 'im-collaboration',
  'environment-advanced': 'advanced',
  'environment-usage': 'usage',
  'environment-storage': 'data-privacy',
  'environment-connections': 'devices',
  'environment-notifications': 'notifications',
};

export const SETTINGS_CATALOG: ReadonlyMap<string, SettingsCatalogEntry> = new Map(
  ENTRIES.map((item) => [item.id, { ...item, twin: TWINS[item.id] }]),
);

export function remoteTwinOf(localId: string): string | undefined {
  return Object.keys(TWINS).find((remoteId) => TWINS[remoteId] === localId);
}

export function sectionForHost(current: string | undefined, remote: boolean): string {
  const fallback = remote ? 'environment-models' : 'models';
  if (current === undefined) return fallback;
  if (Object.hasOwn(TWINS, current)) return remote ? current : (TWINS[current] ?? fallback);
  if (DEVICE_SETTINGS_SECTIONS.has(current)) return current;
  return remote ? (remoteTwinOf(current) ?? fallback) : current;
}

export function isLocalHostSection(id: string): boolean {
  return !Object.hasOwn(TWINS, id) && !DEVICE_SETTINGS_SECTIONS.has(id);
}

const UNLISTED: Omit<SettingsCatalogEntry, 'id'> = {
  icon: 'settings-2',
  labelKey: 'settings.nav',
  environment: 'host',
  read: 'owner',
  write: 'owner',
  cli: [],
};

export function settingsCatalogEntry(id: string): SettingsCatalogEntry {
  return SETTINGS_CATALOG.get(id) ?? { id, ...UNLISTED };
}

export const DEVICE_SETTINGS_SECTIONS: ReadonlySet<string> = new Set(
  ENTRIES.filter((item) => item.environment === 'device').map((item) => item.id),
);

export function settingsSectionIcon(id: string): string {
  return settingsCatalogEntry(id).icon;
}

export interface SettingsViewer {
  readonly member: boolean;
  readonly team: TeamViewer | undefined;
}

export function settingsAccessAllowed(access: SettingsAccess, viewer: SettingsViewer): boolean {
  if (access === 'any' || !viewer.member) return true;
  if (access === 'owner') return false;
  return viewer.team?.permissions.includes(access) === true;
}

export function settingsSectionVisible(id: string, viewer: SettingsViewer): boolean {
  return settingsAccessAllowed(settingsCatalogEntry(id).read, viewer);
}

export function settingsSectionWritable(id: string, viewer: SettingsViewer): boolean {
  return settingsAccessAllowed(settingsCatalogEntry(id).write, viewer);
}
