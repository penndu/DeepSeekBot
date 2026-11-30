import { pendingRelationshipEnrollmentSchema as pendingEnrollmentSchema } from '../../../../../core/src/devices/relationship-contract.js';
import { automaticEnrollmentChoiceSchema } from '../../../../../core/src/devices/relationship-contract.js';
import { parseSavedHost, type SavedHost } from '@botharness/host-client/hosts';
import {
  readStorage,
  REMOTE_HOSTS_STORAGE_KEY,
  HOST_TAB_STORAGE_KEY,
} from './remote-host-storage.js';
import type { HostStorage } from './remote-host-types.js';

export function readHosts(storage: HostStorage | undefined, strict = false): SavedHost[] {
  try {
    const value: unknown = JSON.parse(
      readStorage(storage, REMOTE_HOSTS_STORAGE_KEY, 'botharness.computers.v1') ?? '[]',
    );
    return Array.isArray(value)
      ? value.flatMap((entry) => {
          const host = parseSavedHost(entry);
          if (!host) return [];
          const parsed = pendingEnrollmentSchema.safeParse(entry);
          if (!parsed.success) return [];
          const pending = parsed.data.relationshipEnrollment;
          return pending ? { ...host, relationshipEnrollment: pending } : host;
        })
      : [];
  } catch {
    if (strict) throw new Error('connection-operation-storage-unavailable');
    return [];
  }
}
export function readPendingEnrollment(host: SavedHost) {
  return pendingEnrollmentSchema.safeParse(host).data?.relationshipEnrollment;
}

export const relationshipEnrollmentPending = (host: SavedHost): boolean =>
  readPendingEnrollment(host) !== undefined;

export function readAutomaticChoices(storage: HostStorage | undefined) {
  try {
    const rows: unknown = JSON.parse(
      readStorage(storage, REMOTE_HOSTS_STORAGE_KEY, 'botharness.computers.v1') ?? '[]',
    );
    return Array.isArray(rows)
      ? rows.flatMap((row) => automaticEnrollmentChoiceSchema.safeParse(row).data ?? [])
      : [];
  } catch {
    return [];
  }
}

type AutomaticChoice = ReturnType<typeof automaticEnrollmentChoiceSchema.parse>;
export const choiceSnapshot = (choice: AutomaticChoice | undefined): string | null =>
  choice ? JSON.stringify(choice) : null;

export function saveHostTab(storage: HostStorage | undefined, tab: string): void {
  try {
    storage?.setItem(HOST_TAB_STORAGE_KEY, tab);
  } catch {}
}
