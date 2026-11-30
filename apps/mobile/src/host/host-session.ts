import { installedAppVersion } from './app-version';
import type { TeamResult } from '@botharness/host-protocol/team-invitation';
import { identitySwitchRequired } from '@botharness/host-client/member-identity';
import { hostStore, hostStoreAvailable } from './host-store';
import type { AccountOwner } from '@botharness/host-client/account-owner';
import { removeAccountConnections } from './account-connections';
import type { ConnectHost } from '@botharness/host-client/connect-account';
import { followConnectHosts } from './connect-follow';
import { sourceDrafts } from './native-source-drafts';
import { use, useMemo, useSyncExternalStore } from 'react';
import { markMemberClient, refreshMemberPermissions } from './member-permissions';
import { HostScope } from './host-scope';
import { AppState, Platform } from 'react-native';
import {
  createHostClient,
  type HostClient,
  type HostSnapshot,
} from '@botharness/host-client/client';
import { createInbox, type Inbox, type InboxSnapshot } from '@botharness/host-client/inbox';
import { useVisibleSnapshot } from './use-visible-snapshot';
import { hostAvailabilitySource } from './host-availability';
import {
  currentHost,
  selectHost,
  withHost,
  withoutHost,
  type SavedHosts,
} from '@botharness/host-client/hosts';
import {
  catchUpHostConversations,
  forgetHostConversations,
  clearHostConversations,
  pruneHostConversations,
  warmHostConversations,
} from './native-conversations';
import { purgeCaches } from './purge-caches';
import { watchDisbandedGroups } from './disbanded-groups';
import { conversationFilter } from './native-conversation-filter';
import { computerEnvironmentKey } from './conversation-environments';
import { nativeCarrier } from './native-carrier';
import { nativeNotifications } from './native-notifications';
import { notificationAvatars } from './native-notification-avatars';
import { avatarInputs } from './notification-avatars';
import { revokePairing } from '@botharness/host-client/pairing';
import type { OwnerSignInOptions } from '@botharness/host-client/owner-sign-in';
import {
  signInWithPassword,
  type PasswordSignInError,
} from '@botharness/host-client/password-sign-in';
import { createHostPush, type PushDelivery } from '@botharness/host-client/push';
import { createPushSession, type PushStatus } from './push-session';
import { notificationPreferences } from './native-notification-preferences';
import { connectionMode } from './native-connection-mode';
import { createDeviceAlerts } from './device-alerts';
import { createQuickApprovals } from './quick-approvals';
import { readQuickApproval } from '@botharness/host-client/requests';
import { alertBanners } from './alert-banners';
import { attentionFocus, dmChannel } from './attention-focus';
import { createConnectionLifetime } from './connection-lifetime';
import { connectionSummary } from './connection-summary';
import { createQuietChannels } from './quiet-channels';
import { loadSavedHosts, saveHosts, type SavedHost } from './saved-host';
import { mobileTelemetry } from '../telemetry/native';
import { createConnectionTelemetry } from '@botharness/host-client/telemetry/connection';
import type { ConnectionTrigger } from '@botharness/host-client/telemetry/schema';
import { forgetRecentChats } from '../ui/shell/recent-chats';
import { locale, t } from '../ui/strings';
import {
  conversations,
  clientHosts,
  clientSelves,
  liveKeys,
  detachedSource,
  type DmTarget,
  prepareHostConversation,
  dmChannelOf,
} from './host-conversations';
export {
  type DmTarget,
  useConversation,
  useChannelConversation,
  useConversationSnapshot,
  useStreamPlayback,
  useConversationTimelineSnapshot,
} from './host-conversations';

export interface HostSessionState {
  saved: SavedHost | null | undefined;
  hosts: SavedHost[];
  client: HostClient | undefined;
  inbox: Inbox | undefined;
}

export interface ConnectedHost {
  saved: SavedHost;
  client: HostClient;
  inbox: Inbox;
  snapshot: HostSnapshot;
  attention: InboxSnapshot;
}

const sessions = new Map<string, { host: ConnectedHost; revoked(): boolean; dispose(): void }>();
const connectionLifetime = createConnectionLifetime(AppState.currentState === 'active');
const callRetains = new Map<HostClient, number>();
export function retainHostActivity(client: HostClient): () => void {
  return connectionLifetime.retain(client, { untilForeground: true });
}
export function retainHostConnection(client: HostClient): () => void {
  callRetains.set(client, (callRetains.get(client) ?? 0) + 1);
  const release = connectionLifetime.retain(client);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const left = (callRetains.get(client) ?? 1) - 1;
    if (left > 0) callRetains.set(client, left);
    else callRetains.delete(client);
    release();
  };
}
const feedListeners = new Set<() => void>();

