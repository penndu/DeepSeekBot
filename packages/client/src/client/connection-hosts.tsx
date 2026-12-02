import { Button } from './ds/button.js';
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ConnectedHost } from '../../../core/src/devices/connect-account.js';
import type { HostClient } from '@botharness/host-client/client';
import type { BotHarnessTranslate } from './locale.js';
import { remoteHosts, type RemoteHost } from './remote-hosts.js';
import {
  connectionRows,
  manageConnections,
  observedHost,
  ownGrantRevoked,
  type ManagedHost,
  type ConnectionPlan,
} from './connection-management.js';
import {
  clearConnectionHost,
  openConnectionHost,
  requestedConnectionHost,
  subscribeConnectionHost,
  type ConnectionHostRequest,
} from './environment-settings-source.js';
import { useMountedResource } from './mounted-resource.js';
import { observeHostResource } from './messaging-defaults-live.js';
import { SettingsSection } from './ds/settings-row.js';
import { Icon } from './ds/icon.js';
import { ListCard, ListCardItem } from './ds/list-card.js';
import { StatusDisclosure, StatusStack } from './ds/status-block.js';
import { Note } from './ds/note.js';
import { ConfirmDialog } from './ds/form-dialog.js';
import { Select } from './ds/select.js';
import { useHostLook } from './host-looks.js';
import { HostGlyph } from './host-glyph.js';
import { telemetrySurface } from './telemetry-surface.js';
import {
  isLanRoute,
  isTailscaleRoute,
  isConnectRoute,
  isLoopbackRoute,
} from '@botharness/host-protocol/route';
import { moveRoute } from '@botharness/host-client/learned-routes';
import { shownHostName } from '@botharness/host-client/ui/design/host-look';

function routeLabel(route: string, t: BotHarnessTranslate) {
  if (isLanRoute(route)) return t('connections.lan');
  if (isTailscaleRoute(route)) return 'Tailscale';
  if (isConnectRoute(route)) return 'Tobs Connect';
  return t(isLoopbackRoute(route) ? 'connections.hosts.loopback' : 'connections.hosts.private');
}

const APP_COPY = {
  'connections.hosts.thisClient': 'connections.hosts.thisApp',
  'connections.hosts.remove': 'connections.hosts.removeApp',
  'connections.hosts.removeHint': 'connections.hosts.removeAppHint',
  'connections.hosts.removeOfflineHint': 'connections.hosts.removeAppOfflineHint',
  'connections.hosts.removeRevokedHint': 'connections.hosts.removeAppRevokedHint',
  'connections.hosts.removeUnconfirmed': 'connections.hosts.removeAppUnconfirmed',
  'connections.hosts.preferenceScope': 'connections.hosts.preferenceAppScope',
  'connections.remote.revokeSelfHint': 'connections.remote.revokeSelfAppHint',
} as const;

function clientCopy<K extends keyof typeof APP_COPY>(key: K): K | (typeof APP_COPY)[K] {
  return telemetrySurface() === 'desktop_app' ? APP_COPY[key] : key;
}

type RouteCheck =
  | { route: string; state: 'checking' }
  | { route: string; state: 'done'; verified: boolean; reason?: string }
  | { route: string; state: 'failed' };

function routeCheckStatus(check: RouteCheck, t: BotHarnessTranslate) {
  if (check.state === 'failed') return t('connections.hosts.testFailed');
  if (check.state === 'checking') return t('privateTunnel.routes.verifying');
  return t(
    check.verified
      ? 'connections.hosts.verified'
      : check.reason === 'timeout'
        ? 'connections.hosts.routeTimeout'
        : 'connections.hosts.unreachable',
  );
}

export function HostDetails({
  remote,
  onUnconfirmedRemoval,
  t,
}: {
  remote: RemoteHost;
  onUnconfirmedRemoval?: ((name: string) => void) | undefined;
  t: BotHarnessTranslate;
}) {
  const client = remoteHosts().client(remote.host.hostId);
  const [owner, setOwner] = useState({ client, generation: 0 });
  if (owner.client !== client) {
    setOwner({ client, generation: owner.generation + 1 });
    return null;
  }
  return (
    <HostDetailsSession
      key={owner.generation}
      remote={remote}
      client={client}
      onUnconfirmedRemoval={onUnconfirmedRemoval}
      t={t}
    />
  );
}

