import type { ConnectionDiagnostic } from '@botharness/host-client/connection-diagnostic';
import type { ConnectHost } from '@botharness/host-client/connect-account';
import { useRouter } from 'expo-router';
import { useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, View, type ViewInstance } from 'react-native';
import { cloudAvailable } from '../../cloud/available';
import { cloudError } from '../../cloud/client';
import { cloudClient, useCloudSnapshot } from '../../cloud/native';
import {
  cloudViewScope,
  createWorkspaceDirectory,
  type CloudWorkspace,
} from '../../cloud/workspace-directory';
import { cloudEnvironmentKey, computerEnvironmentKey } from '../../host/conversation-environments';
import { liveGlance } from '../../host/host-glance';
import {
  useHostSession,
  useHostSessions,
  useHostSnapshot,
  useInbox,
} from '../../host/host-session';
import { accountHostLookId } from '../../host/account-host-look';
import { connectAccount } from '../../host/native-connect-account';
import { useHostLooks } from '../../host/native-host-look';
import { useEnvironmentScope, useOnlyEnvironment } from '../../host/environment-scope';
import { watchAccountHosts } from '../../host/watch-account-hosts';
import { useDesignTheme } from '../design/theme';
import { space } from '../design/tokens';
import { useMounted } from '../mounted';
import { ReadFailure } from '../primitives/read-failure';
import type { MenuAction } from '../primitives/action-menu-button';
import { SheetAddButton } from '../primitives/sheet-add-button';
import { SheetHeader } from '../primitives/sheet-header';
import { SheetScreen } from '../primitives/sheet-screen';
import { Text } from '../primitives/text';
import { useStrings } from '../strings';
import { EnvironmentList } from './environment-sheet-list';
import type { EnvironmentBlock } from './environment-sheet-list-model';
import {
  accountHostRow,
  allEnvironmentsRow,
  cloudServiceRow,
  hostRow,
  workspaceRow,
} from './environment-sheet-rows';
import {
  hostDrawerRows,
  hostSections,
  settleHostPlaces,
  unpairedAccountHosts,
  type HostPlaces,
} from './host-drawer-model';
import { bindEnvironmentSheet, closeThen, hostDrawer } from './host-drawer-state';
import { chooseCloudWorkspace } from './native-workspace-navigation';

const workspaceDirectory = createWorkspaceDirectory(cloudClient);

