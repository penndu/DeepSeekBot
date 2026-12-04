import { router } from 'expo-router';
import { View } from 'react-native';
import type { CloudWorkspace } from '../../cloud/workspace-directory';
import type { ConnectHost } from '@botharness/host-client/connect-account';
import { connectAccount } from '../../host/native-connect-account';
import type { HostGlance } from '../../host/host-glance';
import { SavedHostsWriteError } from '@botharness/host-client/hosts';
import { hostSession } from '../../host/host-session';
import { useHostLook } from '../../host/native-host-look';
import {
  hostColorInk,
  hostTileFill,
  shownHostName,
  type HostLook,
} from '@botharness/host-client/ui/design/host-look';
import { clampScaledIconSize } from '../design/scaled-icon-size';
import { useDesignTheme, type DesignTheme } from '../design/theme';
import { edge, radius, space, workspaceStack } from '../design/tokens';
import { showActionMenu, showAppDialog } from '../primitives/app-dialog';
import { useStrings, t } from '../strings';
import { HostTile } from './host-tile';
import { ComputerTile, computerStatusDot } from './computer-row';
import type { EnvironmentRowModel, EnvironmentTile } from './environment-sheet-list-model';
import type { MenuAction } from '../primitives/action-menu-button';
import type { HostDrawerRow } from './host-drawer-model';
import { ChatsIcon, CloudIcon } from './icons';
import { noticeHostKept } from '../unpair-notice';
import { closeEnvironmentSheet, closeThen, hostDrawer } from './host-drawer-state';

function statusText(glance: HostGlance): string {
  if (glance.refusal === 'sign-in-required') return t.hostSignInRequired;
  if (glance.refusal === 'member-suspended') return t.hostMemberSuspended;
  const status = glance.status;
  return status === 'online'
    ? t.hostOnline
    : status === 'offline'
      ? t.hostOffline
      : status === 'refused'
        ? t.hostRefused
        : t.hostChecking;
}

function isMemberHost(hostId: string): boolean {
  return hostSession
    .getState()
    .hosts.some((host) => host.hostId === hostId && host.member !== undefined);
}

function confirmUnpair(row: HostDrawerRow, name: string): void {
  const member = isMemberHost(row.hostId);
  showAppDialog(
    member ? t.teamSignIn.signOutTitle.replace('{host}', name) : t.unpairHost(name),
    member ? t.teamSignIn.signOutBody : t.unpairHostDetail,
    [
      { text: t.cancel, style: 'cancel' },
      {
        text: member ? t.teamSignIn.signOut : t.unpair,
        style: 'destructive',
        onPress: () => {
          if (hostSession.getState().hosts.length <= 1) closeEnvironmentSheet();
          return hostSession.unpair(row.hostId).then(
            (result) => {
              if (result?.current === true && row.current && router.canDismiss())
                router.dismissAll();
              noticeHostKept(result, name);
            },
            (error: unknown) =>
              error instanceof SavedHostsWriteError
                ? showAppDialog(
                    `${t.unpairFailed} ${t.savedComputersKeychainFailed}`,
                    t.savedComputersErrorDetail(error.message),
                    [{ text: t.done }],
                  )
                : showAppDialog(
                    `${t.unpairFailed} ${error instanceof Error ? error.message : String(error)}`,
                    undefined,
                    [{ text: t.done }],
                  ),
          );
        },
      },
    ],
  );
}

function hostMenuActions(row: HostDrawerRow, name: string): MenuAction[] {
  const member = isMemberHost(row.hostId);
  return [
    ...(row.glance.refusal === 'sign-in-required'
      ? [
          {
            label: t.teamSignIn.again,
            icon: 'person' as const,
            run: () =>
              closeThen(() =>
                router.push({ pathname: '/pair/team', params: { host: row.hostId } }),
              ),
          },
        ]
      : []),
    {
      label: t.connectionRoutes.title,
      icon: 'connection',
      run: () =>
        closeThen(() =>
          router.push({ pathname: '/host-connection', params: { hostId: row.hostId } }),
        ),
    },
    {
      label: t.hostCustomize,
      icon: 'settings',
      run: () =>
        closeThen(() => router.push({ pathname: '/host-look', params: { hostId: row.hostId } })),
    },
    ...(row.current
      ? []
      : [
          {
            label: t.showHost,
            icon: 'computer' as const,
            run: () => closeThen(() => void hostDrawer.select(row.hostId)),
          },
        ]),
    ...(member
      ? [
          {
            label: t.teamSignIn.switchAccount,
            icon: 'person' as const,
            run: () =>
              closeThen(() =>
                router.push({
                  pathname: '/pair/team',
                  params: { host: row.hostId, switch: '1' },
                }),
              ),
          },
        ]
      : []),
    {
      label: member ? t.teamSignIn.signOut : t.unpair,
      icon: 'close',
      run: () => confirmUnpair(row, name),
      destructive: true,
    },
  ];
}