let feeds: readonly ConnectedHost[] = [];
function publishFeeds(): void {
  feeds = [...sessions.values()].map(({ host }) => ({
    ...host,
    snapshot: host.client.getSnapshot(),
    attention: host.inbox.getSnapshot(),
  }));
  for (const listener of feedListeners) listener();
  scheduleAlerts();
}

const localAlerts = connectionMode.supported || Platform.OS === 'ios';
const quickApprovals = createQuickApprovals(readQuickApproval);
const alertItems = (host: ConnectedHost) =>
  host.attention.status === 'ready' && !host.attention.stale
    ? host.attention.notificationItems
    : undefined;
const deviceAlerts = createDeviceAlerts(connectionMode, {
  ready: notificationPreferences.ready,
  prepare: () =>
    quickApprovals.prepare(() =>
      connectionMode.supported &&
      notificationPreferences.getSnapshot().preferences?.approval === true
        ? feeds
            .filter(
              (host) =>
                host.snapshot.connection.status === 'connected' &&
                deviceAlerts.hostEnabled(host.saved.hostId),
            )
            .map((host) => ({
              hostId: host.saved.hostId,
              client: host.client,
              items: alertItems(host),
            }))
        : [],
    ),
  failed: () => connectionMode.reportAlertFailure(),
  read: () => {
    const preferences = notificationPreferences.getSnapshot().preferences;
    const enabled = preferences !== undefined && Object.values(preferences).some(Boolean);
    return {
      approvalsEnabled: enabled,
      ...(preferences ? { preferences } : {}),
      hosts: feeds
        .filter((host) => host.snapshot.connection.status !== 'refused')
        .map((host) => ({
          hostId: host.saved.hostId,
          hostName: host.saved.hostName,
          language: locale,
          connected: host.snapshot.connection.status === 'connected',
          items: alertItems(host),
          foreground: AppState.currentState === 'active',
          approvalsEnabled: enabled,
          botName: (slug: string) =>
            host.snapshot.roster?.bots.find((bot) => bot.slug === slug)?.displayName,
          approvalText: t.localApprovalText,
          approvalAppsText: t.localApprovalAppsText,
          quickApproval: (item) => quickApprovals.get(host.saved.hostId, item),
          untitledSession: t.hostSessions.untitled,
          ...(preferences ? { preferences } : {}),
          quietChannelIds: quietChannels.get(host.saved.hostId),
          focusedChannelIds: attentionFocus.channels(host.saved.hostId),
          inAppOnly: deliveryModes.get(host.saved.hostId) === 'in-app',
          text: {
            approval: t.localApprovalText,
            question: t.localQuestionText,
            'private-input': t.localPrivateInputText,
            reply: t.localReplyText,
          },
        })),
    };
  },
});
function scheduleAlerts(): void {
  if (!localAlerts) return;
  if (connectionMode.supported)
    connectionMode.updateSummary(
      connectionSummary(
        feeds.map((host) => ({
          hostId: host.saved.hostId,
          enabled: connectionLifetime.backgroundAllowed(host.client),
          snapshot: host.snapshot,
          attention: host.attention,
        })),
      ),
      locale,
    );
  deviceAlerts.refresh();
}
if (localAlerts) notificationPreferences.subscribe(scheduleAlerts);
attentionFocus.subscribe(() => {
  alertBanners.discard((alert) => attentionFocus.covers(alert.data));
  scheduleAlerts();
});
let previousMode = connectionMode.getSnapshot();
connectionMode.subscribe(() => {
  const mode = connectionMode.getSnapshot();
  if (mode.enabled === previousMode.enabled && mode.running === previousMode.running) return;
  previousMode = mode;
  deviceAlerts.invalidate();
  connectionLifetime.backgroundRunning(connectionMode.getSnapshot().running);
  scheduleAlerts();
});

