import { createBrowserUuid } from '@botharness/host-protocol/browser-uuid';
import { NavGroupHeading, NavItem } from './ds/nav-item.js';
import { CHANNEL_LIST_AVATAR_SIZE } from './ds/roster-styles.js';
import { hooked } from './ds/hooked.js';
import { avatarFrameStyles } from './ds/avatar-frame.js';
import { Button } from './ds/button.js';
import { remoteChannelRows } from './environment-channels.js';
import { useRef, useState, useSyncExternalStore, type ReactElement } from 'react';
import * as stylex from '@stylexjs/stylex';

import type { RemoteHost, RemoteConversationTarget } from './remote-hosts.js';
import { ALL_HOSTS, remoteHosts, THIS_HOST } from './remote-hosts.js';
import { UnreadCount } from './unread-count.js';
import { HostLookSettings } from './host-look-settings.js';
import { readQrImage } from './qr-image.js';
import { openHostSettings } from './environment-settings-source.js';
import { ChannelSidebarIcon } from './channel-sidebar-icon.js';
import { RemoteAvatar } from './remote-avatar.js';
import { ConfirmDialog, FormDialog } from './ds/form-dialog.js';
import { PointerMenu, type MenuPoint } from './ds/pointer-menu.js';
import { TextField } from './ds/field.js';
import { Tooltip } from './ds/tooltip.js';
import { border, color, radius, size, space, text } from './ds/tokens.stylex.js';
import type { BotHarnessKey, BotHarnessTranslate } from './locale.js';
import { useThisHost, getThisHost } from './this-host.js';
import { useMountedResource } from './mounted-resource.js';
import { createConnectionControl, type ConnectionAttempt } from './connection-control.js';
import { ConnectionProgress } from './connection-progress.js';
import { TeamSignInDialog, teamSignInErrorText } from './team-sign-in-dialog.js';
import {
  AddressFingerprint,
  AddressPasswordSignInDialog,
  passwordSignInError,
} from './owner-sign-in-dialog.js';
import { ChoiceButton } from './ds/choice-button.js';
import { Note } from './ds/note.js';
import { connectInput } from '@botharness/host-client/connect-input';
import type { HostAddressDiscovery } from '@botharness/host-client/password-sign-in';
import { parseTeamInvitation } from '@botharness/host-protocol/team-invitation';
import type { TeamSignInTarget } from '@botharness/host-client/team-sign-in';
export { useThisHost } from './this-host.js';
import { HostGlyph } from './host-glyph.js';
export { HostGlyph } from './host-glyph.js';
import {
  DEFAULT_HOST_LOOK,
  shownHostName,
  type HostLook,
} from '@botharness/host-client/ui/design/host-look';
import { hostLooks, unusedHostLook, useHostLook, useHostName } from './host-looks.js';

const focusRing = {
  default: 'none',
  ':focus-visible': `${border.focus} solid ${color.accent}`,
};

const styles = stylex.create({
  strip: {
    display: 'flex',
    alignItems: 'center',
    gap: space.x1,
    minWidth: 0,
    overflowX: 'auto',
    scrollbarWidth: 'none',
    paddingBlock: space.x2,
    paddingInline: space.x3,
  },
  tab: {
    position: 'relative',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    width: size.icon,
    height: size.icon,
    padding: 0,
    borderWidth: 0,
    borderStyle: 'none',
    borderRadius: radius.sm,
    backgroundColor: { default: 'transparent', ':hover': color.hover },
    color: { default: color.subtle, ':hover': color.fg },
    fontFamily: 'inherit',
    cursor: 'pointer',
    outline: focusRing,
    outlineOffset: '-2px',
  },
  selected: {
    backgroundColor: { default: color.selected, ':hover': color.selected },
    color: { default: color.fg, ':hover': color.fg },
  },
  offline: { filter: 'grayscale(1)', opacity: 0.5 },
  badge: {
    position: 'absolute',
    top: 0,
    insetInlineEnd: 0,
    minWidth: text.metaLine,
    height: text.metaLine,
    paddingInline: space.x1,
    boxSizing: 'border-box',
    borderRadius: radius.round,
    backgroundColor: color.accent,
    color: color.onAccent,
    fontSize: text.metaSize,
    lineHeight: text.metaLine,
    fontWeight: text.strong,
    textAlign: 'center',
  },
  entry: { display: 'flex', flexDirection: 'column', gap: space.x3 },
  status: {
    margin: 0,
    paddingBlock: space.x2,
    paddingInline: space.x3,
    color: color.subtle,
    fontSize: text.metaSize,
    lineHeight: text.metaLine,
  },
});

