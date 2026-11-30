import { pendingRelationshipEnrollmentSchema as pendingEnrollmentSchema } from '../../../../../core/src/devices/relationship-contract.js';
import {
  connectionOperationIndexSchema,
  pendingConnectionSchema,
} from '../../../../../core/src/devices/connection-operation.js';
import { createHostClient, type HostClient } from '@botharness/host-client/client';
import { isCustodyHandle, type SavedHost } from '@botharness/host-client/hosts';
import { createInbox, type InboxSnapshot } from '@botharness/host-client/inbox';
import type { HostCarrier } from '@botharness/host-protocol/carrier';
import { createRemoteActivityProjection } from '../../remote-host-activity.js';
import { createRemoteHostCredentials } from './remote-host-credentials.js';
import { createRemoteHostOperations } from './remote-host-operations.js';
import {
  choiceSnapshot,
  readAutomaticChoices,
  readHosts,
  relationshipEnrollmentPending,
} from './remote-host-saved.js';
import { REMOTE_HOSTS_STORAGE_KEY } from './remote-host-storage.js';
import type {
  HostEntry,
  HostStorage,
  ManagedSavedHost,
  RemoteHostCustody,
} from './remote-host-types.js';

const executionIndexSchema = connectionOperationIndexSchema.element
  .extend({ record: pendingConnectionSchema.nullable().optional() })
  .array()
  .max(32);

const { readExecutionHost, connectionOperations } = createRemoteHostOperations(
  (value) => executionIndexSchema.parse(value),
  (value) => pendingConnectionSchema.parse(value),
);
export { connectionOperations };

const idleInbox: InboxSnapshot = { status: 'idle' };