const listeners = new Set<() => void>();
const removalListeners = new Set<(host: SavedHost) => Promise<void>>();
export function onHostRemoval(listener: (host: SavedHost) => Promise<void>): () => void {
  removalListeners.add(listener);
  return () => {
    removalListeners.delete(listener);
  };
}
const forgetHostDelivery = (hostId: string) => {
  deliveryModes.delete(hostId);
  deliveryRevisions.set(hostId, deliveryRevision(hostId) + 1);
};
const clearPresentations = async (host: SavedHost) => {
  forgetHostDelivery(host.hostId);
  await deviceAlerts.forget(host.hostId);
  await Promise.allSettled([...removalListeners].map((listener) => listener(host)));
};
const deliveryModes = new Map<string, PushDelivery>();
const deliveryRevisions = new Map<string, number>();
const deliveryRevision = (hostId: string) => deliveryRevisions.get(hostId) ?? 0;
export function setHostDelivery(hostId: string, delivery: PushDelivery, revision?: number): void {
  if (revision !== undefined && revision !== deliveryRevision(hostId)) return;
  if (revision === undefined) deliveryRevisions.set(hostId, deliveryRevision(hostId) + 1);
  if (deliveryModes.get(hostId) === delivery) return;
  deliveryModes.set(hostId, delivery);
  scheduleAlerts();
}
export function setHostNotificationsEnabled(hostId: string, enabled: boolean): void {
  deviceAlerts.setHostEnabled(hostId, enabled);
  const client = sessions.get(hostId)?.host.client;
  if (client) connectionLifetime.allowBackground(client, enabled);
  scheduleAlerts();
}
let state: HostSessionState = { saved: undefined, hosts: [], client: undefined, inbox: undefined };
let stored: SavedHosts = { hosts: [] };
let selectionIntent = 0;
let sourceChangeRevision = 0;

export const hostPush = createHostPush(nativeCarrier());
export const pushSession = createPushSession({
  notifications: nativeNotifications(t.notificationsChannel, {
    always: t.alwaysAllow,
    approve: t.allowOnce,
    reject: t.reject,
    'remove-device': t.removeDevice,
  }),
  hostPush: {
    ...hostPush,
    register: (host, registration) =>
      notificationPreferences.withPrepared(host, () => hostPush.register(host, registration)),
  },
  beforeRegister: () => notificationPreferences.ready,
  platform: Platform.OS === 'android' ? 'android' : 'ios',
  locale: locale === 'zh' ? 'zh' : 'en',
});

function reflectInbox(hostId: string, inbox: Inbox): void {
  const snapshot = inbox.getSnapshot();
  if (snapshot.status !== 'ready') return;
  if (localAlerts && snapshot.notificationItems === undefined) return;
  const unresolved = new Set(
    (snapshot.notificationItems ?? snapshot.sections.action)
      .filter((item) => item.category === 'action')
      .map((item) => item.id),
  );
  const pending =
    snapshot.notificationItems === undefined
      ? undefined
      : new Set(snapshot.notificationItems.map((item) => item.id));
  pushSession.reflect(hostId, unresolved, unresolved.size, pending);
  if (pending !== undefined)
    alertBanners.discard(
      (alert) =>
        alert.data.hostId === hostId &&
        (alert.data.kind === 'channel-reply' || alert.data.kind === 'channel-mention') &&
        !pending.has(alert.data.itemId),
    );
}

connectionMode.onApproval(({ hostId, itemId }) => {
  const host = sessions.get(hostId)?.host;
  if (
    !host ||
    !deviceAlerts.includes(hostId) ||
    host.client.getSnapshot().connection.status !== 'connected'
  )
    return;
  void host.inbox
    .refresh()
    .then(async () => {
      const latest = host.inbox.getSnapshot();
      if (
        sessions.get(hostId)?.host !== host ||
        latest.status !== 'ready' ||
        latest.stale ||
        latest.notificationItems === undefined
      )
        return;
      if (!latest.notificationItems.some((item) => item.id === itemId))
        await connectionMode.verifiedAbsent(hostId, itemId);
    })
    .catch(() => connectionMode.reportAlertFailure());
});

function saveRouteChoice(
  hostId: string,
  client: HostClient,
  change: (host: SavedHost) => SavedHost,
) {
  return serialize(async () => {
    const owns = () => sessions.get(hostId)?.host.client === client;
    if (
      !owns() ||
      !(await commit(
        {
          ...stored,
          hosts: stored.hosts.map((host) => (host.hostId === hostId ? change(host) : host)),
        },
        'switch',
        owns,
      ))
    )
      throw new Error('connection-host-changed');
  });
}

