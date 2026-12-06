export type SettingsEnvironment = 'device' | 'host';

export type SettingsAccess = 'any' | 'owner' | `${string}.${string}`;

export interface SettingsCommands {
  readonly readWith: readonly string[];
  readonly writeWith: readonly string[];
}

export interface SettingsSection extends SettingsCommands {
  readonly id: string;
  readonly environment: SettingsEnvironment;
  readonly read: SettingsAccess;
  readonly write: SettingsAccess;
  readonly twin?: string | undefined;
  readonly issue?: `#${number}` | undefined;
}

type Access = readonly [read: SettingsAccess, write: SettingsAccess];
type Commands = readonly [readWith: readonly string[], writeWith: readonly string[]];

const ANYONE: Access = ['any', 'any'];
const OWNER: Access = ['owner', 'owner'];
const REVIEWER: Access = ['approvals.reviewer', 'approvals.reviewer'];
const MODELS: Access = ['models.configure', 'models.configure'];
const SOURCES: Access = ['modelSources.manage', 'modelSources.manage'];
const IM: Access = ['im.bind', 'im.bind'];
const TEAM_SETTINGS: Access = ['team.settings', 'team.settings'];
const ANYONE_READS_MODELS: Access = ['any', 'models.configure'];
const ANYONE_READS: Access = ['any', 'owner'];

const PREFERENCES: Commands = [['client-preferences-get'], ['client-preferences-set']];
const ACCOUNT: Commands = [
  ['human-identity', 'human-avatars'],
  ['human-name-set', 'human-avatar-set'],
];
const MODEL_GROUPS: Commands = [
  ['model-presets', 'model-groups'],
  ['model-preset-update', 'model-group-update'],
];
const APPROVALS: Commands = [
  ['approval-reviewer-model', 'approval-templates'],
  ['approval-reviewer-model-set', 'approval-template-global-set'],
];
const PROMPTS: Commands = [['prompt-presets'], ['prompt-global-set']];
const VOICE: Commands = [['voice-providers', 'voice-defaults'], ['voice-default-set']];
const IM_APPS: Commands = [['im-apps'], ['im-bind']];
const IM_DEFAULTS: Commands = [['messaging-defaults'], ['messaging-defaults-set']];
const USAGE: Commands = [['overview-usage', 'overview-memory'], []];
const BOT_RUN = ['loadout-default-set', 'idle-compaction-set', 'compaction-threshold-set'] as const;

const define = <const Id extends string>(
  id: Id,
  environment: SettingsEnvironment,
  [read, write]: Access,
  [readWith, writeWith]: Commands,
  twin?: string,
) => ({ id, environment, read, write, readWith, writeWith, twin });

