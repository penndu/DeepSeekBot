import {
  SETTINGS_SECTIONS,
  settingsAccessAllowed,
  type SettingsSectionId,
  type SettingsViewer,
} from '@botharness/host-client/shared/settings-catalog';
import { useHostSession } from './host-session';
import { useSettingsViewer } from './member-permissions';

export type SettingsAccessLevel = 'hidden' | 'read' | 'write';

export function settingsAccess(id: SettingsSectionId, viewer: SettingsViewer): SettingsAccessLevel {
  const section = SETTINGS_SECTIONS.find((item) => item.id === id);
  if (section === undefined || !settingsAccessAllowed(section.read, viewer)) return 'hidden';
  return settingsAccessAllowed(section.write, viewer) ? 'write' : 'read';
}

export function useSettingsAccess(): (id: SettingsSectionId) => SettingsAccessLevel {
  const { saved, client } = useHostSession();
  const live = useSettingsViewer(client);
  const viewer = live ?? { member: saved?.member !== undefined, team: undefined };
  return (id) => settingsAccess(id, viewer);
}