function connect(saved: SavedHost, trigger: ConnectionTrigger) {
  deviceAlerts.paired(saved.hostId);
  const appVersion = installedAppVersion();
  const client = createHostClient({
    ...(appVersion === undefined ? {} : { appVersion }),
    ...saved,
    onRoutePreferenceChanged: (routePreference) =>
      saveRouteChoice(saved.hostId, client, (host) => {
        const { routePreference: _previous, ...rest } = host;
        return routePreference === undefined ? rest : { ...rest, routePreference };
      }),
    onRouteOrderChanged: (routeOrder) =>
      saveRouteChoice(saved.hostId, client, (host) => ({ ...host, routeOrder })),
    onPurged: (placements) => {
      const fresh = purgeCaches.apply(saved.hostId, placements);
      if (fresh.length === 0) return;
      for (const conversation of conversations.get(client)?.values() ?? [])
        conversation.redact?.(fresh);
    },
    onRoutesChanged: (routes) =>
      serialize(async () => {
        const existing = stored.hosts.find((host) => host.hostId === saved.hostId);
        if (!existing || existing.credential !== saved.credential) return;
        await commit({
          ...stored,
          hosts: stored.hosts.map((host) =>
            host.hostId === saved.hostId ? { ...host, routes } : host,
          ),
        });
        void pushSession.sync(stored.hosts);
      }),
    routes: saved.routes,
    credential: saved.credential,
    carrier: nativeCarrier(),
    localStore: () => (hostStoreAvailable() ? hostStore(saved.hostId) : Promise.resolve(undefined)),
    telemetry: createConnectionTelemetry(mobileTelemetry, trigger),
  });
  clientHosts.set(client, saved.hostId);
  if (saved.member !== undefined) {
    clientSelves.set(client, saved.member.humanId);
    markMemberClient(client);
  }
  warmHostConversations(saved.hostId);
  const inbox = createInbox(client, {
    source: 'all',
    notifications: localAlerts,
    activityUpdateHost: () => t.activityUpdateHost,
  });
  const offInbox = inbox.subscribe(() => {
    reflectInbox(saved.hostId, inbox);
    publishFeeds();
  });

  let connected = false;
  let revoked = false;
  let refused = false;
  let disposed = false;
  let avatars: string | undefined;
  let avatarRetryAt = Infinity;
  const disbanded = watchDisbandedGroups();
  const offConnection = client.subscribe(() => {
    const snapshot = client.getSnapshot();
    if (snapshot.connection.status === 'refused' && !refused) {
      refused = true;
      if (sessions.get(saved.hostId)?.host.client === client) syncPreferenceHosts();
    }
    if (snapshot.connection.status === 'refused' && deviceAlerts.includes(saved.hostId)) {
      connectionLifetime.refused(client);
      void clearPresentations(saved).catch(() => connectionMode.reportAlertFailure());
    }
    if (snapshot.roster !== undefined) {
      const change = disbanded(snapshot.roster);
      const live = conversations.get(client);
      const ended = new Set(change.gone.map((id) => `channel:${id}`));
      for (const key of live?.keys() ?? []) if (change.stale?.(key)) ended.add(key);
      for (const key of ended) {
        live?.get(key)?.stop();
        live?.delete(key);
      }
      if (saved !== null && change.stale !== undefined)
        pruneHostConversations(saved.hostId, change.stale);
    }
    if (
      snapshot.connection.status === 'refused' &&
      snapshot.connection.code === 'device-revoked' &&
      !revoked
    ) {
      revoked = true;
      const live = conversations.get(client);
      for (const conversation of live?.values() ?? []) conversation.stop();
      live?.clear();
      try {
        forgetHostConversations(saved.hostId);
      } catch {}
      purgeCaches.forgetHost(saved.hostId);
    }
    const now = snapshot.connection.status === 'connected';
    if (now && !connected) {
      const revision = deliveryRevision(saved.hostId);
      void hostPush
        .settings(saved)
        .then((settings) => {
          if (
            sessions.get(saved.hostId)?.host.client === client &&
            client.getSnapshot().connection.status !== 'refused'
          ) {
            setHostDelivery(saved.hostId, settings.delivery, revision);
            if (!localAlerts) return;
            quietChannels.set(saved.hostId, settings.quietChannelIds);
            setHostNotificationsEnabled(saved.hostId, settings.enabled);
          }
        })
        .catch(() => undefined);
      void refreshMemberPermissions(client).catch(() => undefined);
      void pushSession.retryFailed(saved);
      void notificationPreferences.retry(saved).catch(() => undefined);
      catchUpHostConversations(
        saved.hostId,
        (method, args) =>
          disposed
            ? Promise.reject(new Error('This Computer session has ended.'))
            : client.call(method, args),
        () => liveKeys(client, saved.hostId),
      );
    }
    connected = now;
    const inputs = snapshot.roster === undefined ? undefined : avatarInputs(snapshot.roster);
    if (
      saved !== null &&
      snapshot.roster !== undefined &&
      (inputs !== avatars || Date.now() >= avatarRetryAt)
    ) {
      avatars = inputs;
      avatarRetryAt = Infinity;
      void notificationAvatars.sync(saved.hostId, snapshot.roster).then((complete) => {
        if (!complete && avatars === inputs) avatarRetryAt = Date.now() + 60_000;
      });
    }
    publishFeeds();
  });
  return {
    host: { saved, client, inbox, snapshot: client.getSnapshot(), attention: inbox.getSnapshot() },
    revoked: () => revoked,
    dispose() {
      disposed = true;
      offInbox();
      offConnection();
      inbox.stop();
      for (const conversation of conversations.get(client)?.values() ?? []) conversation.stop();
      conversations.delete(client);
      if (connectionMode.supported) connectionLifetime.remove(client);
      else client.stop();
    },
  };
}

