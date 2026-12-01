import type { HostColorId } from '@botharness/host-client/ui/design/host-look';
import { assignFolderColorNames } from '@botharness/host-client/ui/design/folder-look';
import type {
  HostSessionRow,
  HostSessionSourceOption,
} from '@botharness/host-protocol/host-sessions';

export type SessionQueryRow = HostSessionRow & { hostId: string; hostName: string };

export function sessionRowTime(row: HostSessionRow): number {
  return row.sortedAt ?? row.lastPromptAt ?? row.updatedAt;
}

export function mergeSessionRows(
  reads: readonly { hostId: string; hostName: string; rows: readonly HostSessionRow[] }[],
): SessionQueryRow[] {
  if (reads.length === 1) {
    const [read] = reads;
    return read!.rows.map((row) => ({ ...row, hostId: read!.hostId, hostName: read!.hostName }));
  }
  return reads
    .flatMap((read) =>
      read.rows.map((row) => ({ ...row, hostId: read.hostId, hostName: read.hostName })),
    )
    .sort(
      (a, b) =>
        sessionRowTime(b) - sessionRowTime(a) ||
        b.updatedAt - a.updatedAt ||
        a.hostId.localeCompare(b.hostId) ||
        a.sessionId.localeCompare(b.sessionId),
    );
}

export function mergeSessionSources(
  lists: readonly (readonly HostSessionSourceOption[])[],
): HostSessionSourceOption[] {
  const byId = new Map<string, HostSessionSourceOption>();
  for (const list of lists)
    for (const item of list) {
      const id = item.kind === 'native' ? 'native' : `bot:${item.botSlug}`;
      if (!byId.has(id)) byId.set(id, item);
    }
  return [...byId.values()].sort((a, b) => {
    if (a.kind === 'native') return b.kind === 'native' ? 0 : -1;
    if (b.kind === 'native') return 1;
    return a.displayName.localeCompare(b.displayName) || a.botSlug.localeCompare(b.botSlug);
  });
}

export function folderColorKey(hostId: string, folderName: string | undefined): string {
  return `${hostId}\u0000${folderName ?? ''}`;
}

export function assignFolderColors(
  entries: readonly { hostId: string; folderName?: string | undefined }[],
): Map<string, HostColorId> {
  const byHost = new Map<string, Set<string>>();
  for (const { hostId, folderName } of entries) {
    if (folderName === undefined || folderName === '') continue;
    const names = byHost.get(hostId) ?? new Set<string>();
    names.add(folderName);
    byHost.set(hostId, names);
  }
  const colors = new Map<string, HostColorId>();
  for (const [hostId, names] of byHost)
    for (const [name, color] of assignFolderColorNames(names))
      colors.set(folderColorKey(hostId, name), color);
  return colors;
}
