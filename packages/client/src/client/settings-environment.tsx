import * as stylex from '@stylexjs/stylex';
import { useMemo, useRef, useState, type ReactElement } from 'react';

import type { HostClient } from '@botharness/host-client/client';

import { shownHostName } from '@botharness/host-client/ui/design/host-look';
import { Icon } from './ds/icon.js';
import { EnvironmentReconnect } from './environment-reconnect-progress.js';
import { space } from './ds/tobs.stylex.js';
import { Note } from './ds/note.js';
import { Button } from './ds/button.js';
import { Select } from './ds/select.js';
import { SettingsRow, SettingsRows, SettingsSection } from './ds/settings-row.js';
import { useHostLook } from './host-looks.js';
import type { BotHarnessTranslate } from './locale.js';
import {
  HostAdvancedSettings,
  HostAssignmentSettings,
  HostCollaborationSettings,
} from './host-preferences-view.js';
import { secretInputBlocked } from './secret-input.js';
import { ModelPresetsSettings } from './model-presets-settings.js';
import { ModelProvidersSettings } from './model-providers-settings.js';
import { RemoteTeamSummary } from './remote-team-summary.js';
import { openConnectionHost } from './environment-settings-source.js';
import { HostLookSettings } from './host-look-settings.js';
import { OverviewMemoryView } from './overview-memory-view.js';
import { OverviewUsageView } from './overview-usage-view.js';
import { remoteHostSettingsSource } from './remote-host-settings-source.js';
import { RemoteNotificationSettings } from './remote-notification-settings.js';
import { remoteHostActions, remoteHostSettings } from './remote-host-actions.js';
import {
  AutoApprovalSection,
  PromptsSection,
  VoiceSection,
  BotRunSettings,
  ChatProfileSettings,
} from './bot-settings-sections.js';
import { useMountedResource } from './mounted-resource.js';
import { GitSettings } from './git-settings.js';
import { createImApps, ImAppsSection } from './im-apps-section.js';
import { MessagingDefaultsSettings } from './messaging-defaults-settings.js';
import { StorageSettings } from './storage-settings.js';
import type { RemoteHosts } from './remote-hosts.js';
import { TargetName } from './target-name.js';
import { loadTeamMode, setOwnerPassword } from './team-bridge.js';
import { TeamOwnerPasswordDialog } from './team-settings.js';

const styles = stylex.create({
  offline: { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: space.x3 },
});

export type SettingsEnvironments = Pick<
  RemoteHosts,
  'getSnapshot' | 'subscribe' | 'client' | 'notifications'
>;

export interface SettingsEnvironmentOption {
  readonly hostId: string;
  readonly name: string;
}

const JOIN_COMPUTER = '__join-computer';

export function EnvironmentSwitcher({
  here,
  remotes,
  value,
  onChange,
  onJoin,
  t,
}: {
  here: SettingsEnvironmentOption;
  remotes: readonly SettingsEnvironmentOption[];
  value: string;
  onChange: (hostId: string) => void;
  onJoin?: (() => void) | undefined;
  t: BotHarnessTranslate;
}): ReactElement {
  return (
    <Select
      label={t('environment.settings.target')}
      value={value}
      align="start"
      options={[
        ...[here, ...remotes].map((option) => ({
          value: option.hostId,
          label: <TargetName hostId={option.hostId} name={option.name} />,
        })),
        ...(onJoin === undefined
          ? []
          : [
              {
                value: JOIN_COMPUTER,
                icon: <Icon name="plus" />,
                label: t('connections.join'),
              },
            ]),
      ]}
      onChange={(hostId) => {
        if (hostId === JOIN_COMPUTER) onJoin?.();
        else if (hostId !== value) onChange(hostId);
      }}
    />
  );
}

export {
  REMOTE_HOST_LOOK_ALIAS,
  REMOTE_SETTINGS_SECTIONS,
  isRemoteSettingsSection,
  remoteSettingsRows,
  type RemoteSettingsSection,
} from './remote-settings-rows.js';
import { REMOTE_SETTINGS_SECTIONS, type RemoteSettingsSection } from './remote-settings-rows.js';