function HostDetailsSession({
  remote,
  client,
  onUnconfirmedRemoval,
  t,
}: {
  remote: RemoteHost;
  client: HostClient | undefined;
  onUnconfirmedRemoval: ((name: string) => void) | undefined;
  t: BotHarnessTranslate;
}) {
  const name = shownHostName(useHostLook(remote.host.hostId), remote.host.hostName);
  const [managed, setManaged] = useState<ManagedHost>();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<{
    action: 'forget-host' | 'revoke-device' | 'stop-route' | 'sign-out';
    deviceId?: string;
    kind?: string;
    routeId?: string;
    expectedRevision?: string;
    label: string;
  }>();
  const [plan, setPlan] = useState<ConnectionPlan>();
  const [handover, setHandover] = useState('');
  const [unknown, setUnknown] = useState(false);
  const [lockUnavailable, setLockUnavailable] = useState(false);
  const [check, setCheck] = useState<RouteCheck>();
  const live = useRef(false);
  const abort = useRef<AbortController>();
  const source = remoteHosts();
  const run = async (input: Record<string, unknown>) => {
    if (!client || source.client(remote.host.hostId) !== client)
      throw new Error('connection-host-changed');
    return manageConnections(
      source,
      { ...input, hostId: remote.host.hostId },
      {
        expiresAt: Date.now() + 30_000,
        signal: abort.current?.signal ?? AbortSignal.abort(),
      },
    );
  };
  const member = remote.host.member !== undefined;
  const grantRevoked = !!client && ownGrantRevoked(client);
  const load = async () => {
    if (member || (client && ownGrantRevoked(client))) return;
    setFailed(false);
    try {
      const result = await run({ action: 'inspect-host' });
      if (live.current && 'devices' in result) setManaged(result);
    } catch {
      if (live.current && !(client && ownGrantRevoked(client))) setFailed(true);
    }
  };
  const mount = useMountedResource<HTMLDivElement>(() => {
    live.current = true;
    abort.current = new AbortController();
    const stopObserving =
      client && !member ? observeHostResource('devices', load, client) : undefined;
    if (!stopObserving) void load();
    return () => {
      live.current = false;
      abort.current?.abort();
      stopObserving?.();
    };
  }, [remote.host.hostId]);
  const perform = async (input: Record<string, unknown>) => {
    setBusy(true);
    setFailed(false);
    try {
      if (input.action === 'forget-host') {
        if (!client || source.client(remote.host.hostId) !== client)
          throw new Error('connection-host-changed');
        let outcome: Awaited<ReturnType<typeof source.remove>>;
        try {
          outcome = await source.remove(remote.host.hostId);
        } catch (error) {
          if (source.client(remote.host.hostId) === client) throw error;
          outcome = 'unreachable';
        }
        if (outcome !== undefined && outcome !== 'revoked') onUnconfirmedRemoval?.(name);
        if (live.current) setConfirm(undefined);
        return;
      }
      const result = await run(input);
      if (live.current) {
        setUnknown('outcome' in result && result.outcome === 'unknown');
        setLockUnavailable(false);
        setConfirm(undefined);
        if (
          !(
            'outcome' in result &&
            (result.outcome === 'revoked' || result.outcome === 'unknown')
          ) &&
          input.action !== 'select-route' &&
          input.action !== 'order-routes'
        )
          await load();
      }
    } catch (error) {
      if (live.current) {
        setFailed(true);
        setLockUnavailable(
          error instanceof Error && error.message === 'connection-operation-lock-unavailable',
        );
        setConfirm(undefined);
        setUnknown(
          source
            .getSnapshot()
            .hosts.some(
              (entry) => entry.host.hostId === remote.host.hostId && entry.host.pendingConnection,
            ),
        );
      }
    } finally {
      if (live.current) setBusy(false);
    }
  };
  const prepare = async (next: NonNullable<typeof confirm>) => {
    if (busy || (remote.host.pendingConnection && next.action !== 'forget-host')) return;
    setBusy(true);
    setFailed(false);
    try {
      if (next.action !== 'forget-host') {
        const result = await run({ action: 'plan-operation', operation: next });
        if (!('disconnects' in result)) return;
        if (live.current) setPlan(result);
      } else setPlan(undefined);
      if (live.current) {
        setHandover('');
        setConfirm(next);
      }
    } catch {
      if (live.current) setFailed(true);
    } finally {
      if (live.current) setBusy(false);
    }
  };
  const testRoute = async (route: string) => {
    if (busy) return;
    setBusy(true);
    setCheck({ route, state: 'checking' });
    try {
      const result = await run({ action: 'test-route', route });
      if (live.current)
        setCheck({
          route,
          state: 'done',
          verified: 'verified' in result && result.verified === true,
          ...('reason' in result && typeof result.reason === 'string'
            ? { reason: result.reason }
            : {}),
        });
    } catch {
      if (live.current) setCheck({ route, state: 'failed' });
    } finally {
      if (live.current) setBusy(false);
    }
  };
  const observed = observedHost(remote);
  const orderRoutes = (routes: string[]) =>
    perform({ action: 'order-routes', routes, confirm: true });
  const devices = managed?.devices.filter((device) => !device.revoked) ?? [];
  const mutationBlocked =
    busy ||
    remote.host.pendingConnection !== undefined ||
    remote.host.connectionOwnerChanged === true ||
    remote.host.connectionOperationUnavailable === true ||
    remote.snapshot.connection.status !== 'connected';
  return (
    <div ref={mount}>
      {remote.snapshot.connection.status !== 'connected' ? (
        <Note tone="danger">{t('remoteHosts.offline', { name })}</Note>
      ) : null}
      {remote.host.connectionOperationUnavailable ? (
        <Note tone="warning">{t('connections.remote.storageUnavailable')}</Note>
      ) : null}
      {remote.host.connectionOwnerChanged ? (
        <>
          <Note tone="warning">{t('connections.remote.ownerChanged', { name })}</Note>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => void perform({ action: 'read-previous-operation' })}
          >
            {t('connections.remote.readPrevious')}
          </Button>
        </>
      ) : null}
      <SettingsSection title={t('connections.hosts.routes')}>
        <ListCard label={t('connections.hosts.routes')}>
          <ListCardItem
            leading={<Icon name="sliders-horizontal" />}
            title={t('connections.hosts.preference')}
            info={{
              label: t('connections.hosts.preference'),
              text: t(clientCopy('connections.hosts.preferenceScope')),
            }}
            detail={
              observed.customRouteOrder ||
              observed.routeChangePending ||
              observed.routePreference !== 'automatic' ? (
                <>
                  {observed.customRouteOrder ? (
                    <Button
                      variant="outline"
                      size="sm"
                      icon={<Icon name="refresh-cw" />}
                      disabled={busy}
                      onClick={() => void orderRoutes([])}
                    >
                      {t('connections.hosts.resetOrder')}
                    </Button>
                  ) : null}
                  {observed.routeChangePending ? (
                    <Note>{t('connections.hosts.switchPending')}</Note>
                  ) : null}
                  {observed.routePreference !== 'automatic' ? (
                    <>
                      <Note>{t('connections.hosts.manualHint')}</Note>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() =>
                          void perform({
                            action: 'select-route',
                            route: 'automatic',
                            confirm: true,
                          })
                        }
                      >
                        {t('connections.hosts.returnAutomatic')}
                      </Button>
                    </>
                  ) : null}
                </>
              ) : undefined
            }
            trailing={
              <Select
                label={t('connections.hosts.preference')}
                value={observed.routePreference}
                disabled={busy}
                options={[
                  { value: 'automatic', label: t('connections.hosts.automatic') },
                  ...[
                    ...new Set([
                      ...observed.routes.map((route) => route.address),
                      ...(observed.routePreference === 'automatic'
                        ? []
                        : [observed.routePreference]),
                    ]),
                  ].map((route) => ({
                    value: route,
                    label: `${routeLabel(route, t)} · ${route}`,
                  })),
                ]}
                onChange={(route) => void perform({ action: 'select-route', route, confirm: true })}
              />
            }
          />
          {observed.routes.map((route, index) => (
            <ListCardItem
              key={route.address}
              leading={<Icon name="link" />}
              title={route.address}
              summary={t(
                route.current
                  ? 'connections.hosts.current'
                  : route.status === 'unreachable' && route.reason === 'timeout'
                    ? 'connections.hosts.routeTimeout'
                    : `connections.hosts.${route.status}`,
              )}
              trailing={
                <>
                  {([-1, 1] as const).map((offset) => {
                    if (!observed.routes[index + offset]) return null;
                    const label = t(
                      offset < 0 ? 'connections.hosts.moveUp' : 'connections.hosts.moveDown',
                    );
                    return (
                      <Button
                        key={offset}
                        variant="outline"
                        size="sm"
                        icon={<Icon name={offset < 0 ? 'chevron-up' : 'chevron-down'} />}
                        aria-label={`${label}, ${route.address}`}
                        disabled={busy}
                        onClick={() =>
                          void orderRoutes(
                            moveRoute(
                              observed.routes.map(({ address }) => address),
                              index,
                              offset,
                            ),
                          )
                        }
                      >
                        {label}
                      </Button>
                    );
                  })}
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    aria-busy={
                      check?.route === route.address && check.state === 'checking'
                        ? true
                        : undefined
                    }
                    onClick={() => void testRoute(route.address)}
                  >
                    {t(
                      check?.route === route.address && check.state === 'checking'
                        ? 'privateTunnel.routes.verifying'
                        : 'connections.hosts.testRoute',
                    )}
                  </Button>
                </>
              }
            />
          ))}
          {[
            ...(managed?.stops.includes('lan')
              ? [
                  {
                    kind: 'lan',
                    routeId: undefined,
                    expectedRevision: undefined,
                    label: t('connections.lan'),
                  },
                ]
              : []),
            ...(managed?.privateRoutes
              .filter((route) => route.state !== 'off')
              .map((route) => ({
                kind: 'private-tunnel',
                routeId: route.id,
                expectedRevision: route.revision,
                label: route.origin || route.id,
              })) ?? []),
          ].map(({ kind, routeId, expectedRevision, label }) => (
            <ListCardItem
              key={`${kind}-${routeId ?? ''}`}
              leading={<Icon name="plug" />}
              title={label}
              trailing={
                <Button
                  variant="outline"
                  size="sm"
                  disabled={mutationBlocked}
                  onClick={() =>
                    void prepare({
                      action: 'stop-route',
                      kind,
                      ...(routeId === undefined ? {} : { routeId }),
                      ...(expectedRevision === undefined ? {} : { expectedRevision }),
                      label,
                    })
                  }
                >
                  {t('connections.hosts.stop')}
                </Button>
              }
            />
          ))}
        </ListCard>
        <div role="status" data-route-check={check?.state}>
          {check === undefined ? null : (
            <Note
              tone={
                check.state === 'checking'
                  ? 'muted'
                  : check.state === 'done' && check.verified
                    ? 'success'
                    : 'warning'
              }
            >
              {t('connections.hosts.testResult', {
                route: check.route,
                status: routeCheckStatus(check, t),
              })}
            </Note>
          )}
        </div>
      </SettingsSection>
      {unknown || remote.host.pendingConnection ? (
        <>
          <Note tone="warning">{t('connections.remote.unknown', { name })}</Note>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => void perform({ action: 'read-operation' })}
          >
            {t('connections.remote.readback')}
          </Button>
        </>
      ) : lockUnavailable ? (
        <Note tone="warning">{t('connections.remote.lockUnavailable')}</Note>
      ) : failed && !grantRevoked ? (
        <Note tone="warning">{t('connections.hosts.failed')}</Note>
      ) : null}
      {member ? null : (
        <SettingsSection
          title={t('devices.list.title')}
          action={
            (failed && !grantRevoked) || remote.host.connectionOperationUnavailable ? (
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() =>
                  remote.host.connectionOperationUnavailable
                    ? void perform({ action: 'read-operation' })
                    : void load()
                }
              >
                {t('devices.connection.retry')}
              </Button>
            ) : undefined
          }
        >
          {devices.length > 0 ? (
            <ListCard label={t('devices.list.title')}>
              {devices.map((device) => (
                <ListCardItem
                  key={device.id}
                  leading={<Icon name={device.current ? 'monitor' : 'shield'} />}
                  title={device.name}
                  summary={
                    device.current ? t(clientCopy('connections.hosts.thisClient')) : undefined
                  }
                  trailing={
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={mutationBlocked}
                      onClick={() =>
                        void prepare({
                          action: 'revoke-device',
                          deviceId: device.id,
                          label: device.name,
                        })
                      }
                    >
                      {t('connections.hosts.revoke')}
                    </Button>
                  }
                />
              ))}
            </ListCard>
          ) : managed ? (
            <Note>{t('devices.list.empty')}</Note>
          ) : null}
        </SettingsSection>
      )}
      {managed?.accountState === 'signed-in' ? (
        <SettingsSection>
          <ListCard label={t('devices.connect.title')}>
            <ListCardItem
              leading={<Icon name="plug" />}
              title={t('devices.connect.title')}
              info={{
                label: t('devices.connect.title'),
                text: t('connections.remote.signOutScope'),
              }}
              trailing={
                <Button
                  variant="outline"
                  size="sm"
                  disabled={mutationBlocked}
                  onClick={() => void prepare({ action: 'sign-out', label: name })}
                >
                  {t('connections.remote.signOut')}
                </Button>
              }
            />
          </ListCard>
        </SettingsSection>
      ) : null}
      <SettingsSection>
        <Button
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => void prepare({ action: 'forget-host', label: name })}
        >
          {t(member ? 'environment.signOut' : clientCopy('connections.hosts.remove'))}
        </Button>
      </SettingsSection>
      {confirm ? (
        <ConfirmDialog
          title={t(
            confirm.action === 'forget-host'
              ? member
                ? 'environment.signOut.title'
                : 'connections.hosts.removeTitle'
              : confirm.action === 'revoke-device'
                ? 'connections.hosts.revokeTitle'
                : confirm.action === 'sign-out'
                  ? 'connections.remote.signOutTitle'
                  : 'connections.hosts.stopTitle',
            { name: confirm.label },
          )}
          description={t(
            confirm.action === 'forget-host'
              ? member
                ? 'environment.signOut.description'
                : grantRevoked
                  ? clientCopy('connections.hosts.removeRevokedHint')
                  : remote.snapshot.connection.status === 'connected'
                    ? clientCopy('connections.hosts.removeHint')
                    : clientCopy('connections.hosts.removeOfflineHint')
              : plan?.disconnects
                ? confirm.action === 'revoke-device'
                  ? clientCopy('connections.remote.revokeSelfHint')
                  : 'connections.remote.disconnectHint'
                : 'connections.hosts.targetHint',
            { name },
          )}
          labels={{ close: t('common.close'), cancel: t('common.cancel') }}
          confirmLabel={t(
            confirm.action === 'forget-host'
              ? member
                ? 'environment.signOut'
                : clientCopy('connections.hosts.remove')
              : confirm.action === 'revoke-device'
                ? 'connections.hosts.revoke'
                : confirm.action === 'sign-out'
                  ? 'connections.remote.signOut'
                  : 'connections.hosts.stop',
          )}
          busy={busy}
          error={failed ? t('connections.hosts.failed') : undefined}
          onCancel={() => setConfirm(undefined)}
          onConfirm={() => {
            if (!busy)
              void perform({
                ...confirm,
                confirm: true,
                ...(plan?.expectedRevision === undefined
                  ? {}
                  : { expectedRevision: plan.expectedRevision }),
                ...(plan?.disconnects
                  ? handover
                    ? { handover }
                    : { confirmDisconnect: true }
                  : {}),
              });
          }}
        >
          {confirm.action === 'stop-route' ? (
            <Note>
              {t(
                confirm.kind === 'lan' ? 'connections.lanStopHint' : 'connections.privateStopHint',
              )}
            </Note>
          ) : null}
          {plan?.disconnects && plan.alternatives.length ? (
            <Select
              label={t('connections.remote.handover')}
              value={handover}
              disabled={busy}
              options={[
                { value: '', label: t('connections.remote.disconnect') },
                ...plan.alternatives.map((route) => ({
                  value: route,
                  label: route,
                })),
              ]}
              onChange={setHandover}
            />
          ) : null}
        </ConfirmDialog>
      ) : null}
    </div>
  );
}

