import { Icon } from './ds/icon.js';
import { Button } from './ds/button.js';
import { useRef, useState, useSyncExternalStore, type ReactElement } from 'react';
import * as stylex from '@stylexjs/stylex';

import {
  ALL_HOSTS,
  THIS_HOST,
  remoteHosts,
  relationshipEnrollmentPending,
} from './remote-hosts.js';
import { useRemoteHosts } from './host-tabs.js';
import { EnvironmentReconnectProgress } from './environment-reconnect-progress.js';
import { useThisHost } from './this-host.js';
import { useHostLook, useHostName } from './host-looks.js';
import { HostGlyph } from './host-glyph.js';
import { openHostSettings } from './environment-settings-source.js';
import { ConnectionsDialog } from './connections-dialog.js';
import { ChannelSidebarIcon } from './channel-sidebar-icon.js';
import { Select } from './ds/select.js';
import { IconButton } from './ds/icon-button.js';
import { Tooltip } from './ds/tooltip.js';
import { PointerMenu, type MenuPoint } from './ds/pointer-menu.js';
import { Menu } from './appearance-primitives.js';
import { border, color, radius, size, space, text } from './ds/tokens.stylex.js';
import { useClientStore } from './use-client-store.js';
import type { BotHarnessTranslate } from './locale.js';
import type { DockPanel, DockPanelHost } from './dock-panels.js';
import { environmentUnread } from './environment-activity.js';
import { WORKSPACE_CHANNELS } from './workspace-context.js';
import { memberPage } from './member-page.js';
import { memberStatus } from './environment-member.js';
import { ConfirmDialog, FormDialog } from './ds/form-dialog.js';
import { TextField } from './ds/field.js';
import { TeamSignInDialog } from './team-sign-in-dialog.js';
import type { TeamSignInTarget } from '@botharness/host-client/team-sign-in';
import type { SavedHost } from '@botharness/host-client/hosts';
import { isHostReconnecting, type ConnectionState } from '@botharness/host-client/client-contract';
import { teamHttpsRoute } from '@botharness/host-protocol/team-invitation';

export const ENVIRONMENT_PANEL = 'environments';