export function RemoteEnvironmentSection({
  environments,
  hostId,
  name,
  section,
  quiet = false,
  t,
}: {
  environments: SettingsEnvironments;
  hostId: string;
  name: string;
  section: RemoteSettingsSection;
  quiet?: boolean;
  t: BotHarnessTranslate;
}): ReactElement | null {
  const remote = environments.getSnapshot().hosts.find((entry) => entry.host.hostId === hostId);
  const client = environments.client(hostId);
  const retained = useRef({ hostId, client });
  if (retained.current.hostId !== hostId || client !== undefined)
    retained.current = { hostId, client };
  const shownClient = client ?? retained.current.client;
  const displayName = shownHostName(useHostLook(hostId), name);
  const connected = remote?.snapshot.connection.status === 'connected' && client !== undefined;
  const offline = (
    <div data-settings-offline="" {...stylex.props(styles.offline)}>
      <Note tone="danger">
        {t(
          remote === undefined
            ? 'environment.settings.disconnected'
            : remote.snapshot.connection.status === 'refused'
              ? 'remoteHosts.refused'
              : 'remoteHosts.offline',
          { name: displayName },
        )}
      </Note>
      <EnvironmentReconnect
        connection={remote?.snapshot.connection}
        hasRoster={remote?.snapshot.roster !== undefined}
        onRetry={client === undefined ? undefined : () => client.retryNow('manual_retry')}
        t={t}
      />
    </div>
  );
  if (section === REMOTE_SETTINGS_SECTIONS.hostNotifications)
    return (
      <RemoteNotificationSettings
        key={hostId}
        hostId={hostId}
        notifications={environments.notifications}
        t={t}
      />
    );
  if (section === REMOTE_SETTINGS_SECTIONS.hostConnections)
    return remote === undefined ? (
      offline
    ) : (
      <>
        <SettingsRows>
          <SettingsRow
            title={displayName}
            description={t('environment.settings.connectionHere', { name: displayName })}
            control={
              <Button variant="outline" onClick={() => openConnectionHost(hostId)}>
                {t('privateTunnel.panel.manage')}
              </Button>
            }
          />
        </SettingsRows>
        {connected && client !== undefined && remote.host.member === undefined ? (
          <RemoteOwnerPassword key={hostId} client={client} t={t} />
        ) : null}
      </>
    );
  if (section === REMOTE_SETTINGS_SECTIONS.hostModels) {
    if (shownClient === undefined) return offline;
    return (
      <>
        {connected ? null : offline}
        <RemoteModelPresets key={hostId} hostId={hostId} client={shownClient} t={t} />
      </>
    );
  }
  if (!connected || client === undefined) return quiet ? null : offline;
  return <RemoteHostData key={hostId} client={client} name={displayName} section={section} t={t} />;
}

export function RemoteModelPresets({
  hostId,
  client,
  t,
}: {
  hostId: string;
  client: HostClient;
  t: BotHarnessTranslate;
}): ReactElement | null {
  const [access, setAccess] = useState({ client, generation: 0 });
  if (access.client !== client) {
    setAccess({ client, generation: access.generation + 1 });
    return null;
  }
  const settings = remoteHostSettings(client);
  return (
    <ModelPresetsSettings
      key={access.generation}
      hostId={hostId}
      call={settings.call}
      actions={settings.actions}
      secretsBlocked={secretInputBlocked(client)}
      t={t}
    />
  );
}

