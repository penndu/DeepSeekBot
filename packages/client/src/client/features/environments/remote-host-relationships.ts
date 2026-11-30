import { relationshipListSchema } from '../../../../../core/src/devices/relationship-contract.js';
import {
  enrollRelationshipClient,
  commitRelationshipEnrollment,
  cancelRelationshipEnrollment,
  updateRelationshipClientRoute,
  relationshipClientPublicKey,
} from '../../../../../core/src/devices/relationship-enrollment.js';
import type { HostCarrier } from '@botharness/host-protocol/carrier';
import type { SavedHost } from '@botharness/host-client/hosts';
import { observeResource } from '../../messaging-defaults-live.js';
import { withRemoteHostStorageLock } from '../../remote-host-storage-lock.js';
import { relationshipRequest } from '../../relationships.js';
import { releaseRemoteHostViewers } from '../../remote-host-viewer.js';
import type { RemoteHosts } from '../../remote-hosts.js';
import type { createRemoteHostEntries } from './remote-host-entries.js';
import type { createRemoteHostRemoval } from './remote-host-removal.js';
import {
  choiceSnapshot,
  readHosts,
  readAutomaticChoices,
  readPendingEnrollment,
} from './remote-host-saved.js';
import type { HostEntry, HostPairResult, HostStorage } from './remote-host-types.js';

function committedHost(host: SavedHost & { relationshipEnrollment?: unknown }): SavedHost {
  const { relationshipEnrollment: _pending, ...saved } = host;
  return saved;
}

export function cancelHostEnrollment(host: SavedHost): Promise<void> | undefined {
  const publicKey = relationshipClientPublicKey(host);
  if (!host.relationshipId || !publicKey) return;
  return cancelRelationshipEnrollment({
    relationshipId: host.relationshipId,
    publicKey,
    request: (body) => relationshipRequest(body),
  });
}

