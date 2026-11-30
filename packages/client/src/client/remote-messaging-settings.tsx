import type { HostClient } from '@botharness/host-client/client';
import type { ReactElement } from 'react';

import { SettingsRows } from './ds/settings-row.js';
import { HostCollaborationSettings } from './host-preferences-view.js';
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
      <HostCollaborationSettings call={settings.call} t={t} />
      <MessagingDefaultsSettings call={settings.call} t={t} />
    </SettingsRows>
  );
}