export function EnvironmentSheetScreen() {
  const t = useStrings();
  const theme = useDesignTheme();
  const router = useRouter();
  const { saved, hosts, client, inbox } = useHostSession();
  const [filter] = useEnvironmentScope();
  const only = useOnlyEnvironment();
  const connection = useHostSnapshot(client, true).connection;
  const list = useInbox(inbox, true);
  const feeds = useHostSessions(true);
  const cloud = useCloudSnapshot();
  const directory = useSyncExternalStore(
    workspaceDirectory.subscribe,
    workspaceDirectory.getSnapshot,
  );
  const [linked, setLinked] = useState<ConnectHost[]>([]);
  const [directoryFailure, setDirectoryFailure] = useState<ConnectionDiagnostic>();
  const [directoryBusy, setDirectoryBusy] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [selectionError, setSelectionError] = useState<string>();
  const accountRefresh = useRef(() => {});
  const glances = useMemo(
    () =>
      Object.fromEntries(
        feeds.map((host) => [
          host.saved.hostId,
          {
            ...liveGlance(host.snapshot.connection, host.attention),
            ...(host.attention.status === 'ready'
              ? {
                  unread: Object.values(host.attention.unread ?? {}).filter((count) => count > 0)
                    .length,
                }
              : {}),
          },
        ]),
      ),
    [feeds],
  );
  const rows = useMemo(
    () => hostDrawerRows(hosts, saved?.hostId, glances, liveGlance(connection, list)),
    [hosts, saved?.hostId, glances, connection, list],
  );
  const [places, setPlaces] = useState<HostPlaces>({});
  const settled = settleHostPlaces(places, rows);
  if (settled !== places) setPlaces(settled);
  const { online, offline } = hostSections(rows, settled);
  const split = offline.length > 0;
  const unpaired = unpairedAccountHosts(linked, hosts);
  const looks = useHostLooks([
    ...hosts.map((host) => host.hostId),
    ...unpaired.map((host) => accountHostLookId(host.id)),
  ]);
  const cloudKey = JSON.stringify(cloud.rows.map(cloudViewScope));

  const mount = useMounted<ViewInstance>(() => bindEnvironmentSheet(() => router.back()), [router]);
  const accounts = useMounted<ViewInstance>(() => {
    const watcher = watchAccountHosts({
      account: connectAccount,
      update: setLinked,
      failed: setDirectoryFailure,
      busy: setDirectoryBusy,
      onResume: (refresh) => {
        const subscription = AppState.addEventListener('change', (state) => {
          if (state === 'active') refresh();
        });
        return () => subscription.remove();
      },
    });
    accountRefresh.current = watcher.refresh;
    return () => {
      accountRefresh.current = () => {};
      watcher.close();
    };
  }, []);
  const workspaces = useMounted<ViewInstance>(() => {
    if (!cloudAvailable || !cloud.ready) return;
    void workspaceDirectory.refresh(cloud.rows);
    return () => workspaceDirectory.clear();
  }, [cloud.ready, cloudKey]);

  const choose = async (workspace: CloudWorkspace) => {
    if (selecting || cloud.busy || directory.busy) return;
    const current = hostDrawer.beginWorkspaceSelection();
    setSelecting(true);
    setSelectionError(undefined);
    try {
      await chooseCloudWorkspace(workspace, current);
    } catch (error) {
      if (current()) setSelectionError(cloudError(error));
    } finally {
      setSelecting(false);
    }
  };

  const allSelected = filter === 'all';
  const adds: MenuAction[] = [
    {
      label: t.pairAnother,
      icon: 'computer',
      testID: 'environment-add-pair',
      run: () => closeThen(() => hostDrawer.pairNew()),
    },
    ...(cloudAvailable
      ? [
          {
            label: t.workspaceAdd.join,
            icon: 'join' as const,
            testID: 'environment-add-join',
            run: () => closeThen(() => router.push('/cloud-join')),
          },
        ]
      : []),
  ];
  const ctx = { theme, t };
  const hostRows = (list: typeof rows) =>
    list.map((row) =>
      hostRow(ctx, row, looks(row.hostId), filter === computerEnvironmentKey(row.hostId)),
    );
  const cloudRow = (instanceId: string) =>
    cloud.rows.find((row) => row.config.instanceId === instanceId);
  const blocks: EnvironmentBlock[] = [
    ...(split && only !== undefined
      ? []
      : [
          {
            kind: 'section' as const,
            key: 'computers',
            title: t.environmentSheet.computers,
            footer: rows.length === 0 ? t.workspaceAdd.noComputers : undefined,
            rows: [
              ...(only === undefined
                ? [
                    allEnvironmentsRow(ctx, [...online, ...offline], looks, allSelected, () =>
                      closeThen(() => hostDrawer.selectAll()),
                    ),
                  ]
                : []),
              ...(split ? [] : hostRows(online)),
            ],
          },
        ]),
    ...(split && online.length > 0
      ? [{ kind: 'section' as const, key: 'online', title: t.hostOnline, rows: hostRows(online) }]
      : []),
    ...(split
      ? [
          {
            kind: 'section' as const,
            key: 'offline',
            title: t.hostOffline,
            rows: hostRows(offline),
          },
        ]
      : []),
    ...(cloudAvailable
      ? [
          {
            kind: 'section' as const,
            key: 'cloud',
            title: t.environmentSheet.cloud,
            footer:
              cloud.ready && !directory.busy && directory.entries.length === 0
                ? t.workspaceEmpty
                : undefined,
            rows: [
              ...directory.entries.flatMap((entry) => [
                ...entry.workspaces.map((workspace) =>
                  workspaceRow(
                    ctx,
                    workspace,
                    entry.server,
                    filter ===
                      cloudEnvironmentKey(
                        cloudViewScope(cloudRow(entry.instanceId)),
                        workspace.organizationId,
                      ),
                    selecting || cloud.busy || directory.busy,
                    () => void choose(workspace),
                  ),
                ),
                ...(entry.hasSession
                  ? []
                  : [
                      cloudServiceRow(
                        ctx,
                        entry.instanceId + ':sign-in',
                        cloudRow(entry.instanceId)?.config.name ?? entry.instanceId,
                        entry.server,
                        () => closeThen(() => router.push('/cloud-services')),
                      ),
                    ]),
                ...(entry.hasSession &&
                !directory.busy &&
                (entry.error || entry.membersAfter !== null || entry.guestsAfter !== null)
                  ? [
                      {
                        key: entry.instanceId + ':more',
                        title: entry.error ? t.retry : t.cloudOrganizations.more,
                        ...(entry.error
                          ? { detail: `${new URL(entry.server).host}: ${entry.error}` }
                          : {}),
                        icon: 'add' as const,
                        onPress: () => void workspaceDirectory.more(entry.instanceId),
                      },
                    ]
                  : []),
              ]),
              ...(directory.busy
                ? [{ key: 'loading', title: t.workspaceLoading, busy: true }]
                : []),
            ],
          },
        ]
      : []),
    ...(selectionError
      ? [
          {
            kind: 'note' as const,
            key: 'selection-error',
            node: (
              <Text accessibilityLiveRegion="polite" style={{ paddingHorizontal: space.x2 }}>
                {selectionError}
              </Text>
            ),
          },
        ]
      : []),
    ...(unpaired.length === 0
      ? []
      : [
          {
            kind: 'section' as const,
            key: 'unpaired',
            title: t.pairAccount.drawerTitle,
            rows: unpaired.map((host) =>
              accountHostRow(ctx, host, looks(accountHostLookId(host.id)), () =>
                closeThen(() =>
                  router.push({ pathname: '/pair/account', params: { account: host.id } }),
                ),
              ),
            ),
          },
        ]),
    ...(directoryFailure
      ? [
          {
            kind: 'note' as const,
            key: 'directory-failure',
            node: (
              <ReadFailure
                title={t.pairAccount.directoryFailed}
                detail={JSON.stringify(directoryFailure, null, 2)}
                busy={directoryBusy}
                onRetry={() => accountRefresh.current()}
              />
            ),
          },
        ]
      : []),
    ...(cloudAvailable
      ? [
          {
            kind: 'section' as const,
            key: 'manage',
            rows: [
              {
                key: 'cloud-services',
                testID: 'environment-cloud-services',
                title: t.workspaceAdd.manage,
                icon: 'open' as const,
                disclosure: true,
                onPress: () => closeThen(() => router.push('/cloud-services')),
              },
            ],
          },
        ]
      : []),
  ];
  const header = (
    <SheetHeader
      title={t.environmentSheet.title}
      onClose={() => router.back()}
      trailing={
        <SheetAddButton testID="environment-add" label={t.environmentSheet.add} actions={adds} />
      }
    />
  );
  return (
    <SheetScreen onMount={mount}>
      <View ref={accounts} collapsable={false} style={{ flex: 1 }}>
        <View ref={workspaces} collapsable={false} style={{ flex: 1 }}>
          <EnvironmentList header={header} testID="environment-sheet" blocks={blocks} />
        </View>
      </View>
    </SheetScreen>
  );
}
