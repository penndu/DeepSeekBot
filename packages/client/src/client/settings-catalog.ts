import {
  SETTINGS_SECTIONS,
  settingsAccessAllowed,
  type SettingsSection,
  type SettingsSectionId,
  type SettingsViewer,
} from '@botharness/host-client/shared/settings-catalog';
import type { BotHarnessKey } from './locale.js';

export interface SettingsCatalogEntry extends SettingsSection {
  readonly icon: string;
  readonly labelKey: BotHarnessKey;
}

export const HOST_LOOKS_SECTION = 'host-looks' satisfies SettingsSectionId;

const PRESENTATION: Readonly<
  Record<SettingsSectionId, readonly [icon: string, labelKey: BotHarnessKey]>
> = {
  appearance: ['palette', 'botSettings.section.appearance'],
  'host-looks': ['paintbrush', 'environment.settings.hostLooks'],
  messaging: ['message-square', 'botSettings.section.messaging'],
  notifications: ['bell', 'botSettings.section.notifications'],
  shortcuts: ['keyboard', 'shortcuts.title'],
  companions: ['bot', 'botSettings.section.companions'],
  account: ['user', 'botSettings.section.account'],
  general: ['settings', 'botSettings.section.general'],
  'model-providers': ['server', 'botSettings.section.modelProviders'],
  models: ['cpu', 'botSettings.section.models'],
  'model-presets': ['list', 'botSettings.section.modelPresets'],
  'auto-approval': ['shield-check', 'botSettings.section.autoApproval'],
  prompts: ['file-text', 'botSettings.section.prompts'],
  voice: ['audio-lines', 'botSettings.section.voice'],
  connectors: ['cable', 'botSettings.section.connectors'],
  'im-apps': ['message-square-share', 'botSettings.section.imApps'],
  'im-defaults': ['message-square-share', 'defaults.title'],
  'im-collaboration': ['message-square-share', 'messaging.section.bots'],
  computer: ['monitor', 'botSettings.section.computer'],
  browser: ['globe', 'botSettings.section.browser'],
  team: ['users', 'botSettings.section.team'],
  devices: ['smartphone', 'botSettings.section.devices'],
  usage: ['gauge', 'botSettings.section.usage'],
  'data-privacy': ['archive', 'botSettings.section.dataPrivacy'],
  advanced: ['sliders-horizontal', 'botSettings.section.advanced'],
  plugins: ['puzzle', 'botSettings.section.plugins'],
  about: ['info', 'botSettings.section.about'],
  'environment-models': ['list', 'botSettings.section.modelPresets'],
  'environment-model-providers': ['server', 'botSettings.section.modelProviders'],
  'environment-bot-run': ['cpu', 'botSettings.section.models'],
  'environment-team': ['users', 'botSettings.section.team'],
  'environment-account': ['user', 'botSettings.section.account'],
  'environment-approvals': ['shield-check', 'botSettings.section.autoApproval'],
  'environment-prompts': ['file-text', 'botSettings.section.prompts'],
  'environment-voice': ['audio-lines', 'botSettings.section.voice'],
  'environment-im-apps': ['message-square-share', 'botSettings.section.imApps'],
  'environment-im-defaults': ['message-square-share', 'defaults.title'],
  'environment-im-collaboration': ['message-square-share', 'messaging.section.bots'],
  'environment-advanced': ['sliders-horizontal', 'botSettings.section.advanced'],
  'environment-usage': ['gauge', 'botSettings.section.usage'],
  'environment-storage': ['files', 'storage.title'],
  'environment-connections': ['plug', 'connections.remote.title'],
  'environment-notifications': ['bell', 'remoteHosts.notifications.forHost'],
};

export const SETTINGS_CATALOG: ReadonlyMap<string, SettingsCatalogEntry> = new Map(
  SETTINGS_SECTIONS.map((section) => {
    const [icon, labelKey] = PRESENTATION[section.id];
    return [section.id, { ...section, icon, labelKey }];
  }),
);

const TWINS: Readonly<Record<string, string>> = Object.fromEntries(
  SETTINGS_SECTIONS.flatMap(({ id, twin }) => (twin === undefined ? [] : [[id, twin]])),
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
  readWith: [],
  writeWith: [],
};

export function settingsCatalogEntry(id: string): SettingsCatalogEntry {
  return SETTINGS_CATALOG.get(id) ?? { id, ...UNLISTED };
}

export const DEVICE_SETTINGS_SECTIONS: ReadonlySet<string> = new Set(
  SETTINGS_SECTIONS.filter((item) => item.environment === 'device').map((item) => item.id),
);

export function settingsSectionIcon(id: string): string {
  return settingsCatalogEntry(id).icon;
}

export function settingsSectionVisible(id: string, viewer: SettingsViewer): boolean {
  return settingsAccessAllowed(settingsCatalogEntry(id).read, viewer);
}

export function settingsSectionWritable(id: string, viewer: SettingsViewer): boolean {
  return settingsAccessAllowed(settingsCatalogEntry(id).write, viewer);
}
