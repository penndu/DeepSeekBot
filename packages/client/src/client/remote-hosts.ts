import type {
  TeamSignInTarget,
  TeamSignInFlow,
  TeamSignInError,
} from '@botharness/host-client/team-sign-in';
import type { OwnerSignInOptions } from '@botharness/host-client/owner-sign-in';
import type {
  HostAddressDiscovery,
  PasswordSignInError,
} from '@botharness/host-client/password-sign-in';
import type { TeamResult } from '@botharness/host-protocol/team-invitation';
import {
  connectionOperationIndexSchema,
  pendingConnectionSchema,
  type PendingConnection,
} from '../../../core/src/devices/connection-operation.js';
import { hostLooks } from './host-looks.js';
import { memberPage } from './member-page.js';
import { forgetRemoteHost, sealRemoteHost } from './remote-custody.js';
import type { ClientRelationship } from './relationships.js';
import { shownHostName } from '@botharness/host-client/ui/design/host-look';
import type { HostCarrier } from '@botharness/host-protocol/carrier';
import type { HostClient } from '@botharness/host-client/client';
import type { Unpairing } from '@botharness/host-client/pairing';
import type { Conversation } from '@botharness/host-client/conversation';
import type { SavedHost, PrivateAdmission } from '@botharness/host-client/hosts';
import {
  prepareNotificationBaseline,
  type observeInbox,
  type InboxQuery,
} from '@botharness/host-client/inbox';
import { store } from './store.js';
import { browserNotificationApi } from './desktop-notifications.js';
import { createRemoteNotifications, type RemoteNotifications } from './remote-notifications.js';
import { en } from './locale.js';
import { createRemoteHostAvatars } from './features/environments/remote-host-avatars.js';
import { createRemoteHostConversations } from './features/environments/remote-host-conversations.js';
import { createRemoteHostPairing } from './features/environments/remote-host-pairing.js';
import {
  readTab,
  ALL_HOSTS,
  THIS_HOST,
  HOST_TAB_STORAGE_KEY,
} from './features/environments/remote-host-storage.js';
import type {
  HostEntry,
  HostPairResult,
  HostStorage,
  NotificationTranslate,
  RemoteConversationTarget,
  RemoteHostCustody,
  RemoteHostsSnapshot,
  RemoteHostTelemetry,
  RemotePairTrust,
} from './features/environments/remote-host-types.js';
import { browserCarrier, browserImage } from './features/environments/remote-host-browser.js';
import { createRemoteHostEntries } from './features/environments/remote-host-entries.js';
import { createRemoteHostOperations } from './features/environments/remote-host-operations.js';
import { createRemoteHostRelationships } from './features/environments/remote-host-relationships.js';
import { createRemoteHostRemoval } from './features/environments/remote-host-removal.js';
import {
  choiceSnapshot,
  readAutomaticChoices,
  readHosts,
} from './features/environments/remote-host-saved.js';

export { relationshipEnrollmentPending } from './features/environments/remote-host-saved.js';
export { browserCarrier } from './features/environments/remote-host-browser.js';
export { conversationKey } from './features/environments/remote-host-conversations.js';
export {
  ALL_HOSTS,
  THIS_HOST,
  REMOTE_HOSTS_STORAGE_KEY,
  HOST_TAB_STORAGE_KEY,
  REMOTE_HOST_RELEASE_STORAGE_KEY,
} from './features/environments/remote-host-storage.js';
export type {
  HostPairResult,
  HostStorage,
  RemoteConversationTarget,
  RemoteHost,
  RemoteHostCustody,
  RemoteHostsSnapshot,
  RemoteHostTelemetry,
  RemotePairTrust,
} from './features/environments/remote-host-types.js';

export type RemotePasswordSignInError = PasswordSignInError | 'owner-required' | 'storage-failed';
export type RemotePasswordSignInInput = Pick<
  OwnerSignInOptions,
  'username' | 'password' | 'deviceName' | 'localHostId' | 'signal'
> & { discovery: HostAddressDiscovery };
export type RemotePasswordSignIn =
  | { role: 'owner'; host: SavedHost }
  | { role: 'member'; flow: TeamSignInFlow };