function syncPreferenceHosts(): void {
  const hosts = stored.hosts.filter(
    (host) => sessions.get(host.hostId)?.host.client.getSnapshot().connection.status !== 'refused',
  );
  void notificationPreferences.sync(hosts).catch(() => undefined);
}

function revokedHost(saved: SavedHost): boolean {
  return sessions.get(saved.hostId)?.revoked() === true;
}

function adopt(next: SavedHosts, trigger: ConnectionTrigger = 'open'): void {
  const previous = state.saved;
  mobileTelemetry.foreground(AppState.currentState === 'active', next.hosts.length);
  notificationPreferences.setForeground(AppState.currentState === 'active');
  stored = next;
  for (const [id, session] of sessions) {
    const saved = next.hosts.find((host) => host.hostId === id);
    if (
      !saved ||
      saved.member?.mustChangePassword ||
      saved.credential !== session.host.saved.credential ||
      JSON.stringify(saved.encryption) !== JSON.stringify(session.host.saved.encryption)
    ) {
      sessions.delete(id);
      session.dispose();
      if (saved?.credential !== session.host.saved.credential) forgetHostDelivery(id);
    }
  }
  for (const saved of next.hosts) {
    if (saved.member?.mustChangePassword) continue;
    const existing = sessions.get(saved.hostId);
    if (existing) {
      existing.host.saved = saved;
      existing.host.client.updateRoutes?.(saved.routes, undefined, {
        routePreference: saved.routePreference,
        routeOrder: saved.routeOrder,
      });
      continue;
    }
    const session = connect(saved, trigger);
    sessions.set(saved.hostId, session);
    if (connectionMode.supported) connectionLifetime.add(session.host.client);
    else session.host.client.start();
  }
  syncPreferenceHosts();
  connectionLifetime.backgroundRunning(connectionMode.getSnapshot().running);
  const saved = currentHost(next) ?? null;
  const selected = saved ? sessions.get(saved.hostId)?.host : undefined;
  if (
    previous !== undefined &&
    (previous?.hostId !== saved?.hostId ||
      previous?.deviceId !== saved?.deviceId ||
      previous?.credential !== saved?.credential ||
      JSON.stringify(previous?.encryption) !== JSON.stringify(saved?.encryption))
  )
    sourceChangeRevision++;
  state = { saved, hosts: next.hosts, client: selected?.client, inbox: selected?.inbox };
  publishFeeds();
  for (const listener of listeners) listener();
}

async function commit(
  next: SavedHosts,
  trigger: ConnectionTrigger = 'switch',
  current: () => boolean = () => true,
): Promise<boolean> {
  if (!current()) return false;
  await saveHosts(next);
  if (!current()) {
    await saveHosts(stored);
    return false;
  }
  adopt(next, trigger);
  return true;
}

let hostsLoaded = false;
const restoreHosts = (hosts: SavedHosts) => {
  adopt(hosts);
  hostsLoaded = true;
  void pushSession.sync(hosts.hosts);
  if (AppState.currentState === 'active') void connectionMode.resume().catch(() => undefined);
};
const hostsReady = loadSavedHosts().then(restoreHosts, () => adopt({ hosts: [] }));

if (Platform.OS !== 'web') {
  void import('expo-network')
    .then(({ addNetworkStateListener }) => {
      addNetworkStateListener(() => {
        for (const { host } of sessions.values()) host.client.networkChanged?.();
      });
    })
    .catch(() => undefined);
}

