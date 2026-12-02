import { hostSettingsDrafts } from '../../host-settings-drafts.js';
import { ownGrantRevoked } from '../../connection-management.js';
import { releaseRemoteHostViewers } from '../../remote-host-viewer.js';
import type { RemoteHosts } from '../../remote-hosts.js';
import { cancelHostEnrollment } from './remote-host-relationships.js';
import type { createRemoteHostEntries } from './remote-host-entries.js';
import type { HostEntry, HostStorage } from './remote-host-types.js';

export function createRemoteHostRemoval(options: {
  storage: HostStorage | undefined;
  clients: Map<string, HostEntry>;
  entries: ReturnType<typeof createRemoteHostEntries>;
  requireOwner(): void;
}): Pick<RemoteHosts, 'forgetLocal' | 'remove'> & {
  forget(hostId: string, suppressAutomatic?: boolean): Promise<void>;
} {
  const { storage, clients, entries, requireOwner } = options;
  const { persistCredential, retireEntry, releaseCustody, revoke } = entries;
  const forget = async (hostId: string, suppressAutomatic = false): Promise<void> => {
    const entry = clients.get(hostId);
    if (!entry) return;
    await persistCredential(hostId, entry.host, () => undefined, {
      kind: suppressAutomatic ? 'suppress' : 'preserve',
    });
    retireEntry(entry);
  };
  const removeEntry = async <T>(
    hostId: string,
    release: (entry: HostEntry, alreadyRevoked: boolean) => Promise<T>,
  ): Promise<T | void> => {
    requireOwner();
    const entry = clients.get(hostId);
    if (entry === undefined) return;
    if (hostSettingsDrafts.hasDirty(hostId) && !(await hostSettingsDrafts.prepare(hostId))) return;
    if (clients.get(hostId) !== entry) return;
    if (!storage) throw new Error('storage-unavailable');
    const alreadyRevoked = ownGrantRevoked(entry.client);
    const releasing = releaseRemoteHostViewers(entry.client);
    await forget(hostId, true);
    await releasing;
    return release(entry, alreadyRevoked);
  };
  return {
    forget,
    forgetLocal: (hostId) => removeEntry(hostId, ({ host }) => releaseCustody(host)),
    remove: (hostId) =>
      removeEntry(hostId, async ({ host }, alreadyRevoked) => {
        const outcome = alreadyRevoked ? 'revoked' : await revoke(host);
        if (alreadyRevoked) await releaseCustody(host);
        await cancelHostEnrollment(host);
        return outcome;
      }),
  };
}
