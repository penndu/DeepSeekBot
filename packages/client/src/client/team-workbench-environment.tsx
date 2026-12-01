import { useMemo, useRef, useSyncExternalStore, type ReactElement } from 'react';

import type { HostClient } from '@botharness/host-client/client';
import type { BridgeActions } from './actions.js';
import type { BridgeCall } from './bridge.js';
import {
  chooseEnvironment,
  currentEnvironment,
  subscribeCurrentEnvironment,
} from './current-environment.js';
import type { DockPanel } from './dock-panels.js';
import { Note } from './ds/note.js';
import { EnvironmentReconnect } from './environment-reconnect-progress.js';
import type { BotHarnessTranslate } from './locale.js';
import { memberPage } from './member-page.js';
import { MessageHostContext, type MessageHost } from './message-host.js';
import { useMountedResource } from './mounted-resource.js';
import { remoteHostSettings } from './remote-host-actions.js';
import { remoteHosts, THIS_HOST, type RemoteHost } from './remote-hosts.js';
import { EnvironmentSwitcher } from './settings-environment.js';
import { TeamWorkbench } from './team-workbench.js';
import { DetailNotice, WorkbenchFrame } from './team-workbench/frame.js';
import {
  TEAM_WORKBENCH_PANEL,
  subscribeTeamSectionRequests,
} from './team-workbench/section-request.js';
import { useThisHost } from './this-host.js';
import { ClientStoreContext } from './use-client-store.js';

function RemoteTeamWorkbench({
  client,
  hostId,
  picker,
  t,
}: {
  client: HostClient;
  hostId: string;
  picker: ReactElement;
  t: BotHarnessTranslate;
}): ReactElement {
  const settings = remoteHostSettings(client);
  const host = useMemo<MessageHost>(
    () => ({ hostId, client, current: () => remoteHosts().client(hostId) === client }),
    [hostId, client],
  );
  const mount = useMountedResource<HTMLSpanElement>(() => {
    const controller = new AbortController();
    void settings.actions.refreshRoster(controller.signal).catch(() => undefined);
    return () => controller.abort();
  }, [settings]);
  return (
    <MessageHostContext.Provider value={host}>
      <ClientStoreContext.Provider value={settings.store}>
        <span ref={mount} hidden />
        <TeamWorkbench call={settings.call} t={t} actions={settings.actions} picker={picker} />
      </ClientStoreContext.Provider>
    </MessageHostContext.Provider>
  );
}

function OfflineTeamWorkbench({
  remote,
  client,
  picker,
  t,
}: {
  remote: RemoteHost;
  client: HostClient | undefined;
  picker: ReactElement;
  t: BotHarnessTranslate;
}): ReactElement {
  return (
    <WorkbenchFrame label={t('team.workbench.title')} top={picker} nav={() => null}>
      <DetailNotice>
        <Note tone="danger">
          {t(
            remote.snapshot.connection.status === 'refused'
              ? 'remoteHosts.refused'
              : 'remoteHosts.offline',
            { name: remote.host.hostName },
          )}
        </Note>
        <EnvironmentReconnect
          connection={remote.snapshot.connection}
          hasRoster={remote.snapshot.roster !== undefined}
          onRetry={client === undefined ? undefined : () => client.retryNow('manual_retry')}
          t={t}
        />
      </DetailNotice>
    </WorkbenchFrame>
  );
}

function OwnerTeamWorkbench({
  call,
  t,
  actions,
}: {
  call: BridgeCall;
  t: BotHarnessTranslate;
  actions: BridgeActions;
}): ReactElement {
  const sources = remoteHosts();
  const { hosts } = useSyncExternalStore(
    sources.subscribe,
    sources.getSnapshot,
    sources.getSnapshot,
  );
  const here = useThisHost();
  const chosen = useSyncExternalStore(
    subscribeCurrentEnvironment,
    currentEnvironment,
    currentEnvironment,
  );
  const remote = hosts.find(({ host }) => host.hostId === chosen?.hostId);
  const client = remote && sources.client(remote.host.hostId);
  const epoch = useRef<{ client: HostClient | undefined; count: number }>({ client, count: 0 });
  if (epoch.current.client !== client) epoch.current = { client, count: epoch.current.count + 1 };
  const local = useMountedResource<HTMLSpanElement>(
    () => subscribeTeamSectionRequests(() => chooseEnvironment(undefined)),
    [],
  );
  const picker = (
    <EnvironmentSwitcher
      here={{ hostId: here.id ?? THIS_HOST, name: here.name ?? t('remoteHosts.this') }}
      remotes={hosts.map(({ host }) => ({ hostId: host.hostId, name: host.hostName }))}
      value={remote?.host.hostId ?? here.id ?? THIS_HOST}
      onChange={(hostId) =>
        chooseEnvironment(hosts.find(({ host }) => host.hostId === hostId)?.host)
      }
      t={t}
    />
  );
  return (
    <>
      <span ref={local} hidden />
      {remote === undefined ? (
        <TeamWorkbench
          key="local"
          call={call}
          t={t}
          actions={actions}
          picker={hosts.length === 0 ? undefined : picker}
        />
      ) : client === undefined || remote.snapshot.connection.status !== 'connected' ? (
        <OfflineTeamWorkbench remote={remote} client={client} picker={picker} t={t} />
      ) : (
        <RemoteTeamWorkbench
          key={`${remote.host.hostId}:${String(epoch.current.count)}`}
          client={client}
          hostId={remote.host.hostId}
          picker={picker}
          t={t}
        />
      )}
    </>
  );
}

export function TeamWorkbenchPanel(props: {
  call: BridgeCall;
  t: BotHarnessTranslate;
  actions: BridgeActions;
}): ReactElement {
  return memberPage() ? <TeamWorkbench {...props} /> : <OwnerTeamWorkbench {...props} />;
}

export function createTeamWorkbenchPanel(
  call: BridgeCall,
  t: BotHarnessTranslate,
  actions: BridgeActions,
): DockPanel {
  return {
    id: TEAM_WORKBENCH_PANEL,
    title: t('team.workbench.title'),
    icon: 'users',
    scope: 'global',
    order: 400,
    presentation: 'workbench',
    defaultPosition: { zone: 'center' },
    component: () => <TeamWorkbenchPanel call={call} t={t} actions={actions} />,
  };
}
