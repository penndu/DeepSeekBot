import {
  cancelRelationshipEnrollment,
  relationshipClientPublicKey,
} from '../../../../../core/src/devices/relationship-enrollment.js';
import { hostSettingsDrafts } from '../../host-settings-drafts.js';
import { relationshipRequest } from '../../relationships.js';
import { releaseRemoteHostViewers } from '../../remote-host-viewer.js';
import type { RemoteHosts } from '../../remote-hosts.js';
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
  return {
    forget,
    async forgetLocal(hostId) {
      requireOwner();
      const entry = clients.get(hostId);
      if (entry === undefined) return;
      if (hostSettingsDrafts.hasDirty(hostId) && !(await hostSettingsDrafts.prepare(hostId)))
        return;
      if (clients.get(hostId) !== entry) return;
      if (!storage) throw new Error('storage-unavailable');
      const releasing = releaseRemoteHostViewers(entry.client);
      await forget(hostId, true);
      await releasing;
      await releaseCustody(entry.host);
    },
    async remove(hostId) {
      requireOwner();
      const entry = clients.get(hostId);
      if (entry === undefined) return;
      if (hostSettingsDrafts.hasDirty(hostId) && !(await hostSettingsDrafts.prepare(hostId)))
        return;
      if (clients.get(hostId) !== entry) return;
      const releasing = releaseRemoteHostViewers(entry.client);
      await forget(hostId, true);
      await releasing;
      await revoke(entry.host);
      const publicKey = relationshipClientPublicKey(entry.host);
      if (entry.host.relationshipId && publicKey)
        await cancelRelationshipEnrollment({
          relationshipId: entry.host.relationshipId,
          publicKey,
          request: (body) => relationshipRequest(body),
        });
    },
  };
}