function openHostMenu(row: HostDrawerRow, name: string): void {
  showActionMenu(
    name,
    hostMenuActions(row, name).map((action) => ({
      text: action.label,
      icon: action.icon,
      style: action.destructive === true ? ('destructive' as const) : ('default' as const),
      onPress: action.run,
    })),
  );
}

function hostRowLabel(
  t: ReturnType<typeof useStrings>,
  row: HostDrawerRow,
  name: string,
  selected: boolean,
): string {
  const pending = row.glance.pending ?? 0;
  const unread = row.glance.unread ?? 0;
  return [
    name,
    selected ? t.showing : undefined,
    statusText(row.glance),
    pending > 0 ? t.hostPending(pending) : undefined,
    unread > 0 ? t.hostUnread(unread) : undefined,
  ]
    .filter((part) => part !== undefined)
    .join(', ');
}

function tileSize(theme: DesignTheme): number {
  return clampScaledIconSize(
    workspaceStack.tile,
    theme.fontScale,
    workspaceStack.tile * workspaceStack.tileMaxScale,
  );
}

function hostTile(
  theme: DesignTheme,
  look: HostLook,
  key: string,
  name: string,
  frame: Pick<EnvironmentTile, 'inset' | 'corner' | 'ring'>,
): EnvironmentTile {
  return {
    key,
    name,
    icon: look.icon,
    fill: hostTileFill(theme.scheme, theme.color, look.color, theme.layer.sheet.inset),
    ink:
      look.color === undefined
        ? theme.color.fg
        : hostColorInk(theme.scheme, theme.color, look.color),
    size: tileSize(theme),
    ...frame,
  };
}

export type RowContext = { theme: DesignTheme; t: ReturnType<typeof useStrings> };

export function allEnvironmentsRow(
  { theme, t }: RowContext,
  rows: readonly HostDrawerRow[],
  looks: (hostId: string) => HostLook,
  selected: boolean,
  onPress: () => void,
): EnvironmentRowModel {
  const shown = rows.slice(0, workspaceStack.max);
  return {
    key: 'all',
    testID: 'environment-all',
    title: t.allEnvironmentsRow,
    ...(shown.length === 0
      ? {}
      : {
          tiles: shown.map((row) => {
            const look = looks(row.hostId);
            return hostTile(theme, look, row.hostId, shownHostName(look, row.hostName), {
              inset: workspaceStack.ring,
              corner: radius.md,
              ring: theme.layer.sheet.fill,
            });
          }),
        }),
    tile:
      shown.length > 0 ? (
        <StackedHostTiles rows={rows} />
      ) : (
        <ChatsIcon color={theme.color.accent} size={workspaceStack.tile} />
      ),
    check: selected,
    selected,
    onPress,
  };
}

export const loadAccountName = () => connectAccount.email().then((email) => email ?? undefined);

function StackedHostTile({ row, first }: { row: HostDrawerRow; first: boolean }) {
  const theme = useDesignTheme();
  const look = useHostLook(row.hostId);
  return (
    <View
      style={{
        marginLeft: first ? 0 : -workspaceStack.overlap,
        padding: workspaceStack.ring,
        borderRadius: radius.md,
        backgroundColor: theme.layer.sheet.fill,
      }}
    >
      <HostTile
        hostName={shownHostName(look, row.hostName)}
        icon={look.icon}
        size={tileSize(theme)}
        fill={hostTileFill(theme.scheme, theme.color, look.color, theme.layer.sheet.inset)}
        ink={
          look.color === undefined
            ? theme.color.fg
            : hostColorInk(theme.scheme, theme.color, look.color)
        }
      />
    </View>
  );
}

export function StackedHostTiles({ rows }: { rows: readonly HostDrawerRow[] }) {
  return (
    <View testID="drawer-all-stack" style={{ flexDirection: 'row' }}>
      {rows.slice(0, workspaceStack.max).map((row, index) => (
        <StackedHostTile key={row.hostId} row={row} first={index === 0} />
      ))}
    </View>
  );
}