export interface RemoteHosts {
  discoverAddress(
    input: string,
    localHostId: string | undefined,
    signal: AbortSignal,
  ): Promise<TeamResult<HostAddressDiscovery, RemotePasswordSignInError>>;
  passwordSignIn(
    input: RemotePasswordSignInInput,
  ): Promise<TeamResult<RemotePasswordSignIn, RemotePasswordSignInError>>;
  teamSignIn(
    target: TeamSignInTarget,
    localHostId?: string,
    signal?: AbortSignal,
  ): Promise<TeamResult<TeamSignInFlow, TeamSignInError>>;
  withConnectionOperation<T>(
    hostId: string,
    client: HostClient,
    run: () => Promise<T>,
    signal?: AbortSignal,
  ): Promise<T>;
  dispatchConnectionOperation<T>(
    hostId: string,
    client: HostClient,
    pending: PendingConnection,
    dispatch: { check(): void; send(): Promise<T> },
  ): Promise<{ response: Promise<T> }>;
  previousConnectionOperations(hostId: string, client: HostClient): PendingConnection[];
  setPendingConnection(
    hostId: string,
    client: HostClient,
    pending: PendingConnection | undefined,
    expectedGeneration?: string,
    previousDeviceId?: string,
  ): void;
  retireRelationship(relationshipId: string): Promise<void>;
  learnRelationshipRoutes(
    peer: ClientRelationship['peer'],
    privateRelay?: PrivateAdmission,
    intent?: 'merge-existing',
  ): Promise<void>;
  enrollRelationship(
    relationship: Pick<ClientRelationship, 'id' | 'peer'>,
    name: string,
    signal?: AbortSignal,
    background?: { accountGeneration: string },
  ): Promise<HostPairResult>;
  notifications: RemoteNotifications;
  getSnapshot(): RemoteHostsSnapshot;
  subscribe(listener: () => void): () => void;
  pair(
    link: string,
    deviceName: string,
    localHostId?: string,
    trust?: RemotePairTrust,
  ): Promise<HostPairResult>;
  remove(hostId: string): Promise<Unpairing | void>;
  forgetLocal(hostId: string): Promise<void>;
  select(tab: string): void;
  open(target: RemoteConversationTarget): void;
  close(): void;
  conversation(target: RemoteConversationTarget): Conversation | undefined;
  markRead(target: RemoteConversationTarget, messageId: string): Promise<void>;
  activity(hostId: string, query?: InboxQuery): ReturnType<typeof observeInbox> | undefined;
  client(hostId: string): HostClient | undefined;
  viewerClient(hostId: string): HostClient | undefined;
}

const executionIndexSchema = connectionOperationIndexSchema.element
  .extend({ record: pendingConnectionSchema.nullable().optional() })
  .array()
  .max(32);

const { readExecutionHost, connectionOperations } = createRemoteHostOperations(
  (value) => executionIndexSchema.parse(value),
  (value) => pendingConnectionSchema.parse(value),
);

