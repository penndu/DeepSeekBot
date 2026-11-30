import type { HostClient } from '@botharness/host-client/client';
import type { ReactElement } from 'react';

import { SettingsRows, SettingsSection } from './ds/settings-row.js';
import { HostCollaborationSettings } from './host-collaboration-settings.js';
import { HumanNameSettings } from './human-name-settings.js';
import type { BotHarnessTranslate } from './locale.js';
import { MessagingDefaultsSettings } from './messaging-defaults-settings.js';
import { remoteHostSettings } from './remote-host-actions.js';

export function RemoteMessagingSettings({
  client,
  t,
}: {
  client: HostClient;
  t: BotHarnessTranslate;
}): ReactElement {
  const settings = remoteHostSettings(client);
  return (
    <SettingsRows>
      <SettingsSection title={t('messaging.section.me')}>
        <HumanNameSettings
          call={settings.call}
          store={settings.store}
          onSaved={async () => undefined}
          t={t}
        />
      </SettingsSection>
      <HostCollaborationSettings call={settings.call} t={t} />
      <MessagingDefaultsSettings call={settings.call} t={t} />
    </SettingsRows>
  );
}