export function useRemoteHosts() {
  const sources = remoteHosts();
  return useSyncExternalStore(sources.subscribe, sources.getSnapshot, sources.getSnapshot);
}

export function HostMark({ hostId }: { hostId?: string | undefined }): ReactElement {
  const thisHost = useThisHost();
  const look = useHostLook(hostId ?? thisHost.id);
  return (
    <span className="bh-muted-mark" data-remote-host-mark={hostId ?? 'local'}>
      <HostGlyph look={look} size={12} />
    </span>
  );
}

function online(remote: RemoteHost): boolean {
  return remote.snapshot.connection.status === 'connected';
}

function unreadCount(remote: RemoteHost): number {
  if (remote.inbox.status !== 'ready') return 0;
  return Object.values(remote.inbox.unread ?? {}).reduce((sum, count) => sum + count, 0);
}

function HostTab({
  id,
  label,
  look,
  selected,
  offline,
  unread,
  onMenu,
}: {
  id: string;
  label: string;
  look: HostLook | undefined;
  selected: boolean;
  offline: boolean;
  unread: number;
  onMenu?: ((point: MenuPoint) => void) | undefined;
}): ReactElement {
  return (
    <Tooltip label={label} side="bottom" delayMs={300}>
      <button
        type="button"
        role="tab"
        aria-selected={selected}
        aria-label={label}
        data-host-tab={id}
        {...stylex.props(styles.tab, selected && styles.selected, offline && styles.offline)}
        onClick={() => remoteHosts().select(id)}
        onContextMenu={(event) => {
          if (onMenu === undefined) return;
          event.preventDefault();
          onMenu({ x: event.clientX, y: event.clientY });
        }}
      >
        {look === undefined ? (
          <ChannelSidebarIcon name="messages-square" />
        ) : (
          <HostGlyph look={look} />
        )}
        {unread > 0 ? (
          <span aria-hidden="true" {...stylex.props(styles.badge)}>
            {unread > 99 ? '99+' : unread}
          </span>
        ) : null}
      </button>
    </Tooltip>
  );
}

function RemoteHostTab({
  remote,
  selected,
  onMenu,
  t,
}: {
  remote: RemoteHost;
  selected: boolean;
  onMenu: (point: MenuPoint) => void;
  t: BotHarnessTranslate;
}) {
  const look = useHostLook(remote.host.hostId);
  const name = shownHostName(look, remote.host.hostName);
  const unread = unreadCount(remote);
  return (
    <HostTab
      id={remote.host.hostId}
      label={
        !online(remote)
          ? t('remoteHosts.offline', { name })
          : unread > 0
            ? t('remoteHosts.unreadNamed', { name, count: unread })
            : name
      }
      look={look}
      selected={selected}
      offline={!online(remote)}
      unread={unread}
      onMenu={onMenu}
    />
  );
}