export function createRemoteHosts(options: {
  custody?: RemoteHostCustody;
  connectionOperationLock?: <T>(name: string, run: () => Promise<T>) => Promise<T>;
  enabled?: boolean;
  storage?: HostStorage | undefined;
  record?: RemoteHostTelemetry;
  carrier: HostCarrier;
  loadImage?: (url: string, headers: Record<string, string>) => Promise<string | undefined>;
  releaseImage?: (image: string) => void;
  translate?: NotificationTranslate;
  hostName?: (hostId: string, fallback: string) => string;
}): RemoteHosts {
  const { carrier, loadImage, releaseImage } = options;
  const enabled = !memberPage() && options.enabled !== false;
  const storage = enabled ? options.storage : undefined;
  const requireOwner = () => {
    if (!enabled) throw Object.assign(new Error('owner-required'), { code: 'owner-required' });
  };
  const record = options.record ?? (() => {});
  const listeners = new Set<() => void>();
  const clients = new Map<string, HostEntry>();
  const pairing = new Set<string>();
  const conversations = createRemoteHostConversations({ clients, requireOwner });
  const avatars = createRemoteHostAvatars({
    loadImage,
    releaseImage,
    listeners,
    publish: () => publish(),
  });
  let tab = readTab(storage);
  let open: RemoteConversationTarget | undefined;
  let snapshot: RemoteHostsSnapshot = { hosts: [], avatars: avatars.getAvatars(), tab };
  const notifications = createRemoteNotifications({
    requireOwner,
    ...(options.hostName === undefined ? {} : { hostName: options.hostName }),
    storage,
    api: browserNotificationApi(),
    async prepareEnable(hostId, signal) {
      const entry = clients.get(hostId);
      const inbox = entry?.inbox?.feed;
      if (entry === undefined || inbox === undefined)
        throw new Error('notification-baseline-unavailable');
      await prepareNotificationBaseline(inbox, signal);
      if (
        clients.get(hostId) !== entry ||
        entry.inbox?.feed !== inbox ||
        entry.client.getSnapshot().connection.status !== 'connected'
      )
        throw new Error('notification-activation-cancelled');
    },
    privateBody: () =>
      options.translate?.('remoteHosts.notifications.privateBody') ??
      en['remoteHosts.notifications.privateBody'],
    open(target) {
      globalThis.window?.focus();
      open = target;
      record('remote_host:conversation_open');
      publish();
    },
  });

  const publish = (): void => {
    const hosts = [...clients.values()].map(({ host, client, inbox, retained, activity }) => ({
      host,
      snapshot: client.getSnapshot(),
      inbox: inbox?.feed.getSnapshot() ?? retained,
      activity,
    }));
    avatars.fetchAvatars(hosts);
    if (listeners.size > 0) notifications.update(hosts);
    const known = tab === ALL_HOSTS || tab === THIS_HOST || clients.has(tab);
    snapshot = {
      hosts,
      avatars: avatars.getAvatars(),
      tab: known ? tab : ALL_HOSTS,
      ...(open === undefined ? {} : { open }),
    };
    for (const listener of listeners) listener();
  };

  function selectHost(hostId: string): void {
    tab = hostId;
    try {
      storage?.setItem(HOST_TAB_STORAGE_KEY, tab);
    } catch {}
  }

  const entries = createRemoteHostEntries({
    storage,
    custody: options.custody,
    carrier,
    clients,
    listeners,
    publish,
    readExecutionHost,
    onDetach: conversations.detach,
    onRetire(hostId) {
      notifications.forget(hostId);
      if (open?.hostId === hostId) open = undefined;
      if (tab === hostId) selectHost(ALL_HOSTS);
    },
  });
  const {
    attach,
    retireEntry,
    sameCredential,
    revoke,
    persistCredential,
    persistentOwner,
    start,
    stop,
    storageChanged,
    refreshCredentials,
  } = entries;
  const { forget, forgetLocal, remove } = createRemoteHostRemoval({
    storage,
    clients,
    entries,
    requireOwner,
  });
  const relationships = createRemoteHostRelationships({
    enabled,
    storage,
    carrier,
    clients,
    pairing,
    listeners,
    entries,
    forget,
    selectHost,
    publish,
    requireOwner,
  });

  const { discoverAddress, passwordSignIn, teamSignIn, pair } = createRemoteHostPairing({
    enabled,
    carrier,
    storage,
    record,
    clients,
    pairing,
    readHosts,
    readAutomaticChoices,
    choiceSnapshot,
    persistCredential,
    sameCredential,
    revoke,
    attach,
    retireEntry,
    selectHost,
    publish,
  });

  return {
    ...connectionOperations(options, {
      storage,
      clients,
      requireOwner,
      publish,
      persistentOwner,
    }),
    retireRelationship: relationships.retireRelationship,
    learnRelationshipRoutes: relationships.learnRelationshipRoutes,
    enrollRelationship: relationships.enrollRelationship,
    notifications,
    getSnapshot: () => snapshot,
    client: (hostId) => clients.get(hostId)?.client,
    activity: conversations.activity,
    subscribe(listener) {
      const first = listeners.size === 0;
      listeners.add(listener);
      if (first) {
        globalThis.addEventListener?.('storage', storageChanged);
        refreshCredentials();
        for (const entry of clients.values()) start(entry);
        relationships.start();
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size > 0) return;
        globalThis.removeEventListener?.('storage', storageChanged);
        relationships.stop();
        for (const entry of clients.values()) stop(entry);
        notifications.stop();
      };
    },
    discoverAddress,
    passwordSignIn,
    teamSignIn,
    pair,
    forgetLocal,
    remove,
    select(next) {
      requireOwner();
      if (tab !== next) notifications.cancel();
      selectHost(next);
      publish();
    },
    open(target) {
      requireOwner();
      open = target;
      record('remote_host:conversation_open');
      publish();
    },
    close() {
      if (open === undefined) return;
      open = undefined;
      publish();
    },
    markRead: conversations.markRead,
    conversation: conversations.conversation,
    viewerClient(hostId) {
      return clients.get(hostId)?.client;
    },
  };
}

let shared: RemoteHosts | undefined;
let translate: NotificationTranslate = (key) => en[key];
let recordShared: RemoteHostTelemetry = () => {};

export function recordRemoteHosts(record: RemoteHostTelemetry): void {
  recordShared = record;
}

export function remoteHosts(translator?: NotificationTranslate): RemoteHosts {
  if (translator !== undefined) translate = translator;
  if (shared !== undefined) return shared;
  const enabled = !memberPage();
  shared = createRemoteHosts({
    enabled,
    ...(enabled ? { custody: { seal: sealRemoteHost, forget: forgetRemoteHost } } : {}),
    storage: (() => {
      if (!enabled) return undefined;
      try {
        return globalThis.localStorage;
      } catch {
        return undefined;
      }
    })(),
    carrier: browserCarrier({ teamViaHost: enabled }),
    loadImage: browserImage,
    releaseImage: (image) => URL.revokeObjectURL(image),
    translate: (key) => translate(key),
    hostName: (hostId, fallback) => shownHostName(hostLooks().look(hostId), fallback),
    record: (event, properties) => recordShared(event, properties),
  });
  const sources = shared;
  let selection = store.getSnapshot().selection;
  store.subscribe(() => {
    const next = store.getSnapshot().selection;
    if (next === selection) return;
    selection = next;
    sources.close();
  });
  return sources;
}
