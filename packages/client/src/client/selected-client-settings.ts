import {
  companionSettingsDomain,
  dmActionsSettingsDomain,
} from './local-preference-settings-control.js';
import type { WindowCompanions } from './window-companions.js';
import type { Appearance } from './appearance.js';
import { clientSettings } from './client-settings-control.js';
import type { DesktopNotificationPrefs } from './desktop-notifications.js';
import {
  preferenceSettingsDomain,
  type PreferenceDisplay,
  type PreferenceLocale,
} from './preference-settings-control.js';
import type { ShortcutBindings } from './shortcut-bindings.js';
import { shortcutSettingsDomain } from './shortcut-settings-control.js';

export function mountSelectedClientSettings(
  appearance: Appearance,
  locale: PreferenceLocale,
  notifications: DesktopNotificationPrefs,
  shortcuts: ShortcutBindings,
  display: PreferenceDisplay,
  companions: WindowCompanions,
): () => void {
  const offPreferences = clientSettings.register(
    'preferences',
    preferenceSettingsDomain(appearance, locale, notifications, display),
  );
  const offShortcuts = clientSettings.register('shortcuts', shortcutSettingsDomain(shortcuts));
  const offCompanions = clientSettings.register('companions', companionSettingsDomain(companions));
  const offDmActions = clientSettings.register('dm-actions', dmActionsSettingsDomain());
  return () => {
    offDmActions();
    offCompanions();
    offShortcuts();
    offPreferences();
  };
}