export function HostTabs({ t }: { t: BotHarnessTranslate }): ReactElement | null {
  const sources = remoteHosts();
  const snapshot = useRemoteHosts();
  const thisHost = useThisHost();
  const localLook = useHostLook(thisHost.id ?? THIS_HOST);
  const [menu, setMenu] = useState<{ hostId: string; point: MenuPoint } | undefined>(undefined);
  const [removing, setRemoving] = useState<RemoteHost | undefined>(undefined);
  const proxy = useRef<HTMLSpanElement | null>(null);

  const thisId = thisHost.id ?? THIS_HOST;
  const thisName = shownHostName(localLook, thisHost.name ?? t('remoteHosts.this'));
  const selectedRemote = snapshot.hosts.find((remote) => remote.host.hostId === snapshot.tab);
  const menuRemote = snapshot.hosts.find((remote) => remote.host.hostId === menu?.hostId);
  const selectedName = useHostName(
    selectedRemote?.host.hostId,
    selectedRemote?.host.hostName ?? '',
  );
  const removingName = useHostName(removing?.host.hostId, removing?.host.hostName ?? '');
  if (snapshot.hosts.length === 0) return null;
  return (
    <>
      <div
        role="tablist"
        aria-label={t('remoteHosts.tabs')}
        {...stylex.props(styles.strip)}
        data-host-tabs=""
      >
        <HostTab
          id={ALL_HOSTS}
          label={t('remoteHosts.all')}
          look={undefined}
          selected={snapshot.tab === ALL_HOSTS}
          offline={false}
          unread={0}
        />
        <HostTab
          id={THIS_HOST}
          label={t('remoteHosts.thisNamed', { name: thisName })}
          look={localLook}
          selected={snapshot.tab === THIS_HOST}
          offline={false}
          unread={0}
          onMenu={(point) => setMenu({ hostId: thisId, point })}
        />
        {snapshot.hosts.map((remote) => (
          <RemoteHostTab
            key={remote.host.hostId}
            remote={remote}
            selected={snapshot.tab === remote.host.hostId}
            onMenu={(point) => setMenu({ hostId: remote.host.hostId, point })}
            t={t}
          />
        ))}
      </div>
      {selectedRemote !== undefined && !online(selectedRemote) ? (
        <p role="status" {...stylex.props(styles.status)}>
          {selectedRemote.snapshot.connection.status === 'refused'
            ? t('remoteHosts.refused', { name: selectedName })
            : t('remoteHosts.offline', { name: selectedName })}
        </p>
      ) : null}
      {menu === undefined ? null : (
        <span hidden>
          <PointerMenu
            point={menu.point}
            dense
            autoFocus
            anchor={<span ref={proxy} aria-hidden="true" />}
            items={[
              { id: 'settings', label: t('remoteHosts.settings') },
              ...(menuRemote === undefined
                ? []
                : [
                    {
                      id: 'remove',
                      label: t('remoteHosts.remove.confirm'),
                      danger: true,
                    },
                  ]),
            ]}
            onSelect={(id) => {
              setMenu(undefined);
              if (id === 'settings' && (menuRemote !== undefined || menu.hostId === thisId))
                openHostSettings(
                  menuRemote && {
                    hostId: menuRemote.host.hostId,
                    hostName: menuRemote.host.hostName,
                  },
                );
              if (id === 'remove' && menuRemote !== undefined) setRemoving(menuRemote);
            }}
            onClose={() => setMenu(undefined)}
          />
        </span>
      )}
      {removing === undefined ? null : (
        <ConfirmDialog
          title={t('remoteHosts.remove.title', { name: removingName })}
          description={t('remoteHosts.remove.description')}
          labels={{ close: t('common.close'), cancel: t('common.cancel') }}
          confirmLabel={t('remoteHosts.remove.confirm')}
          onCancel={() => setRemoving(undefined)}
          onConfirm={() => {
            void sources.remove(removing.host.hostId);
            setRemoving(undefined);
          }}
        />
      )}
    </>
  );
}

const PAIR_ERRORS: Partial<Record<string, BotHarnessKey>> = {
  'link-invalid': 'remoteHosts.error.link-invalid',
  'link-expired': 'remoteHosts.error.link-expired',
  'offer-invalid': 'remoteHosts.error.offer-invalid',
  'offer-expired': 'remoteHosts.error.offer-expired',
  'no-route': 'remoteHosts.error.no-route',
  'already-paired': 'remoteHosts.error.already-paired',
  'this-host': 'remoteHosts.error.this-host',
};