const SECTIONS = [
  define('appearance', 'device', ANYONE, [
    ['appearance-get', 'wallpaper-get', 'client-layout-get', 'window-zoom-get'],
    ['appearance-set', 'wallpaper-select', 'client-layout-set', 'window-zoom-set'],
  ]),
  define('host-looks', 'device', OWNER, [['host-look'], ['host-look']]),
  define('messaging', 'device', ANYONE, PREFERENCES),
  define('notifications', 'device', ANYONE, PREFERENCES),
  define('shortcuts', 'device', ANYONE, [['client-shortcuts-get'], ['client-shortcuts-set']]),
  define('companions', 'device', OWNER, [['client-companions-get'], ['client-companions-set']]),
  define('account', 'host', ANYONE, [
    [...ACCOUNT[0], 'marketplace-author'],
    [...ACCOUNT[1], 'marketplace-author'],
  ]),
  define('general', 'host', ANYONE_READS, [
    ['client-preferences-get', 'window-zoom-setup-status', 'onboarding'],
    ['client-preferences-set', 'window-zoom-setup-enable', 'onboarding'],
  ]),
  define('model-providers', 'host', SOURCES, [
    ['model-providers', 'engine-accounts'],
    ['model-provider-add', 'model-provider-edit', 'engine-account-add'],
  ]),
  define('models', 'host', MODELS, [
    ['loadouts', 'idle-compaction', 'settings'],
    [...BOT_RUN, 'settings-set'],
  ]),
  define('model-presets', 'host', ANYONE_READS_MODELS, MODEL_GROUPS),
  define('auto-approval', 'host', REVIEWER, APPROVALS),
  define('prompts', 'host', OWNER, PROMPTS),
  define('voice', 'host', OWNER, VOICE),
  define('connectors', 'host', OWNER, [['connectors'], ['connector-connect', 'connector-key-set']]),
  define('im-apps', 'host', IM, IM_APPS),
  define('im-defaults', 'host', TEAM_SETTINGS, IM_DEFAULTS),
  define('im-collaboration', 'host', OWNER, [
    ['host-preferences', 'settings'],
    ['host-preferences-set', 'settings-set'],
  ]),
  define('computer', 'host', OWNER, [
    ['computer-target', 'settings'],
    ['computer-target', 'settings-set'],
  ]),
  define('browser', 'host', OWNER, [['settings'], ['settings-set']]),
  define('team', 'host', ANYONE, [
    ['team-mode', 'members', 'roles'],
    ['team-mode', 'members', 'roles'],
  ]),
  define('devices', 'host', OWNER, [
    ['devices', 'relationships'],
    ['device-offer', 'device-revoke', 'host-revoke-browser-sessions', 'relationships'],
  ]),
  define('usage', 'host', OWNER, USAGE),
  define('data-privacy', 'host', OWNER, [
    ['storage-usage', 'telemetry-status', 'data-reset-preview'],
    ['profile-backup-export', 'telemetry-set', 'storage-cleanup-confirm', 'data-reset-confirm'],
  ]),
  define('advanced', 'host', OWNER, [['settings', 'git-status'], ['settings-set']]),
  define('plugins', 'host', OWNER, [['plugin-check'], ['plugin-install']]),
  define('about', 'host', OWNER, [['release-check', 'plugin-check'], ['release-install']]),
  define('environment-models', 'host', ANYONE_READS_MODELS, MODEL_GROUPS, 'model-presets'),
  define(
    'environment-model-providers',
    'host',
    SOURCES,
    [
      ['model-providers', 'engine-accounts'],
      ['model-provider-remove', 'engine-account-add'],
    ],
    'model-providers',
  ),
  define(
    'environment-bot-run',
    'host',
    MODELS,
    [
      ['loadouts', 'idle-compaction', 'host-preferences'],
      [...BOT_RUN, 'host-preferences-set'],
    ],
    'models',
  ),
  define('environment-team', 'host', ANYONE, [['team-mode'], ['team-mode']], 'team'),
  define('environment-account', 'host', ANYONE, ACCOUNT, 'account'),
  define('environment-approvals', 'host', REVIEWER, APPROVALS, 'auto-approval'),
  define('environment-prompts', 'host', OWNER, PROMPTS, 'prompts'),
  define('environment-voice', 'host', OWNER, VOICE, 'voice'),
  define('environment-im-apps', 'host', IM, IM_APPS, 'im-apps'),
  define('environment-im-defaults', 'host', TEAM_SETTINGS, IM_DEFAULTS, 'im-defaults'),
  define(
    'environment-im-collaboration',
    'host',
    OWNER,
    [['host-preferences'], ['host-preferences-set']],
    'im-collaboration',
  ),
  define(
    'environment-advanced',
    'host',
    OWNER,
    [['host-preferences', 'git-status'], ['host-preferences-set']],
    'advanced',
  ),
  define('environment-usage', 'host', OWNER, USAGE, 'usage'),
  define(
    'environment-storage',
    'host',
    OWNER,
    [['storage-usage', 'storage-cleanup-preview'], ['storage-cleanup-confirm']],
    'data-privacy',
  ),
  define(
    'environment-connections',
    'host',
    ANYONE,
    [['connection-host', 'connect-account-hosts'], ['connection-host']],
    'devices',
  ),
  define(
    'environment-notifications',
    'device',
    ANYONE,
    [['browser-notifications'], ['browser-notifications']],
    'notifications',
  ),
] as const;

export type SettingsSectionId = (typeof SECTIONS)[number]['id'];

export const SETTINGS_SECTIONS: readonly (SettingsSection & { readonly id: SettingsSectionId })[] =
  SECTIONS;

export interface SettingsViewer {
  readonly member: boolean;
  readonly team: { readonly permissions: readonly string[] } | undefined;
}

export function settingsAccessAllowed(access: SettingsAccess, viewer: SettingsViewer): boolean {
  if (access === 'any' || !viewer.member) return true;
  if (access === 'owner') return false;
  return viewer.team?.permissions.includes(access) === true;
}