export function createRemoteHostEntries(options: {
  storage: HostStorage | undefined;
  custody: RemoteHostCustody | undefined;
  carrier: HostCarrier;
  clients: Map<string, HostEntry>;
  listeners: ReadonlySet<() => void>;
  publish(): void;
  onDetach(hostId: string): void;
  onRetire(hostId: string): void;
}) {
  const { storage, custody, carrier, clients, listeners, publish, onDetach, onRetire } = options;
  const start = (entry: HostEntry): void => {
    if (relationshipEnrollmentPending(entry.host)) return;
    entry.client.start();
    if (entry.inbox !== undefined) return;
    const feed = createInbox(entry.client, { activity: true, notifications: true }, entry.retained);
    entry.inbox = { feed, release: feed.subscribe(publish) };
  };

  const stop = (entry: HostEntry): void => {
    entry.retained = entry.inbox?.feed.getSnapshot() ?? entry.retained;
    entry.inbox?.release();
    entry.inbox?.feed.stop();
    entry.inbox = undefined;
    entry.client.stop();
  };

  const { releasePending, sameCredential, releaseCustody, revoke, persistCredential } =
    createRemoteHostCredentials({
      storage,
      custody,
      carrier,
      readHosts,
      readAutomaticChoices,
      choiceSnapshot,
      preserveEnrollment(next, sealed) {
        const pending = pendingEnrollmentSchema.safeParse(next).data?.relationshipEnrollment;
        return pending ? Object.assign(sealed, { relationshipEnrollment: pending }) : sealed;
      },
    });

  type CredentialChoiceChange = NonNullable<Parameters<typeof persistCredential>[3]>;
  const saveHostChange = async (
    hostId: string,
    client: HostClient,
    change: (host: SavedHost) => SavedHost,
    choiceChange: CredentialChoiceChange = { kind: 'preserve' },
  ): Promise<void> => {
    const entry = clients.get(hostId);
    if (!entry || entry.client !== client) throw new Error('connection-host-changed');
    const wasPending = relationshipEnrollmentPending(entry.host);
    if (!storage) throw new Error('storage-unavailable');
    const next = await persistCredential(
      hostId,
      entry.host,
      (current) => {
        if (!current || clients.get(hostId)?.client !== client)
          throw new Error('connection-host-changed');
        return change(current);
      },
      choiceChange,
    );
    if (!next || clients.get(hostId) !== entry) throw new Error('connection-host-changed');
    entry.host = readExecutionHost(storage, next);
    if (wasPending && listeners.size > 0 && !relationshipEnrollmentPending(next)) start(entry);
    publish();
  };

  const attach = (host: ManagedSavedHost): void => {
    host = readExecutionHost(storage, host);
    const client = createHostClient({
      ...host,
      onRoutesChanged: async (routes) =>
        saveHostChange(host.hostId, client, (current) => ({ ...current, routes })),
      onRouteOrderChanged: async (routeOrder) =>
        saveHostChange(host.hostId, client, (current) => ({ ...current, routeOrder })),
      onRoutePreferenceChanged: async (routePreference) =>
        saveHostChange(host.hostId, client, (current) => {
          const { routePreference: _previous, ...rest } = current;
          return routePreference === undefined ? rest : { ...rest, routePreference };
        }),
      routes: host.routes,
      credential: host.credential,
      carrier,
    });
    const projectActivity = createRemoteActivityProjection();
    const entry: HostEntry = {
      host,
      client,
      release: client.subscribe(() => {
        entry.activity = projectActivity(client.getSnapshot().roster?.bots ?? [], Date.now());
        publish();
      }),
      inbox: undefined,
      retained: idleInbox,
      activity: new Map(),
    };
    clients.set(host.hostId, entry);
    if (listeners.size > 0) start(entry);
  };

  for (const host of readHosts(storage)) attach(host);
  publish();

  const detachEntry = (entry: HostEntry): boolean => {
    const hostId = entry.host.hostId;
    if (clients.get(hostId) !== entry) return false;
    entry.release();
    stop(entry);
    clients.delete(hostId);
    onDetach(hostId);
    return true;
  };
  const retireEntry = (entry: HostEntry): void => {
    const hostId = entry.host.hostId;
    if (!detachEntry(entry)) return;
    onRetire(hostId);
    publish();
  };
  void (async () => {
    if (!custody) return;
    await releasePending();
    for (const host of readHosts(storage)) {
      if (isCustodyHandle(host.credential)) continue;
      const entry = clients.get(host.hostId);
      if (!entry || !sameCredential(entry.host, host)) continue;
      try {
        const sealed = await persistCredential(host.hostId, host, (current) => current);
        if (!sealed || clients.get(host.hostId) !== entry) continue;
        const running = entry.inbox !== undefined;
        detachEntry(entry);
        attach(sealed);
        const next = clients.get(host.hostId);
        if (running && next && listeners.size > 0) start(next);
      } catch {}
    }
    publish();
  })();
  const refreshCredentials = (): void => {
    const saved = readHosts(storage);
    for (const entry of [...clients.values()]) {
      const current = saved.find((host) => host.hostId === entry.host.hostId);
      if (!current) retireEntry(entry);
      else if (
        !sameCredential(current, entry.host) &&
        current.encryption?.hostKey === entry.host.encryption?.hostKey
      ) {
        retireEntry(entry);
        attach(current);
      } else if (sameCredential(current, entry.host)) {
        const wasPending = relationshipEnrollmentPending(entry.host);
        entry.host = readExecutionHost(storage, current);
        entry.client.updateRoutes?.(current.routes, current.encryption, {
          routePreference: current.routePreference,
          routeOrder: current.routeOrder,
        });
        if (wasPending && listeners.size > 0 && !relationshipEnrollmentPending(current))
          start(entry);
      }
    }
    for (const host of saved) if (!clients.has(host.hostId)) attach(host);
    publish();
  };
  const persistentOwner = (hostId: string, client: HostClient) => {
    const entry = clients.get(hostId);
    const current = readHosts(storage, true).find((host) => host.hostId === hostId);
    if (!entry || entry.client !== client || !current || !sameCredential(current, entry.host))
      throw new Error('connection-host-changed');
    return { entry, current };
  };
  const storageChanged = (event: StorageEvent) => {
    if (
      event.storageArea !== storage ||
      (event.key !== null && event.key !== REMOTE_HOSTS_STORAGE_KEY)
    )
      return;
    refreshCredentials();
  };

  return {
    start,
    stop,
    attach,
    retireEntry,
    refreshCredentials,
    persistentOwner,
    storageChanged,
    saveHostChange,
    sameCredential,
    releaseCustody,
    revoke,
    persistCredential,
  };
}
