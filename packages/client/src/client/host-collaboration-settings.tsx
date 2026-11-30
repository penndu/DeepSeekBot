import { useMemo, useSyncExternalStore, type ReactElement } from 'react';

import { BotHopLimitRow, GroupAutoAcceptSetting } from './bot-mode-setting-rows.js';
import { BotModePrefs, botModePrefsFace, type BotModePrefsSnapshot } from './bot-mode-prefs.js';
import type { BridgeCall } from './bridge.js';
import { SettingsSection } from './ds/settings-row.js';
import { hostPreferencesScope } from './host-preferences-scope.js';
import type { BotHarnessTranslate } from './locale.js';
import { useMountedResource } from './mounted-resource.js';

function hostCollaboration(call: BridgeCall) {
  const prefs = new BotModePrefs();
  const source = prefs.source;
  return {
    prefs,
    scope: hostPreferencesScope(call),
    face: botModePrefsFace(prefs),
    useBotModePrefs<T>(selector: (value: BotModePrefsSnapshot) => T): T {
      return selector(useSyncExternalStore(source.subscribe, source.getSnapshot));
    },
  };
}

export function HostCollaborationSettings({
  call,
  t,
}: {
  call: BridgeCall;
  t: BotHarnessTranslate;
}): ReactElement {
  const host = useMemo(() => hostCollaboration(call), [call]);
  const mount = useMountedResource<HTMLElement>(() => {
    host.prefs.attach(host.scope);
    void host.scope.refresh();
    return () => host.prefs.dispose();
  }, [host]);
  const rows = { ...host.face, useBotModePrefs: host.useBotModePrefs, t };
  return (
    <SettingsSection title={t('messaging.section.bots')} rootRef={mount}>
      <GroupAutoAcceptSetting {...rows} />
      <BotHopLimitRow {...rows} />
    </SettingsSection>
  );
}