export function hostRow(
  { theme, t }: RowContext,
  row: HostDrawerRow,
  look: HostLook,
  selected: boolean,
): EnvironmentRowModel {
  const name = shownHostName(look, row.hostName);
  return {
    key: row.hostId,
    testID: `drawer-host-${row.hostId}`,
    title: name,
    detail: statusText(row.glance),
    detailDot: computerStatusDot(theme, row.glance.status),
    singleLine: true,
    glance: row.glance,
    tiles: [
      hostTile(theme, look, row.hostId, name, { inset: space.x1 + edge.focus, corner: radius.lg }),
    ],
    tile: (
      <ComputerTile
        look={look}
        name={name}
        current={selected}
        size={tileSize(theme)}
        rest="transparent"
      />
    ),
    menu: {
      label: t.hostMore(name),
      actions: hostMenuActions(row, name),
      onOpen: () => openHostMenu(row, name),
    },
    selected,
    accessibilityLabel: hostRowLabel(t, row, name, selected),
    onPress: () => closeThen(() => void hostDrawer.select(row.hostId)),
  };
}

export function accountHostRow(
  { theme, t }: RowContext,
  host: ConnectHost,
  look: HostLook,
  onPress: () => void,
): EnvironmentRowModel {
  const name = shownHostName(look, host.name);
  const status = host.waiting ? t.pairAccount.waiting : t.pairAccount.tryConnection;
  const actions: MenuAction[] = [
    {
      label: t.hostCustomize,
      icon: 'settings',
      run: () =>
        closeThen(() => router.push({ pathname: '/host-look', params: { account: host.id } })),
    },
  ];
  return {
    key: 'account:' + host.id,
    testID: 'workspace-account-' + host.id,
    title: name,
    detail: status,
    detailDot: host.waiting ? theme.color.warning : theme.color.muted,
    singleLine: true,
    tiles: [
      {
        ...hostTile(theme, look, host.id, name, {
          inset: space.x1 + edge.focus,
          corner: radius.lg,
        }),
        size: workspaceStack.tile,
      },
    ],
    tile: (
      <ComputerTile
        look={look}
        name={name}
        current={false}
        size={workspaceStack.tile}
        rest="transparent"
      />
    ),
    menu: {
      label: t.hostMore(name),
      actions,
      onOpen: () =>
        showActionMenu(
          name,
          actions.map((action) => ({ text: action.label, icon: action.icon, onPress: action.run })),
        ),
    },
    accessibilityLabel: [t.pairAccount.pairWith(name), status].join(', '),
    onPress,
  };
}

export function workspaceRow(
  { theme, t }: RowContext,
  workspace: CloudWorkspace,
  server: string,
  selected: boolean,
  disabled: boolean,
  onPress: () => void,
): EnvironmentRowModel {
  const role = workspace.role === 'guest' ? t.workspaceGuest : t.cloudOrganizations[workspace.role];
  const host = new URL(server).host;
  return {
    key: workspace.instanceId + ':' + workspace.organizationId,
    testID: 'workspace-cloud-' + workspace.instanceId + '-' + workspace.organizationId,
    title: workspace.name,
    detail: [role, host].join(' · '),
    singleLine: true,
    tiles: [
      {
        key: workspace.organizationId,
        name: workspace.name,
        fill: theme.layer.sheet.inset,
        ink: theme.color.fg,
        size: tileSize(theme),
        inset: 0,
        corner: radius.md,
      },
    ],
    tile: (
      <HostTile
        hostName={workspace.name}
        size={tileSize(theme)}
        fill={theme.layer.sheet.inset}
        ink={theme.color.fg}
      />
    ),
    check: selected,
    selected,
    accessibilityLabel: [workspace.name, role, host].join(', '),
    onPress: disabled ? undefined : onPress,
  };
}

export function cloudServiceRow(
  { theme, t }: RowContext,
  key: string,
  name: string,
  server: string,
  onPress: () => void,
): EnvironmentRowModel {
  const address = connectionAddress(server);
  return {
    key,
    title: name,
    detail: [t.cloudJoin.signIn, address].join(' · '),
    singleLine: true,
    symbol: 'cloud',
    tile: <CloudIcon color={theme.color.muted} size={tileSize(theme)} />,
    accessibilityLabel: [name, t.cloudJoin.signIn, address].join(', '),
    onPress,
  };
}

function connectionAddress(route: string | undefined): string {
  try {
    return route ? new URL(route).host : '';
  } catch {
    return '';
  }
}