export function teamInvitationLink(
  link: string,
): ReturnType<typeof parseTeamInvitation> | undefined {
  try {
    const url = new URL(link.trim());
    if (url.protocol !== 'deepseekbot:' || url.hostname !== 'team') return undefined;
  } catch {
    return undefined;
  }
  return parseTeamInvitation(link.trim());
}

export function AddRemoteHostDialog({
  onClose,
  onBack,
  inline = false,
  footerContainer,
  t,
}: {
  onClose: () => void;
  onBack?: (() => void) | undefined;
  inline?: boolean;
  footerContainer?: HTMLElement | null | undefined;
  t: BotHarnessTranslate;
}): ReactElement {
  const [link, setLink] = useState('');
  const [readingImage, setReadingImage] = useState(false);
  const imageInput = useRef<HTMLInputElement>(null);
  const imageRead = useRef(0);
  const [attempt, setAttempt] = useState<ConnectionAttempt>();
  const [error, setError] = useState<string>();
  const control = useRef<ReturnType<typeof createConnectionControl>>();
  const attemptId = useRef<string>();
  const [team, setTeam] = useState<TeamSignInTarget>();
  const [address, setAddress] = useState<
    { kind: 'choice' | 'password'; discovery: HostAddressDiscovery } | { kind: 'pairing-code' }
  >();
  const [discovering, setDiscovering] = useState(false);
  const discoveryRequest = useRef<AbortController>();
  const showPairingCode = () => {
    setAddress({ kind: 'pairing-code' });
    setAttempt(undefined);
    setLink('');
  };
  const mount = useMountedResource<HTMLDivElement>(() => {
    const sources = remoteHosts();
    const owner = createConnectionControl(sources, getThisHost);
    control.current = owner;
    const off = owner.subscribe(() => {
      if (!attemptId.current) return;
      const next = owner.getSnapshot(attemptId.current);
      setAttempt(next);
      if (next?.state === 'connected' && next.hostId) {
        const looks = hostLooks();
        const used = [
          looks.look(getThisHost().id ?? THIS_HOST),
          ...remoteHosts()
            .getSnapshot()
            .hosts.filter((remote) => remote.host.hostId !== next.hostId)
            .map((remote) => looks.look(remote.host.hostId)),
        ];
        void looks
          .update(next.hostId, (current) =>
            current === DEFAULT_HOST_LOOK ? unusedHostLook(used) : current,
          )
          .catch(() => {});
      }
    });
    return () => {
      discoveryRequest.current?.abort();
      imageRead.current += 1;
      off();
      owner.dispose();
      control.current = undefined;
    };
  }, []);
  const busy =
    discovering ||
    readingImage ||
    attempt?.state === 'connecting' ||
    attempt?.state === 'approve-device';
  const submit = () => {
    if (attempt?.state === 'connected' || attempt?.saved) {
      onClose();
      return;
    }
    const owner = control.current;
    if (!owner || discoveryRequest.current) return;
    setError(undefined);
    try {
      const request = {
        expiresAt: Date.now() + 8000,
        signal: new AbortController().signal,
      };
      if (attempt?.state === 'verify-host') {
        owner.execute(
          {
            action: 'confirm',
            attemptId: attempt.attemptId,
            fingerprint: attempt.hostFingerprint,
            confirm: true,
          },
          request,
        );
      } else {
        const input = connectInput(link);
        const invitationUrl =
          input.kind === 'invitation'
            ? link
                .trim()
                .replace(/^deepseekbot-dev:/u, 'deepseekbot:')
                .replace(/^(?:deepseekbot:\/\/\/|\/)team/u, 'deepseekbot://team')
            : link.trim();
        const invitation = teamInvitationLink(invitationUrl);
        if (invitation !== undefined) {
          if (invitation.ok) setTeam({ kind: 'invitation', link: invitationUrl });
          else setError(teamSignInErrorText(t, invitation.code));
          return;
        }
        if (input.kind === 'address') {
          const controller = new AbortController();
          discoveryRequest.current = controller;
          setDiscovering(true);
          void remoteHosts()
            .discoverAddress(input.address, getThisHost().id, controller.signal)
            .then((result) => {
              if (controller.signal.aborted) return;
              if (!result.ok) setError(passwordSignInError(t, result.code));
              else if (result.value.signIn?.password === true)
                setAddress({ kind: 'choice', discovery: result.value });
              else showPairingCode();
            })
            .catch(() => {
              if (!controller.signal.aborted) setError(t('remoteHosts.error.unreachable'));
            })
            .finally(() => {
              if (discoveryRequest.current === controller) discoveryRequest.current = undefined;
              setDiscovering(false);
            });
          return;
        }
        attemptId.current = createBrowserUuid();
        owner.execute({ action: 'start', attemptId: attemptId.current, link }, request);
      }
    } catch {
      setError(t('remoteHosts.error.unreachable'));
    }
  };
  const failed = attempt?.state === 'failed' || attempt?.state === 'cancelled';
  if (address?.kind === 'password')
    return (
      <AddressPasswordSignInDialog
        discovery={address.discovery}
        inline={inline}
        footerContainer={footerContainer}
        onBack={() => setAddress({ kind: 'choice', discovery: address.discovery })}
        onPairingCode={showPairingCode}
        onClose={onClose}
        t={t}
      />
    );
  if (team !== undefined)
    return (
      <div ref={mount}>
        <TeamSignInDialog
          target={team}
          inline={inline}
          footerContainer={footerContainer}
          onStartError={(message) => {
            setTeam(undefined);
            setError(message);
          }}
          onClose={onClose}
          onDone={() => onClose()}
          t={t}
        />
      </div>
    );
  if (address?.kind === 'choice') {
    const { discovery } = address;
    return (
      <FormDialog
        title={t('connections.join')}
        inline={inline}
        footerContainer={footerContainer}
        labels={{ close: t('common.close'), cancel: t('remoteHosts.address.changeAddress') }}
        submitLabel={t('remoteHosts.add.submit')}
        onCancel={() => setAddress(undefined)}
        onClose={onClose}
      >
        <div role="status">
          <strong>{discovery.host.name}</strong>
          <Note>{discovery.route}</Note>
        </div>
        <ChoiceButton
          title={t('remoteHosts.address.password')}
          leading={<ChannelSidebarIcon name="lock" />}
          onClick={() => setAddress({ kind: 'password', discovery })}
          data={{ 'data-modal-autofocus': '' }}
        />
        <ChoiceButton
          title={t('remoteHosts.address.approve')}
          leading={<ChannelSidebarIcon name="monitor" />}
          onClick={showPairingCode}
        />
        <AddressFingerprint discovery={discovery} t={t} />
      </FormDialog>
    );
  }
  return (
    <FormDialog
      title={t('connections.join')}
      inline={inline}
      footerContainer={footerContainer}
      showCancel={!inline}
      description={
        !attempt
          ? t(
              address?.kind === 'pairing-code'
                ? 'remoteHosts.address.pairingHint'
                : 'connections.joinHint',
            )
          : undefined
      }
      labels={{
        close: t('common.close'),
        cancel: t(onBack ? 'connections.back' : 'common.cancel'),
      }}
      submitLabel={t(
        attempt?.state === 'connected' || attempt?.saved
          ? 'connections.done'
          : attempt?.state === 'verify-host'
            ? 'connect.matches'
            : 'remoteHosts.add.submit',
      )}
      submitDisabled={link.trim().length === 0 || busy}
      busy={discovering}
      error={
        error ??
        (failed && !attempt.saved
          ? t(PAIR_ERRORS[attempt.code ?? ''] ?? 'remoteHosts.error.unreachable')
          : undefined)
      }
      onCancel={onBack ?? onClose}
      onClose={onClose}
      onSubmit={submit}
      submitData={{ 'data-remote-host-add-submit': '' }}
    >
      <div ref={mount}>
        <ConnectionProgress t={t} joining step={!attempt || failed ? 0 : attempt.saved ? 2 : 1} />
        {discovering ? <Note>{t('connections.reading')}</Note> : null}
        {attempt?.state === 'verify-host' ? (
          <div role="status">
            <p>{attempt.hostName}</p>
            <p>{t('connect.verifyHint')}</p>
            <code>{attempt.hostFingerprint}</code>
          </div>
        ) : attempt?.state === 'approve-device' ? (
          <div role="status">
            <p>{t('relationships.approveOn', { name: attempt.hostName ?? '' })}</p>
            <code>{attempt.deviceFingerprint}</code>
          </div>
        ) : attempt?.state === 'connected' ? (
          <>
            <div role="status">{t('connections.connected', { name: attempt.hostName ?? '' })}</div>
            {attempt.hostId ? (
              <HostLookSettings hostId={attempt.hostId} name={attempt.hostName ?? ''} t={t} />
            ) : null}
          </>
        ) : attempt?.saved && failed ? (
          <div role="status">{t('connections.savedOffline', { name: attempt.hostName ?? '' })}</div>
        ) : !attempt || failed ? (
          <div {...stylex.props(styles.entry)}>
            <TextField
              label={t(
                address?.kind === 'pairing-code'
                  ? 'remoteHosts.address.pairingLink'
                  : 'remoteHosts.add.link',
              )}
              value={link}
              onChange={(value) => {
                setLink(value);
                setAttempt(undefined);
                setError(undefined);
              }}
              disabled={discovering}
              initialFocus={true}
            />
            <input
              ref={imageInput}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              hidden
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (!file) return;
                const read = ++imageRead.current;
                setReadingImage(true);
                setError(undefined);
                void readQrImage(file)
                  .then(
                    (value) => {
                      if (read === imageRead.current) {
                        setLink(value);
                        setAttempt(undefined);
                      }
                    },
                    () => {
                      if (read === imageRead.current) setError(t('remoteHosts.add.imageError'));
                    },
                  )
                  .finally(() => {
                    if (read === imageRead.current) setReadingImage(false);
                  });
              }}
            />
            <div>
              <Button
                variant="outline"
                disabled={busy}
                icon={<ChannelSidebarIcon name="image" size={16} />}
                onClick={() => imageInput.current?.click()}
              >
                {t(readingImage ? 'remoteHosts.add.readingImage' : 'remoteHosts.add.image')}
              </Button>
            </div>
          </div>
        ) : (
          <div role="status">{t('connections.reading')}</div>
        )}
      </div>
    </FormDialog>
  );
}

