import { createHostFolder } from '@botharness/host-client/bot-settings';
import { CREATE_FOLDER_PERMISSION } from '@botharness/host-client/new-folder';
import { readTeamMode } from '@botharness/host-client/people';
import type { SettingsViewer } from '@botharness/host-client/shared/settings-catalog';
import { useMemo, useSyncExternalStore } from 'react';
import type { HostCall } from '@botharness/host-client/host-answer';
import type { HostClient } from '@botharness/host-client/client';

const BOT_CREATION = ['bots.createPrivate', 'bots.createPublic'];

export type MemberEngines = 'owner' | 'allowed' | 'blocked';

type CreationPermissions = { bots: boolean; channels: boolean; people: boolean; folders: boolean };

const creation = new WeakMap<HostCall, CreationPermissions>();
const members = new WeakSet<HostClient>();
const enginePolicies = new WeakMap<HostCall, MemberEngines>();
const settingsViewers = new WeakMap<HostCall, SettingsViewer>();
const reads = new WeakMap<HostCall, number>();
const watched = new WeakSet<HostClient>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function markMemberClient(client: HostClient): void {
  members.add(client);
}

export const MEMBER_ACCESS_FOLLOW_MS = 5_000;

export function followMemberAccess(
  client: HostClient,
  everyMs = MEMBER_ACCESS_FOLLOW_MS,
): () => void {
  if (!members.has(client)) return () => undefined;
  const timer = setInterval(
    () => void refreshMemberPermissions(client).catch(() => undefined),
    everyMs,
  );
  return () => clearInterval(timer);
}

export function watchViewerAccess(client: HostClient): void {
  if (watched.has(client) || client.onResource === undefined) return;
  watched.add(client);
  client.onResource((resource) => {
    if (resource === undefined || resource === 'viewer-access')
      void refreshMemberPermissions(client).catch(() => undefined);
  });
}

function sameViewer(left: SettingsViewer | undefined, right: SettingsViewer): boolean {
  return (
    left?.member === right.member &&
    left.team?.permissions.join('\n') === right.team?.permissions.join('\n')
  );
}

export async function refreshMemberPermissions(client: HostCall): Promise<void> {
  const read = (reads.get(client) ?? 0) + 1;
  reads.set(client, read);
  const mode = await readTeamMode(client);
  if (reads.get(client) !== read) return;
  const {
    enabled,
    memberEnginePolicy,
    viewer: { permissions, owner },
  } = mode;
  const next = {
    bots: owner || BOT_CREATION.some((permission) => permissions.includes(permission)),
    channels: owner || permissions.includes('channels.create'),
    people: enabled && (owner || permissions.includes('dm.humans')),
    folders: owner || permissions.includes(CREATE_FOLDER_PERMISSION),
  };
  const engines = owner ? 'owner' : memberEnginePolicy?.blocked === true ? 'blocked' : 'allowed';
  const enginesChanged = enginePolicies.get(client) !== engines;
  enginePolicies.set(client, engines);
  const viewer: SettingsViewer = { member: !owner, team: { permissions: [...permissions] } };
  const viewerChanged = !sameViewer(settingsViewers.get(client), viewer);
  if (viewerChanged) settingsViewers.set(client, viewer);
  const previous = creation.get(client);
  if (
    !enginesChanged &&
    !viewerChanged &&
    previous?.bots === next.bots &&
    previous.channels === next.channels &&
    previous.people === next.people &&
    previous.folders === next.folders
  )
    return;
  creation.set(client, next);
  for (const listener of listeners) listener();
}

export function useMemberCreationPermissions(client: HostClient | undefined) {
  return useSyncExternalStore(subscribe, () => (client ? creation.get(client) : undefined));
}

export function useMemberEngines(client: HostCall | undefined): MemberEngines | undefined {
  return useSyncExternalStore(subscribe, () =>
    client === undefined ? undefined : enginePolicies.get(client),
  );
}

export function settingsViewerOf(client: HostCall | undefined): SettingsViewer | undefined {
  return client === undefined ? undefined : settingsViewers.get(client);
}

export function useSettingsViewer(client: HostCall | undefined): SettingsViewer | undefined {
  return useSyncExternalStore(subscribe, () => settingsViewerOf(client));
}

export function useCreateFolder(client: HostClient | undefined) {
  const permissions = useMemberCreationPermissions(client);
  const allowed = client !== undefined && (!members.has(client) || permissions?.folders === true);
  return useMemo(
    () =>
      client === undefined || !allowed
        ? undefined
        : (parent: string, name: string) => createHostFolder(client, { parent, name }),
    [client, allowed],
  );
}