function HostRow({
  remote,
  t,
  open,
  onToggle,
  onUnconfirmedRemoval,
}: {
  remote: RemoteHost;
  t: BotHarnessTranslate;
  onUnconfirmedRemoval(name: string): void;
  open: boolean;
  onToggle(): void;
}) {
  const look = useHostLook(remote.host.hostId);
  const name = shownHostName(look, remote.host.hostName);
  return (
    <StatusDisclosure
      key={remote.host.hostId}
      icon={<HostGlyph look={look} size={18} />}
      title={name}
      hint={`${t(remote.snapshot.connection.status === 'connected' ? 'connections.hosts.current' : remote.snapshot.connection.status === 'unreachable' ? 'connections.hosts.unreachable' : remote.snapshot.connection.status === 'refused' ? 'connections.hosts.refused' : 'connections.hosts.unchecked')} · ${routeLabel(observedHost(remote).currentRoute, t)}`}
      open={open}
      onToggle={onToggle}
      data={{ 'data-connection-host': remote.host.hostId }}
    >
      <HostDetails remote={remote} onUnconfirmedRemoval={onUnconfirmedRemoval} t={t} />
    </StatusDisclosure>
  );
}

export function AccountHostConnection({
  host,
  t,
}: {
  host: ConnectedHost;
  t: BotHarnessTranslate;
}) {
  const sources = remoteHosts();
  const snapshot = useSyncExternalStore(sources.subscribe, sources.getSnapshot);
  const remote = connectionRows(snapshot.hosts, [host]).account[0]?.remote;
  if (!remote) return null;
  return (
    <Button variant="outline" size="sm" onClick={() => openConnectionHost(remote.host.hostId)}>
      {t('privateTunnel.panel.manage')}
    </Button>
  );
}