export function EnvironmentOffline({
  hostId,
  t,
}: {
  hostId: string;
  t: BotHarnessTranslate;
}): ReactElement | null {
  const snapshot = useRemoteHosts();
  const remote = snapshot.hosts.find(({ host }) => host.hostId === hostId);
  if (!remote || remote.snapshot.connection.status === 'connected') return null;
  if (isHostReconnecting(remote.snapshot.connection, remote.snapshot.roster !== undefined))
    return <EnvironmentReconnectProgress t={t} />;
  return (
    <div role="status" {...stylex.props(styles.status)}>
      {t('environment.offline')}{' '}
      <Button
        size="sm"
        variant="ghost"
        onClick={() => remoteHosts().client(hostId)?.retryNow('manual_retry')}
      >
        {t('environment.reconnect')}
      </Button>
    </div>
  );
}
const styles = stylex.create({
  root: {
    display: 'flex',
    flexDirection: 'column',
    height: '100%',
    minHeight: 0,
  },
  list: { flex: 1, minHeight: 0, overflowY: 'auto', padding: 0 },
  row: {
    display: 'flex',
    alignItems: 'center',
    width: '100%',
    minWidth: 0,
    borderRadius: radius.sm,
    backgroundColor: { default: 'transparent', ':hover': color.hover },
  },
  choose: {
    flex: 1,
    minWidth: 0,
    display: 'flex',
    alignItems: 'center',
    gap: space.x3,
    minHeight: size.row,
    borderWidth: 0,
    borderRadius: radius.sm,
    backgroundColor: 'transparent',
    color: color.fg,
    fontFamily: 'inherit',
    fontSize: text.titleSize,
    lineHeight: text.titleLine,
    cursor: 'pointer',
    paddingBlock: space.x2,
    paddingInline: space.x3,
    textAlign: 'start',
    outline: {
      default: 'none',
      ':focus-visible': `${border.focus} solid ${color.accent}`,
    },
    outlineOffset: '-2px',
  },
  selected: { backgroundColor: color.hover },
  body: { minWidth: 0, flex: 1 },
  name: {
    display: 'block',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    fontWeight: text.strong,
  },
  note: {
    display: 'block',
    color: color.subtle,
    fontSize: text.metaSize,
    lineHeight: text.metaLine,
  },
  count: { flexShrink: 0, color: color.subtle, fontSize: text.metaSize },
  more: {
    marginInlineEnd: space.x2,
    opacity: {
      default: 0,
      [stylex.when.ancestor(':hover')]: 1,
      [stylex.when.ancestor(':focus-within')]: 1,
      '@media (hover: none)': 1,
    },
  },
  moreOpen: { opacity: 1 },
  pickerLabel: {
    display: 'flex',
    alignItems: 'center',
    gap: space.x2,
    minWidth: 0,
    maxWidth: '100%',
    lineHeight: text.bodyLine,
  },
  pickerName: {
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  status: { paddingBlock: space.x2, paddingInline: space.x3 },
});

function EnvironmentRow({
  id,
  hostId,
  name,
  unread,
  status,
  selected,
  onManage,
  reconnect = false,
  account,
  t,
}: {
  id: string;
  hostId: string;
  name: string;
  unread: number | undefined;
  status?: string | undefined;
  selected: boolean;
  onManage: () => void;
  reconnect?: boolean;
  account?: MemberActions | undefined;
  t: BotHarnessTranslate;
}): ReactElement {
  const look = useHostLook(hostId);
  const label = useHostName(hostId, name);
  const choose = useRef<HTMLButtonElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState<{ kind: 'anchor' } | { kind: 'pointer'; point: MenuPoint }>();
  const items = [
    {
      id: 'settings',
      label: t('environment.settings'),
      icon: <ChannelSidebarIcon name="settings" />,
    },
    ...(reconnect && account?.signInRequired !== true
      ? [
          {
            id: 'reconnect',
            label: t('environment.reconnect'),
            icon: <Icon name="refresh-cw" size={16} />,
          },
        ]
      : []),
    ...(account === undefined
      ? []
      : [
          ...(account.signInAgain === undefined
            ? []
            : [{ id: 'sign-in-again', label: t('environment.signInAgain') }]),
          { id: 'switch-account', label: t('environment.switchAccount') },
          { id: 'sign-out', label: t('environment.signOut'), danger: true },
        ]),
  ];
  const closeMenu = (): void => {
    setMenu(undefined);
  };
  const selectMenu = (action: string): void => {
    setMenu(undefined);
    if (action === 'settings') onManage();
    if (action === 'reconnect') remoteHosts().client(id)?.retryNow('manual_retry');
    if (action === 'sign-in-again') account?.signInAgain?.();
    if (action === 'switch-account') account?.switchAccount();
    if (action === 'sign-out') account?.signOut();
  };
  return (
    <div
      {...stylex.props(
        stylex.defaultMarker(),
        styles.row,
        (selected || menu !== undefined) && styles.selected,
      )}
      data-environment={id}
    >
      <button
        ref={choose}
        type="button"
        aria-pressed={selected}
        {...stylex.props(styles.choose)}
        onClick={() => remoteHosts().select(id)}
        onContextMenu={(event) => {
          event.preventDefault();
          setMenu({
            kind: 'pointer',
            point: { x: event.clientX, y: event.clientY },
          });
        }}
        onKeyDown={(event) => {
          if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
          event.preventDefault();
          const rect = event.currentTarget.getBoundingClientRect();
          setMenu({ kind: 'pointer', point: { x: rect.left, y: rect.bottom } });
        }}
      >
        <HostGlyph look={look} />
        <span {...stylex.props(styles.body)}>
          <span {...stylex.props(styles.name)}>{label}</span>
          {status ? <span {...stylex.props(styles.note)}>{status}</span> : null}
        </span>
        <span
          {...stylex.props(styles.count)}
          aria-label={
            unread === undefined
              ? t('environment.unavailable')
              : t('roster.unreadCount', { count: String(unread) })
          }
        >
          {unread === undefined ? '…' : unread}
        </span>
      </button>
      <Menu
        open={menu?.kind === 'anchor'}
        portal
        dense
        align="end"
        autoFocus
        returnFocus={() => more.current}
        anchor={
          <IconButton
            ref={more}
            size="inline"
            tone="subtle"
            xstyle={[styles.more, menu !== undefined && styles.moreOpen]}
            aria-label={t('environment.moreNamed', { name: label })}
            aria-haspopup="menu"
            aria-expanded={menu !== undefined}
            onClick={() => setMenu(menu === undefined ? { kind: 'anchor' } : undefined)}
          >
            <Icon name="ellipsis" size={16} />
          </IconButton>
        }
        items={items}
        onSelect={selectMenu}
        onClose={closeMenu}
      />
      {menu?.kind === 'pointer' ? (
        <PointerMenu
          point={menu.point}
          anchor={<span aria-hidden="true" />}
          autoFocus
          returnFocus={() => choose.current}
          items={items}
          onSelect={selectMenu}
          onClose={closeMenu}
        />
      ) : null}
    </div>
  );
}

export function EnvironmentFilter({ t }: { t: BotHarnessTranslate }): ReactElement | null {
  return memberPage() ? null : <OwnerEnvironmentFilter t={t} />;
}

function OwnerEnvironmentFilter({ t }: { t: BotHarnessTranslate }): ReactElement {
  const snapshot = useRemoteHosts();
  const local = useThisHost();
  const sources = remoteHosts();
  return (
    <Select
      label={t('environment.scope')}
      value={snapshot.tab}
      options={[
        { value: ALL_HOSTS, label: t('remoteHosts.all') },
        {
          value: THIS_HOST,
          label: (
            <EnvironmentName
              hostId={local.id ?? THIS_HOST}
              name={local.name ?? t('remoteHosts.this')}
            />
          ),
        },
        ...snapshot.hosts.map(({ host }) => ({
          value: host.hostId,
          label: <EnvironmentName hostId={host.hostId} name={host.hostName} />,
        })),
      ]}
      onChange={(scope) => sources.select(scope)}
    />
  );
}

export function EnvironmentName({ hostId, name }: { hostId: string; name: string }): ReactElement {
  const label = useHostName(hostId, name);
  const look = useHostLook(hostId);
  return (
    <span {...stylex.props(styles.pickerLabel)}>
      <HostGlyph look={look} />
      <span {...stylex.props(styles.pickerName)}>{label}</span>
    </span>
  );
}

export function EnvironmentPanel({ t }: { t: BotHarnessTranslate }): ReactElement | null {
  return memberPage() ? null : <OwnerEnvironmentPanel t={t} />;
}

let environmentJoinOpen = false;
const environmentJoinListeners = new Set<() => void>();

export function openEnvironmentJoin(
  panels: Pick<DockPanelHost, 'available' | 'open' | 'subscribe'>,
  activate: () => void,
): void {
  if (memberPage()) return;
  const open = (): void => {
    panels.open(ENVIRONMENT_PANEL);
    setEnvironmentJoinOpen(true);
  };
  if (panels.available()) {
    open();
    return;
  }
  const unsubscribe = panels.subscribe(() => {
    if (!panels.available()) return;
    clearTimeout(timeout);
    unsubscribe();
    open();
  });
  const timeout = setTimeout(unsubscribe, 10_000);
  activate();
}

function setEnvironmentJoinOpen(open: boolean): void {
  if (environmentJoinOpen === open) return;
  environmentJoinOpen = open;
  for (const listener of environmentJoinListeners) listener();
}

function subscribeEnvironmentJoin(listener: () => void): () => void {
  environmentJoinListeners.add(listener);
  return () => environmentJoinListeners.delete(listener);
}

function getEnvironmentJoinOpen(): boolean {
  return environmentJoinOpen;
}

export function EnvironmentAddAction({ t }: { t: BotHarnessTranslate }): ReactElement | null {
  const adding = useSyncExternalStore(
    subscribeEnvironmentJoin,
    getEnvironmentJoinOpen,
    getEnvironmentJoinOpen,
  );
  if (memberPage()) return null;
  return (
    <>
      <Tooltip label={t('remoteHosts.add')} side="bottom">
        <IconButton aria-label={t('remoteHosts.add')} onClick={() => setEnvironmentJoinOpen(true)}>
          <ChannelSidebarIcon name="plus" />
        </IconButton>
      </Tooltip>
      {adding ? (
        <ConnectionsDialog joinComputer t={t} onClose={() => setEnvironmentJoinOpen(false)} />
      ) : null}
    </>
  );
}

interface MemberActions {
  signInRequired: boolean;
  signInAgain?: (() => void) | undefined;
  switchAccount(): void;
  signOut(): void;
}

function memberRoute(host: SavedHost): string | undefined {
  return host.routes.find((route) => teamHttpsRoute(route));
}

function OwnerEnvironmentPanel({ t }: { t: BotHarnessTranslate }): ReactElement {
  const snapshot = useRemoteHosts();
  const [team, setTeam] = useState<TeamSignInTarget>();
  const [switching, setSwitching] = useState<{
    route: string;
    username: string;
    error?: string;
  }>();
  const [signingOut, setSigningOut] = useState<SavedHost>();
  const actions = (host: SavedHost, connection: ConnectionState): MemberActions | undefined => {
    const route = memberRoute(host);
    if (host.member === undefined || route === undefined) return undefined;
    const username = host.member.username;
    return {
      signInRequired: connection.status === 'refused' && connection.code === 'sign-in-required',
      signInAgain:
        username === '' ? undefined : () => setTeam({ kind: 'address', route, username }),
      switchAccount: () => setSwitching({ route, username: '' }),
      signOut: () => setSigningOut(host),
    };
  };
  const local = useThisHost();
  const localUnread = useClientStore((state) =>
    state.activityList.attentionStatus === 'ready'
      ? Object.values(state.activityList.channelUnread).reduce((sum, count) => sum + count, 0)
      : undefined,
  );
  const localStatus = useClientStore((state) => state.activityList.attentionStatus);
  return (
    <div {...stylex.props(styles.root)} data-environment-panel="">
      <div {...stylex.props(styles.list)}>
        <div {...stylex.props(styles.row, snapshot.tab === ALL_HOSTS && styles.selected)}>
          <button
            type="button"
            {...stylex.props(styles.choose)}
            aria-pressed={snapshot.tab === ALL_HOSTS}
            onClick={() => remoteHosts().select(ALL_HOSTS)}
          >
            <ChannelSidebarIcon name="globe" />
            <span {...stylex.props(styles.name)}>{t('remoteHosts.all')}</span>
          </button>
        </div>
        <EnvironmentRow
          id={THIS_HOST}
          hostId={local.id ?? THIS_HOST}
          name={local.name ?? t('remoteHosts.this')}
          unread={localUnread}
          status={
            localStatus === 'ready'
              ? undefined
              : t(localStatus === 'error' ? 'environment.unavailable' : 'environment.loading')
          }
          selected={snapshot.tab === THIS_HOST}
          onManage={() => {
            openHostSettings();
          }}
          t={t}
        />
        {snapshot.hosts.map((remote) => (
          <EnvironmentRow
            key={remote.host.hostId}
            id={remote.host.hostId}
            hostId={remote.host.hostId}
            name={remote.host.hostName}
            unread={
              remote.snapshot.connection.status === 'connected'
                ? environmentUnread(remote.inbox)
                : undefined
            }
            reconnect={remote.snapshot.connection.status !== 'connected'}
            account={actions(remote.host, remote.snapshot.connection)}
            selected={snapshot.tab === remote.host.hostId}
            status={
              memberStatus(remote.host, remote.snapshot.connection, t) ??
              (relationshipEnrollmentPending(remote.host)
                ? t('environment.confirming')
                : remote.snapshot.connection.status === 'connected'
                  ? remote.inbox.status === 'ready'
                    ? environmentUnread(remote.inbox) === undefined
                      ? t('environment.partial')
                      : remote.host.member === undefined
                        ? undefined
                        : t('environment.signedInAs', { name: remote.host.member.displayName })
                    : t(
                        remote.inbox.status === 'error'
                          ? 'environment.unavailable'
                          : 'environment.loading',
                      )
                  : t('environment.offline'))
            }
            onManage={() => {
              openHostSettings({
                hostId: remote.host.hostId,
                hostName: remote.host.hostName,
              });
            }}
            t={t}
          />
        ))}
      </div>
      {team === undefined ? null : (
        <TeamSignInDialog
          target={team}
          {...(switching === undefined
            ? {}
            : {
                onStartError: (message: string) => {
                  setTeam(undefined);
                  setSwitching({ ...switching, error: message });
                },
              })}
          onClose={() => {
            setTeam(undefined);
            setSwitching(undefined);
          }}
          onDone={() => {
            setTeam(undefined);
            setSwitching(undefined);
          }}
          t={t}
        />
      )}
      {switching === undefined || team !== undefined ? null : (
        <FormDialog
          title={t('environment.switchAccount')}
          labels={{ close: t('common.close'), cancel: t('common.cancel') }}
          submitLabel={t('teamSignIn.continue')}
          submitDisabled={switching.username.trim() === ''}
          onCancel={() => setSwitching(undefined)}
          onClose={() => setSwitching(undefined)}
          error={switching.error}
          onSubmit={() => {
            setTeam({
              kind: 'address',
              route: switching.route,
              username: switching.username.trim(),
            });
          }}
        >
          <TextField
            label={t('teamSignIn.username')}
            autoComplete="username"
            value={switching.username}
            onChange={(value) => setSwitching({ route: switching.route, username: value })}
            initialFocus
          />
        </FormDialog>
      )}
      {signingOut === undefined ? null : (
        <ConfirmDialog
          title={t('environment.signOut.title', { name: signingOut.hostName })}
          description={t('environment.signOut.description')}
          labels={{ close: t('common.close'), cancel: t('common.cancel') }}
          confirmLabel={t('environment.signOut')}
          onCancel={() => setSigningOut(undefined)}
          onConfirm={() => {
            void remoteHosts().remove(signingOut.hostId);
            setSigningOut(undefined);
          }}
        />
      )}
    </div>
  );
}

export function createEnvironmentPanel(t: BotHarnessTranslate): DockPanel {
  return {
    id: ENVIRONMENT_PANEL,
    title: t('environment.title'),
    icon: 'server',
    scope: 'global',
    order: -110,
    defaultPosition: { zone: 'left', relativeTo: WORKSPACE_CHANNELS },
    headerAction: () => <EnvironmentAddAction t={t} />,
    component: () => <EnvironmentPanel t={t} />,
  };
}