function sameTarget(
  open: RemoteConversationTarget | undefined,
  row: RemoteConversationTarget,
): boolean {
  return (
    open !== undefined &&
    open.hostId === row.hostId &&
    open.botSlug === row.botSlug &&
    open.channelId === row.channelId
  );
}

export function RemoteHostRows({
  remote,
  query,
  showSource,
  onOpen,
  rowsOverride,
  t,
}: {
  remote: RemoteHost;
  query: string;
  showSource: boolean;
  onOpen?: (() => void) | undefined;
  rowsOverride?: ReturnType<typeof remoteChannelRows> | undefined;
  t: BotHarnessTranslate;
}): ReactElement | null {
  const sources = remoteHosts();
  const { open, avatars } = useRemoteHosts();
  const name = useHostName(remote.host.hostId, remote.host.hostName);
  const needle = query.trim().toLocaleLowerCase();
  const visible = (rowsOverride ?? remoteChannelRows(remote)).filter(
    (row) => needle.length === 0 || row.title.toLocaleLowerCase().includes(needle),
  );
  if (visible.length === 0 && showSource) return null;
  const list = (
    <div className="bh-list-area" data-remote-host={remote.host.hostId}>
      {visible.map((row) => (
        <NavItem
          key={row.key}
          multiline
          largeIcon
          current={sameTarget(open, row)}
          className={`bh-channel-row${row.unread > 0 ? ' bh-has-unread' : ''}`}
          data={{ 'data-remote-row': row.key }}
          aria-label={
            showSource ? t('remoteHosts.rowLabel', { name: row.title, host: name }) : row.title
          }
          onSelect={() => {
            onOpen?.();
            sources.open({
              hostId: row.hostId,
              title: row.title,
              ...(row.botSlug === undefined ? {} : { botSlug: row.botSlug }),
              ...(row.channelId === undefined ? {} : { channelId: row.channelId }),
            });
          }}
          icon={
            <span {...hooked('bh-row-avatar', avatarFrameStyles.channel)}>
              <RemoteAvatar
                roster={remote.snapshot.roster}
                avatars={avatars}
                target={row}
                size={CHANNEL_LIST_AVATAR_SIZE}
                squareBackdrop
                activity={row.botSlug === undefined ? undefined : remote.activity?.get(row.botSlug)}
                t={t}
              />
            </span>
          }
          label={
            <span className="bh-body">
              <span className="bh-top">
                <span className="bh-name">{row.title}</span>
                {showSource ? <HostMark hostId={remote.host.hostId} /> : null}
                {showSource ? <span className="bh-muted-mark">{name}</span> : null}
              </span>
              <span className="bh-bottom">
                <span className="bh-msg">{row.preview ?? t('rail.noMessages')}</span>
                <UnreadCount count={row.unread} t={t} />
                {remote.snapshot.connection.status === 'reconnecting' ? (
                  showSource ? (
                    <span>{t('environment.reconnecting')}</span>
                  ) : null
                ) : remote.snapshot.connection.status !== 'connected' ? (
                  <span>{t('environment.offline')}</span>
                ) : null}
              </span>
            </span>
          }
        />
      ))}
    </div>
  );
  if (rowsOverride !== undefined) return list;
  if (!showSource) {
    const sections = remote.snapshot.roster?.arrangement?.sections ?? [];
    const pins = new Set(remote.snapshot.roster?.arrangement?.pins ?? []);
    if (sections.length === 0 && pins.size === 0) return list;
    const channelId = (row: ReturnType<typeof remoteChannelRows>[number]) =>
      row.channelId ??
      remote.snapshot.roster?.bots.find((bot) => bot.slug === row.botSlug)?.dmChannelId;
    const sectioned = new Set(sections.flatMap((section) => section.channelIds));
    return (
      <>
        {pins.size > 0 ? (
          <div className="bh-section">
            <NavGroupHeading label={t('pin.title')} first />
            <RemoteHostRows
              remote={remote}
              query={query}
              showSource={false}
              rowsOverride={visible.filter((row) => pins.has(channelId(row) ?? ''))}
              onOpen={onOpen}
              t={t}
            />
          </div>
        ) : null}
        <RemoteHostRows
          remote={remote}
          query={query}
          showSource={false}
          rowsOverride={visible.filter(
            (row) => !sectioned.has(channelId(row) ?? '') && !pins.has(channelId(row) ?? ''),
          )}
          onOpen={onOpen}
          t={t}
        />
        {sections.map((section) => (
          <div
            className="bh-section"
            key={section.id}
            data-environment-section={JSON.stringify([remote.host.hostId, section.id])}
          >
            <NavGroupHeading label={section.name} first />
            <RemoteHostRows
              remote={remote}
              query={query}
              showSource={false}
              rowsOverride={section.channelIds.flatMap((id) =>
                pins.has(id) ? [] : visible.filter((row) => channelId(row) === id),
              )}
              onOpen={onOpen}
              t={t}
            />
          </div>
        ))}
      </>
    );
  }
  return (
    <div className="bh-section" data-remote-section={remote.host.hostId}>
      <NavGroupHeading label={name} trailing={visible.length} first />
      {list}
    </div>
  );
}