export function ConnectionHosts({ t }: { t: BotHarnessTranslate }) {
  const sources = remoteHosts();
  const { hosts } = useSyncExternalStore(sources.subscribe, sources.getSnapshot);
  const request = useSyncExternalStore(subscribeConnectionHost, requestedConnectionHost);
  const [handled, setHandled] = useState<ConnectionHostRequest>();
  const [expanded, setExpanded] = useState<string>();
  const [unconfirmed, setUnconfirmed] = useState<string>();
  if (request !== undefined && request !== handled) {
    setHandled(request);
    setExpanded(request.hostId);
  }
  const root = useRef<HTMLDivElement | null>(null);
  const openRow = useRef<string>();
  const unmount = useMountedResource<HTMLDivElement>((node) => {
    root.current = node;
    return () => {
      root.current = null;
      clearConnectionHost();
    };
  }, []);
  useLayoutEffect(() => {
    if (request === undefined) return;
    const frame = requestAnimationFrame(() => {
      const row = [
        ...(root.current?.querySelectorAll<HTMLElement>('[data-connection-host]') ?? []),
      ].find((node) => node.dataset.connectionHost === request.hostId);
      row?.focus({ preventScroll: true });
      row?.scrollIntoView?.({ block: 'start' });
    });
    return () => cancelAnimationFrame(frame);
  }, [request]);
  useLayoutEffect(() => {
    const removed =
      openRow.current !== undefined && !hosts.some(({ host }) => host.hostId === openRow.current);
    openRow.current = expanded;
    if (!removed) return;
    openRow.current = undefined;
    const frame = requestAnimationFrame(() => {
      const list = root.current;
      const active = document.activeElement;
      if (list === null || (active !== null && !active.contains(list))) return;
      (list.querySelector<HTMLElement>('[data-connection-host]') ?? list).focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [hosts, expanded]);
  return (
    <div ref={unmount} tabIndex={-1} data-connection-hosts="">
      {hosts.length === 0 ? null : (
        <StatusStack title={t('connections.hosts.other')}>
          {hosts.map((remote) => (
            <HostRow
              key={remote.host.hostId}
              remote={remote}
              t={t}
              open={expanded === remote.host.hostId}
              onUnconfirmedRemoval={setUnconfirmed}
              onToggle={() =>
                setExpanded(expanded === remote.host.hostId ? undefined : remote.host.hostId)
              }
            />
          ))}
        </StatusStack>
      )}
      <div role="status">
        {unconfirmed === undefined ? null : (
          <Note tone="warning">
            {t(clientCopy('connections.hosts.removeUnconfirmed'), { name: unconfirmed })}
          </Note>
        )}
      </div>
    </div>
  );
}
