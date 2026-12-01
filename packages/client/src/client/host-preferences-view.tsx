import { useMemo, useSyncExternalStore, type ReactElement } from 'react';

import {
  ApprovalReviewSessionsVisibilitySetting,
  AssignmentConcurrencyRow,
  BotHopLimitRow,
  BotSessionsVisibilitySetting,
  DeveloperModeSetting,
  GroupAutoAcceptSetting,
} from './bot-mode-setting-rows.js';
import { BotModePrefs, botModePrefsFace, type BotModePrefsSnapshot } from './bot-mode-prefs.js';
import type { BridgeCall } from './bridge.js';
import { SettingsSection } from './ds/settings-row.js';
import { hostPreferencesScope } from './host-preferences-scope.js';
import type { BotHarnessTranslate } from './locale.js';
import { useMountedResource } from './mounted-resource.js';

interface Props {
  call: BridgeCall;
  t: BotHarnessTranslate;
}

function hostPreferences(call: BridgeCall) {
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

function useHostPreferences({ call, t }: Props) {
  const host = useMemo(() => hostPreferences(call), [call]);
  const mount = useMountedResource<HTMLElement>(() => {
    host.prefs.attach(host.scope);
    void host.scope.refresh();
    return () => host.prefs.dispose();
  }, [host]);
  return { mount, rows: { ...host.face, useBotModePrefs: host.useBotModePrefs, t } };
}

export function HostCollaborationSettings(props: Props): ReactElement {
  const { mount, rows } = useHostPreferences(props);
  return (
    <SettingsSection title={props.t('messaging.section.bots')} rootRef={mount}>
      <GroupAutoAcceptSetting {...rows} />
      <BotHopLimitRow {...rows} />
    </SettingsSection>
  );
}

export function HostAssignmentSettings(props: Props): ReactElement {
  const { mount, rows } = useHostPreferences(props);
  return (
    <SettingsSection title={props.t('models.section.run')} rootRef={mount}>
      <AssignmentConcurrencyRow {...rows} />
    </SettingsSection>
  );
}

export function HostAdvancedSettings(props: Props): ReactElement {
  const { mount, rows } = useHostPreferences(props);
  return (
    <SettingsSection title={props.t('advanced.section.developer')} rootRef={mount}>
      <DeveloperModeSetting {...rows} />
      <BotSessionsVisibilitySetting {...rows} />
      <ApprovalReviewSessionsVisibilitySetting {...rows} />
    </SettingsSection>
  );
}