function RemoteOwnerPassword({ client, t }: { client: HostClient; t: BotHarnessTranslate }) {
  const { call } = remoteHostSettings(client);
  const [available, setAvailable] = useState(false);
  const [open, setOpen] = useState(false);
  const mount = useMountedResource<HTMLDivElement>(() => {
    const controller = new AbortController();
    setAvailable(false);
    void loadTeamMode(call, controller.signal)
      .then((view) => {
        if (!controller.signal.aborted) setAvailable(view.viewer.owner && view.ownerPasswordSet);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [call]);
  return (
    <div ref={mount}>
      {available ? (
        <SettingsRow
          title={t('team.ownerPassword.title')}
          control={
            <Button variant="outline" onClick={() => setOpen(true)}>
              {t('team.ownerPassword.change')}
            </Button>
          }
        />
      ) : null}
      {available && open ? (
        <TeamOwnerPasswordDialog
          t={t}
          hasPassword
          thenEnable={false}
          onCancel={() => setOpen(false)}
          onSubmit={async (password, current, signOutOthers) => {
            await setOwnerPassword(call, password, current, signOutOthers);
            setOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}

export function LocalHostAppearance({
  hostId,
  name,
  title,
  t,
}: {
  hostId: string | undefined;
  name: string;
  title?: string | undefined;
  t: BotHarnessTranslate;
}): ReactElement {
  if (hostId === undefined) return <Note>{t('environment.settings.loadingIdentity')}</Note>;
  return (
    <HostLookSettings key={hostId} hostId={hostId} name={name} available title={title} t={t} />
  );
}

export function HostLooksSection({
  here,
  remotes,
  t,
}: {
  here: { hostId: string | undefined; name: string };
  remotes: readonly { hostId: string; name: string }[];
  t: BotHarnessTranslate;
}): ReactElement {
  return (
    <SettingsRows>
      {here.hostId === undefined ? (
        <Note>{t('environment.settings.loadingIdentity')}</Note>
      ) : (
        <NamedHostLook hostId={here.hostId} name={here.name} t={t} />
      )}
      {remotes.map((remote) => (
        <NamedHostLook key={remote.hostId} hostId={remote.hostId} name={remote.name} t={t} />
      ))}
    </SettingsRows>
  );
}

function NamedHostLook({
  hostId,
  name,
  t,
}: {
  hostId: string;
  name: string;
  t: BotHarnessTranslate;
}): ReactElement {
  const shown = shownHostName(useHostLook(hostId), name);
  return <HostLookSettings hostId={hostId} name={name} title={shown} t={t} />;
}

function RemoteImApps({ client, t }: { client: HostClient; t: BotHarnessTranslate }): ReactElement {
  const settings = remoteHostSettings(client);
  const imApps = useMemo(
    () => createImApps({ call: settings.call, actions: settings.actions }),
    [settings],
  );
  const mount = useMountedResource<HTMLDivElement>(() => {
    const lifetime = new AbortController();
    void settings.actions.refreshRoster(lifetime.signal).catch(() => undefined);
    return () => lifetime.abort();
  }, [settings]);
  return (
    <div ref={mount}>
      <ImAppsSection imApps={imApps} store={settings.store} call={settings.call} t={t} />
    </div>
  );
}

function RemoteHostApprovals({
  client,
  t,
}: {
  client: HostClient;
  t: BotHarnessTranslate;
}): ReactElement {
  const settings = remoteHostSettings(client);
  const mount = useMountedResource<HTMLDivElement>(() => {
    const lifetime = new AbortController();
    void settings.actions.refreshRoster(lifetime.signal).catch(() => undefined);
    return () => lifetime.abort();
  }, [settings]);
  return (
    <div ref={mount}>
      <AutoApprovalSection
        actions={settings.actions}
        call={settings.call}
        store={settings.store}
        t={t}
      />
    </div>
  );
}

function RemoteHostData({
  client,
  name,
  section,
  t,
}: {
  client: HostClient;
  name: string;
  section: RemoteSettingsSection;
  t: BotHarnessTranslate;
}): ReactElement {
  const settings = remoteHostSettings(client);
  const source = useMemo(() => remoteHostSettingsSource(client), [client]);
  if (section === REMOTE_SETTINGS_SECTIONS.hostModelProviders)
    return (
      <ModelProvidersSettings
        call={settings.call}
        secretsBlocked={secretInputBlocked(client)}
        t={t}
      />
    );
  if (section === REMOTE_SETTINGS_SECTIONS.hostBotRun)
    return (
      <BotRunSettings
        actions={settings.actions}
        call={settings.call}
        concurrency={<HostAssignmentSettings call={settings.call} t={t} />}
        t={t}
      />
    );
  if (section === REMOTE_SETTINGS_SECTIONS.hostTeam)
    return <RemoteTeamSummary call={settings.call} t={t} />;
  if (section === REMOTE_SETTINGS_SECTIONS.hostAccount)
    return (
      <SettingsRows>
        <ChatProfileSettings
          actions={settings.actions}
          call={settings.call}
          store={settings.store}
          onSaved={async () => undefined}
          t={t}
        />
      </SettingsRows>
    );
  if (section === REMOTE_SETTINGS_SECTIONS.hostApprovals)
    return <RemoteHostApprovals client={client} t={t} />;
  if (section === REMOTE_SETTINGS_SECTIONS.hostPrompts)
    return <PromptsSection actions={remoteHostActions(client)} t={t} />;
  if (section === REMOTE_SETTINGS_SECTIONS.hostVoice)
    return <VoiceSection actions={remoteHostActions(client)} t={t} />;
  if (section === REMOTE_SETTINGS_SECTIONS.hostImApps)
    return <RemoteImApps client={client} t={t} />;
  if (section === REMOTE_SETTINGS_SECTIONS.hostImDefaults)
    return (
      <SettingsRows>
        <MessagingDefaultsSettings call={settings.call} t={t} />
      </SettingsRows>
    );
  if (section === REMOTE_SETTINGS_SECTIONS.hostImCollaboration)
    return (
      <SettingsRows>
        <HostCollaborationSettings call={settings.call} t={t} />
      </SettingsRows>
    );
  if (section === REMOTE_SETTINGS_SECTIONS.hostAdvanced)
    return (
      <SettingsRows>
        <HostAdvancedSettings call={settings.call} t={t} />
        <SettingsSection>
          <GitSettings call={settings.call} t={t} />
        </SettingsSection>
      </SettingsRows>
    );
  if (section === REMOTE_SETTINGS_SECTIONS.hostStorage)
    return (
      <StorageSettings
        source={source.storage}
        title={t('remoteHosts.settings.storageTitle', { name })}
        t={t}
      />
    );
  return (
    <>
      <OverviewUsageView actions={source.usage} t={t} />
      <OverviewMemoryView actions={source.usage} t={t} />
    </>
  );
}