export function createRemoteHostRelationships(options: {
  enabled: boolean;
  storage: HostStorage | undefined;
  carrier: HostCarrier;
  clients: Map<string, HostEntry>;
  pairing: Set<string>;
  listeners: ReadonlySet<() => void>;
  entries: ReturnType<typeof createRemoteHostEntries>;
  forget: ReturnType<typeof createRemoteHostRemoval>['forget'];
  selectHost(hostId: string): void;
  publish(): void;
  requireOwner(): void;
}): Pick<RemoteHosts, 'retireRelationship' | 'learnRelationshipRoutes' | 'enrollRelationship'> & {
  start(): void;
  stop(): void;
} {
  const {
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
  } = options;
  const { saveHostChange, attach, sameCredential, revoke, persistCredential, retireEntry } =
    entries;
  let stopRelationships: (() => void) | undefined;
  let relationshipPoll: AbortController | undefined;
  let reconcileAgain = false;
  const reconcileRelationships = async (): Promise<void> => {
    if (relationshipPoll) {
      reconcileAgain = true;
      return;
    }
    if (listeners.size === 0 || ![...clients.values()].some((entry) => entry.host.relationshipId))
      return;
    const abort = new AbortController();
    relationshipPoll = abort;
    try {
      const result = relationshipListSchema.parse(
        await relationshipRequest(undefined, abort.signal),
      );
      if (abort.signal.aborted) return;
      for (const entry of [...clients.values()]) {
        if (clients.get(entry.host.hostId) !== entry) continue;
        if (!entry.host.relationshipId) continue;
        const relationship = result.relationships.find(
          (item) => item.id === entry.host.relationshipId,
        );
        const pending = readPendingEnrollment(entry.host);
        if (pending && relationship?.state === 'active') {
          const state = await commitRelationshipEnrollment({
            relationshipId: entry.host.relationshipId,
            publicKey: pending.publicKey,
            request: (body) => relationshipRequest(body, abort.signal),
          });
          if (abort.signal.aborted || clients.get(entry.host.hostId) !== entry) continue;
          if (state === 'committed') {
            try {
              await saveHostChange(
                entry.host.hostId,
                entry.client,
                committedHost,
                pending.clearAutomaticChoiceOnCommit &&
                  pending.expectedAutomaticChoice !== undefined
                  ? { kind: 'clear', expected: pending.expectedAutomaticChoice }
                  : { kind: 'preserve' },
              );
            } catch (error) {
              if (!(error instanceof Error) || error.message !== 'client-automatic-choice-changed')
                throw error;
              await cancelRelationshipEnrollment({
                relationshipId: entry.host.relationshipId,
                publicKey: pending.publicKey,
                request: (body) => relationshipRequest(body),
              });
              await revoke(entry.host);
              await persistCredential(entry.host.hostId, entry.host, () => undefined);
              if (clients.get(entry.host.hostId) === entry) retireEntry(entry);
              publish();
            }
          }
          if (state === 'cancelled') {
            await revoke(entry.host);
            if (clients.get(entry.host.hostId) !== entry) continue;
            try {
              await persistCredential(entry.host.hostId, entry.host, () => undefined);
            } catch (error) {
              if (!(error instanceof Error) || error.message !== 'connection-host-changed')
                throw error;
              continue;
            }
            if (clients.get(entry.host.hostId) === entry) retireEntry(entry);
          }
        }
        if (relationship?.state !== 'disconnected') continue;
        const releasing = releaseRemoteHostViewers(entry.client);
        await forget(entry.host.hostId);
        await releasing;
      }
    } catch {
    } finally {
      if (relationshipPoll === abort) relationshipPoll = undefined;
      if (reconcileAgain && relationshipPoll === undefined && listeners.size > 0) {
        reconcileAgain = false;
        void reconcileRelationships();
      }
    }
  };

  return {
    start() {
      stopRelationships = observeResource(
        'relationships',
        () => void reconcileRelationships(),
        2000,
      );
      void reconcileRelationships();
    },
    stop() {
      stopRelationships?.();
      stopRelationships = undefined;
      relationshipPoll?.abort();
    },
    async retireRelationship(relationshipId) {
      requireOwner();
      for (const entry of [...clients.values()]) {
        if (clients.get(entry.host.hostId) !== entry) continue;
        if (entry.host.relationshipId !== relationshipId) continue;
        const releasing = releaseRemoteHostViewers(entry.client);
        await forget(entry.host.hostId);
        await releasing;
      }
    },
    async learnRelationshipRoutes(peer, privateRelay, intent) {
      requireOwner();
      const entry = clients.get(peer.id);
      if (!entry || peer.routes.length === 0) return;
      if (entry.host.encryption?.hostKey !== peer.publicKey) throw new Error('host-key-mismatch');
      await saveHostChange(peer.id, entry.client, (current) => {
        if (intent === 'merge-existing' && current.encryption?.privateRelay) return current;
        const learned =
          intent === 'merge-existing'
            ? { ...peer, routes: [...new Set([...peer.routes, ...current.routes])] }
            : peer;
        if (intent === 'merge-existing' && learned.routes.length > 8)
          throw new Error('relationship-route-limit');
        const updated = updateRelationshipClientRoute({
          host: current,
          peer: learned,
          ...(privateRelay ? { privateRelay } : {}),
        });
        if (!updated.ok) throw new Error(updated.code);
        const pending = readPendingEnrollment(current);
        return pending ? { ...updated.host, relationshipEnrollment: pending } : updated.host;
      }).catch((error) => {
        if (
          !privateRelay &&
          error instanceof Error &&
          error.message === 'relationship-route-admission-required'
        )
          return;
        throw error;
      });
      entry.client.updateRoutes?.(entry.host.routes, entry.host.encryption);
      entry.client.retryNow('manual_retry', { preserveConnected: true });
    },
    async enrollRelationship(relationship, name, signal, background) {
      if (!enabled) return { ok: false, code: 'owner-required' };
      const target = relationship.peer.id;
      const automaticSuppressed = () =>
        readAutomaticChoices(storage).some(
          (choice) =>
            choice.hostId === target &&
            (choice.publicKey === null || choice.publicKey === relationship.peer.publicKey),
        );
      const enroll = async (): Promise<HostPairResult> => {
        if (signal?.aborted) return { ok: false, code: 'cancelled' };
        if (background && automaticSuppressed())
          return { ok: false, code: 'client-automatic-enrollment-suppressed' };
        if (clients.has(target)) return { ok: false, code: 'already-paired' };
        const saved = readHosts(storage).find((host) => host.hostId === target);
        if (saved) {
          if (saved.encryption?.hostKey !== relationship.peer.publicKey)
            return { ok: false, code: 'host-key-changed' };
          attach(saved);
          publish();
          return { ok: true, host: saved };
        }
        if (pairing.has(target)) return { ok: false, code: 'pairing-in-progress' };
        const priorChoice = readAutomaticChoices(storage).find(
          (choice) => choice.hostId === target,
        );
        pairing.add(target);
        try {
          const result = await enrollRelationshipClient({
            relationshipId: relationship.id,
            expectedPeer: relationship.peer,
            name,
            carrier,
            request: (body) => relationshipRequest(body, signal),
            cleanupRequest: (body) => relationshipRequest(body),
            ...(signal ? { signal } : {}),
            ...(background ? { accountGeneration: background.accountGeneration } : {}),
          });
          if (!result.ok) return result;
          const tentativeHost = background
            ? result.host
            : {
                ...result.host,
                relationshipEnrollment: {
                  ...result.host.relationshipEnrollment,
                  clearAutomaticChoiceOnCommit: true as const,
                  expectedAutomaticChoice: choiceSnapshot(priorChoice),
                },
              };
          const preserveCommittedOnAbort = () =>
            signal?.reason === 'owner-disposed' || signal?.reason === 'account-changed';
          const cancelIssued = async (
            code: 'cancelled' | 'storage-failure' | 'already-paired',
          ): Promise<HostPairResult> => {
            await cancelRelationshipEnrollment({
              relationshipId: relationship.id,
              publicKey: result.enrollmentPublicKey,
              request: (body) => relationshipRequest(body),
            });
            await revoke(result.host);
            try {
              await persistCredential(
                target,
                result.host,
                () => undefined,
                priorChoice ? { kind: 'restore', choice: priorChoice } : { kind: 'preserve' },
              );
            } catch {}
            return { ok: false, code };
          };
          if (signal?.aborted || clients.has(result.host.hostId)) {
            return cancelIssued(signal?.aborted ? 'cancelled' : 'already-paired');
          }
          try {
            if (!storage) throw new Error('storage-unavailable');
            await persistCredential(target, undefined, () => {
              if (signal?.aborted || (background && automaticSuppressed()))
                throw new Error('enrollment-cancelled');
              return tentativeHost;
            });
          } catch {
            return cancelIssued(signal?.aborted ? 'cancelled' : 'storage-failure');
          }
          if (signal?.aborted) return cancelIssued('cancelled');
          const confirmation = await commitRelationshipEnrollment({
            relationshipId: relationship.id,
            publicKey: result.enrollmentPublicKey,
            request: (body) => relationshipRequest(body),
          });
          if (confirmation === 'cancelled') {
            return cancelIssued('cancelled');
          }
          if (background && automaticSuppressed())
            return { ok: false, code: 'client-automatic-enrollment-suppressed' };
          if (signal?.aborted)
            return preserveCommittedOnAbort()
              ? { ok: false, code: 'cancelled' }
              : cancelIssued('cancelled');
          if (confirmation === 'committed') {
            try {
              await persistCredential(
                target,
                result.host,
                (current) => {
                  if (signal?.aborted || (background && automaticSuppressed()))
                    throw new Error('enrollment-cancelled');
                  return current ? committedHost(current) : undefined;
                },
                background
                  ? { kind: 'preserve' }
                  : { kind: 'clear', expected: choiceSnapshot(priorChoice) },
              );
            } catch (error) {
              if (error instanceof Error && error.message === 'client-automatic-choice-changed')
                return cancelIssued('cancelled');
            }
          }
          if (signal?.aborted)
            return preserveCommittedOnAbort()
              ? { ok: false, code: 'cancelled' }
              : cancelIssued('cancelled');
          if (background && automaticSuppressed())
            return { ok: false, code: 'client-automatic-enrollment-suppressed' };
          const savedNow = readHosts(storage).find((item) => item.hostId === target);
          if (!savedNow || !sameCredential(savedNow, result.host))
            return automaticSuppressed()
              ? { ok: false, code: 'cancelled' }
              : cancelIssued('cancelled');
          const existing = clients.get(target);
          if (existing && !sameCredential(existing.host, savedNow))
            return cancelIssued('cancelled');
          if (!existing) attach(savedNow);
          if (!background) selectHost(result.host.hostId);
          publish();
          return result;
        } finally {
          pairing.delete(target);
        }
      };
      if (!background) return enroll();
      if (!storage) return { ok: false, code: 'storage-failure' };
      try {
        return await withRemoteHostStorageLock({
          storage,
          name: `enroll:${target}`,
          run: enroll,
          ...(signal ? { signal } : {}),
        });
      } catch (error) {
        return {
          ok: false,
          code: signal?.aborted
            ? 'cancelled'
            : error instanceof Error && error.message === 'client-storage-lock-unavailable'
              ? 'client-lock-unavailable'
              : 'storage-failure',
        };
      }
    },
  };
}