AppState.addEventListener('change', (next) => {
  if (next === 'active') deviceAlerts.invalidate();
  else alertBanners.clear();
  connectionLifetime.foreground(next === 'active');
  mobileTelemetry.foreground(next === 'active', state.hosts.length);
  notificationPreferences.setForeground(next === 'active');
  scheduleAlerts();
  if (next !== 'active') return;
  void connectionMode.resume().catch(() => undefined);
  void notificationPreferences.retry().catch(() => undefined);
  pushSession.reflectAgain();
  void pushSession.refreshPermission();
  for (const { host } of sessions.values()) {
    host.client.retryNow('resume', {
      preserveConnected: callRetains.has(host.client),
    });
    if (host.client.getSnapshot().connection.status === 'connected') void host.inbox.refresh();
  }
});

let mutation: Promise<unknown> = Promise.resolve();
function serialize<T>(work: () => Promise<T>): Promise<T> {
  const next = mutation.then(async () => {
    await hostsReady;
    if (!hostsLoaded) restoreHosts(await loadSavedHosts());
    return work();
  });
  mutation = next.catch(() => undefined);
  return next;
}

export const hostSession = {
  async replaceApprovedPairing(host: SavedHost, previousCredential: string): Promise<void> {
    return serialize(async () => {
      const previous = stored.hosts.find((item) => item.hostId === host.hostId);
      if (
        !previous ||
        previous.credential !== previousCredential ||
        (previous.encryption && previous.encryption.hostKey !== host.encryption?.hostKey)
      )
        throw new Error('pairing-changed');
      const replacement = {
        ...host,
        ...(previous.accountOwner ? { accountOwner: previous.accountOwner } : {}),
        ...(previous.connectHost ? { connectHost: previous.connectHost } : {}),
      };
      await commit({
        ...stored,
        hosts: stored.hosts.map((item) => (item.hostId === host.hostId ? replacement : item)),
      });
      void pushSession.sync(stored.hosts);
      void revokePairing({ host: previous, carrier: nativeCarrier() });
    });
  },
  async followConnectHosts(listed: readonly ConnectHost[]): Promise<void> {
    return serialize(async () => {
      const follows = followConnectHosts(stored.hosts, listed);
      if (follows.length === 0) return;
      await commit({
        ...stored,
        hosts: stored.hosts.map((host) => {
          const follow = follows.find(
            (entry) => entry.hostId === host.hostId && entry.credential === host.credential,
          );
          return follow
            ? { ...host, connectHost: follow.connectHost, routes: follow.routes }
            : host;
        }),
      });
      void pushSession.sync(stored.hosts);
    });
  },
  async updateRoutes(
    hostId: string,
    credential: string,
    routes: string[],
    privateRelay?: NonNullable<SavedHost['encryption']>['privateRelay'],
  ): Promise<void> {
    return serialize(async () => {
      const existing = stored.hosts.find((host) => host.hostId === hostId);
      if (!existing || existing.credential !== credential) throw new Error('pairing-changed');
      if (privateRelay && !existing.encryption) throw new Error('pairing-changed');
      await commit({
        ...stored,
        hosts: stored.hosts.map((host) =>
          host.hostId !== hostId
            ? host
            : privateRelay && host.encryption
              ? { ...host, routes, encryption: { ...host.encryption, privateRelay } }
              : { ...host, routes },
        ),
      });
      void pushSession.sync(stored.hosts);
    });
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  getState: (): HostSessionState => state,
  getHost: (hostId: string): ConnectedHost | undefined =>
    feeds.find((host) => host.saved.hostId === hostId),
  getSelectionRevision: (): number => selectionIntent,
  getSourceChangeRevision: (): number => sourceChangeRevision,
  async signInPassword(
    input: Pick<OwnerSignInOptions, 'route' | 'username' | 'password' | 'deviceName'> & {
      signal: AbortSignal;
    },
  ): Promise<
    TeamResult<SavedHost & { role: 'owner' | 'member' }, PasswordSignInError | 'storage-failed'>
  > {
    let previous: SavedHost[];
    try {
      previous = await serialize(async () => stored.hosts);
    } catch {
      return { ok: false, code: 'storage-failed' };
    }
    const carrier = nativeCarrier();
    const signed = await signInWithPassword({
      ...input,
      carrier,
      previous: (id, route) =>
        previous.find((host) => host.routes.includes(route)) ??
        previous.find((host) => host.hostId === id),
      allowExisting: (saved) => saved.member !== undefined || revokedHost(saved),
    });
    if (!signed.ok || signed.value.role === 'member') return signed;

    const { role: _role, ...host } = signed.value;
    let saved = false;
    try {
      return await serialize(async () => {
        if (input.signal.aborted) return { ok: false, code: 'request-cancelled' };
        if (
          stored.hosts.some((item) =>
            item.hostId === host.hostId
              ? !revokedHost(item) || identitySwitchRequired(item, host)
              : item.routes.includes(input.route),
          )
        )
          return { ok: false, code: 'already-paired' };
        const intent = ++selectionIntent;
        sourceChangeRevision++;
        const current = () => !input.signal.aborted && intent === selectionIntent;
        saved = await commit(withHost(stored, host), 'pair', current);
        if (!saved) return { ok: false, code: 'request-cancelled' };
        void pushSession.enable(stored.hosts);
        return signed;
      });
    } catch {
      return { ok: false, code: 'storage-failed' };
    } finally {
      if (!saved) void revokePairing({ host, carrier }).catch(() => undefined);
    }
  },
  async pair(host: SavedHost, options: { confirmedIdentitySwitch?: boolean } = {}): Promise<void> {
    selectionIntent++;
    if (state.saved?.hostId !== host.hostId) sourceChangeRevision++;
    return serialize(async () => {
      const next = withHost(stored, host, options.confirmedIdentitySwitch === true);
      const previous = stored.hosts.find((item) => item.hostId === host.hostId);
      if (identitySwitchRequired(previous, host) && previous) {
        const session = sessions.get(host.hostId);
        sessions.delete(host.hostId);
        session?.dispose();
        await clearPresentations(previous);
        try {
          await sourceDrafts.ready;
          await sourceDrafts.removePersistedWhere((key) => {
            try {
              const parts = JSON.parse(key);
              return parts[0] === 'computer' && parts[1] === host.hostId;
            } catch {
              return false;
            }
          });
          await clearHostConversations(host.hostId);
          purgeCaches.forgetHost(host.hostId);
          await forgetRecentChats(host.hostId);
          await conversationFilter.clearPersisted(computerEnvironmentKey(host.hostId));
        } catch (error) {
          adopt(stored);
          throw error;
        }
      }
      try {
        await commit(next, 'pair');
      } catch (error) {
        adopt(stored);
        throw error;
      }
      if (
        previous &&
        identitySwitchRequired(previous, host) &&
        previous.credential !== host.credential
      )
        void revokePairing({ host: previous, carrier: nativeCarrier() }).catch(() => undefined);
      void pushSession.enable(stored.hosts);
    });
  },
  async pairMember(
    host: SavedHost,
    options: { confirmedIdentitySwitch?: boolean } = {},
  ): Promise<TeamResult<SavedHost>> {
    if (!host.member) return { ok: false, code: 'credentials-invalid' };
    try {
      await hostSession.pair(host, options);
      return { ok: true, value: host };
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      if (code === 'identity-switch-required') return { ok: false, code };
      if (code === 'fingerprint-mismatch' || code === 'host-key-mismatch')
        return { ok: false, code: 'fingerprint-mismatch' };
      return { ok: false, code: 'storage-failed' };
    }
  },
  async switchTo(hostId: string, current: () => boolean = () => true): Promise<boolean> {
    const intent = ++selectionIntent;
    const ownsSelection = () => current() && intent === selectionIntent;
    if (!ownsSelection()) return false;
    if (hostsLoaded && stored.current === hostId) return true;
    if (stored.hosts.some((host) => host.hostId === hostId)) sourceChangeRevision++;
    return serialize(async () => {
      if (!ownsSelection()) return false;
      if (stored.current === hostId) return true;
      const next = selectHost(stored, hostId);
      if (next === undefined) return false;
      sourceChangeRevision++;
      return commit(next, 'switch', ownsSelection);
    });
  },
  async removeAccount(owner: AccountOwner): Promise<void> {
    selectionIntent++;
    return serialize(async () => {
      await sourceDrafts.ready;
      await removeAccountConnections({
        owner,
        state: stored,
        persist: saveHosts,
        adopt,
        clearLocal: async (host) => {
          await clearPresentations(host);
          await sourceDrafts.removePersistedWhere((key) => {
            try {
              const parts = JSON.parse(key);
              return parts[0] === 'computer' && parts[1] === host.hostId;
            } catch {
              return false;
            }
          });
          forgetHostConversations(host.hostId);
          purgeCaches.forgetHost(host.hostId);
          await forgetRecentChats(host.hostId);
          await conversationFilter.clearPersisted(computerEnvironmentKey(host.hostId));
          await pushSession.forget(host).catch(() => undefined);
        },
      });
    });
  },
  async unpair(
    hostId?: string,
  ): Promise<{ current: boolean; revoked: Promise<boolean> } | undefined> {
    selectionIntent++;
    return serialize(async () => {
      const host =
        hostId === undefined ? state.saved : stored.hosts.find((entry) => entry.hostId === hostId);
      if (host === null || host === undefined) return undefined;
      const current = host.hostId === state.saved?.hostId;
      await sourceDrafts.ready;
      sourceDrafts.removeWhere((key) => {
        try {
          const parts = JSON.parse(key);
          return parts[0] === 'computer' && parts[1] === host.hostId;
        } catch {
          return false;
        }
      });
      await clearPresentations(host);
      await commit(withoutHost(stored, host.hostId));
      try {
        forgetHostConversations(host.hostId);
        purgeCaches.forgetHost(host.hostId);
      } catch {}
      void forgetRecentChats(host.hostId).catch(() => undefined);
      void conversationFilter.ready.then(() => {
        if (conversationFilter.getSnapshot() === computerEnvironmentKey(host.hostId))
          conversationFilter.set('all');
      });
      const revoked = pushSession
        .forget(host)
        .then(() => revokePairing({ host, carrier: nativeCarrier() }))
        .then((result) => result === 'revoked');
      return { current, revoked };
    });
  },
};

export function useHostSession(hostId?: string): HostSessionState {
  const scope = use(HostScope);
  const selected = useSyncExternalStore(hostSession.subscribe, hostSession.getState);
  const id = hostId ?? scope;
  return useMemo(() => {
    if (id === undefined) return selected;
    const host = sessions.get(id)?.host;
    return {
      hosts: selected.hosts,
      saved: selected.saved === undefined ? undefined : (host?.saved ?? null),
      client: host?.client,
      inbox: host?.inbox,
    };
  }, [selected, id]);
}

const feedSource = {
  subscribe(listener: () => void) {
    feedListeners.add(listener);
    return () => {
      feedListeners.delete(listener);
    };
  },
  getSnapshot: () => feeds,
};

export function useHostSessions(visible = true): readonly ConnectedHost[] {
  return useVisibleSnapshot(feedSource, visible);
}

export function useConnectionSummary() {
  const current = useHostSessions();
  return connectionSummary(
    current.map((host) => ({
      hostId: host.saved.hostId,
      enabled: connectionLifetime.backgroundAllowed(host.client),
      snapshot: host.snapshot,
      attention: host.attention,
    })),
  );
}

const availability = hostAvailabilitySource(feedSource);

export function useHostAvailability(visible = true) {
  return useVisibleSnapshot(availability, visible);
}

export function usePushStatus(): PushStatus {
  return useSyncExternalStore(pushSession.subscribe, pushSession.getSnapshot);
}

export const quietChannels = createQuietChannels();
quietChannels.subscribe(publishFeeds);

export function refreshQuietChannels(saved: SavedHost): void {
  hostPush.settings(saved).then(
    (settings) => quietChannels.set(saved.hostId, settings.quietChannelIds),
    () => undefined,
  );
}

export function useQuietChannels(hostId: string | undefined): readonly string[] {
  return useSyncExternalStore(quietChannels.subscribe, () => quietChannels.get(hostId));
}

export function useHostSnapshot(client: HostClient | undefined, visible = true): HostSnapshot {
  return useVisibleSnapshot(client ?? detachedSource, visible);
}

const idle: InboxSnapshot = { status: 'idle' };
const idleSource = { getSnapshot: () => idle, subscribe: () => () => {} };

export function useInbox(inbox: Inbox | undefined, visible = true): InboxSnapshot {
  return useVisibleSnapshot(inbox ?? idleSource, visible);
}

export function liveConversationKeys(hostId: string): string[] {
  const client = sessions.get(hostId)?.host.client;
  return client === undefined ? [] : liveKeys(client, hostId);
}

export function prepareConversation(
  client: HostClient,
  hostId: string,
  target: { channelId: string; bot?: DmTarget },
): void {
  if (sessions.get(hostId)?.host.client !== client) return;
  prepareHostConversation(client, target);
}

export function focusCall(hostId: string, slug: string): () => void {
  const client = sessions.get(hostId)?.host.client;
  return attentionFocus.hold({
    hostId,
    channelId: (client && dmChannelOf(client, slug)) ?? dmChannel(slug),
  });
}
