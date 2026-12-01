import { answer, optional, record, text, type HostCall } from './host-answer';

export const PRIVATE_FOLDER_CLASHES = [
  'private-folder-overlap',
  'private-folder-granted',
  'private-folder-session-root',
  'private-folder-tool',
  'private-folder-host-data',
  'private-folder-system',
  'private-folder-node',
] as const;
export type PrivateFolderClashCode = (typeof PRIVATE_FOLDER_CLASHES)[number];

export interface PrivateFolderClash {
  readonly code: PrivateFolderClashCode;
  readonly path?: string | undefined;
  readonly botSlug?: string | undefined;
}

export interface PrivateFolder {
  readonly path: string;
  readonly realPath: string;
  readonly conflict?: { code: string; message: string; details?: unknown } | undefined;
}

export interface PrivateFolders {
  readonly folders: readonly PrivateFolder[];
  readonly isolation: 'linux-member-shell' | 'not-isolated';
}

function isFolder(value: unknown): value is PrivateFolder {
  const row = record(value);
  return (
    row !== undefined &&
    text(row['path']) &&
    text(row['realPath']) &&
    optional(row['conflict'], (conflict) => {
      const clash = record(conflict);
      return text(clash?.['code']) && text(clash['message']);
    })
  );
}

function isPrivateFolders(value: unknown): value is PrivateFolders {
  const row = record(value);
  return (
    row !== undefined &&
    Array.isArray(row['folders']) &&
    row['folders'].every(isFolder) &&
    (row['isolation'] === 'linux-member-shell' || row['isolation'] === 'not-isolated')
  );
}

export async function readPrivateFolders(host: HostCall): Promise<PrivateFolders> {
  return answer(await host.call('privateFoldersList', {}), isPrivateFolders, 'privateFoldersList');
}

export async function addPrivateFolder(host: HostCall, path: string): Promise<void> {
  answer(await host.call('privateFolderAdd', { path }), isPrivateFolders, 'privateFolderAdd');
}

export async function removePrivateFolder(host: HostCall, path: string): Promise<void> {
  answer(await host.call('privateFolderRemove', { path }), isPrivateFolders, 'privateFolderRemove');
}

export function privateFolderClash(value: unknown): PrivateFolderClash | undefined {
  const row = record(value);
  const code = PRIVATE_FOLDER_CLASHES.find((known) => known === row?.['code']);
  if (code === undefined) return undefined;
  const details = record(row?.['details']);
  const path = details?.['path'];
  const botSlug = details?.['botSlug'];
  return {
    code,
    ...(text(path) && path !== '' ? { path } : {}),
    ...(text(botSlug) && botSlug !== '' ? { botSlug } : {}),
  };
}

export function privateFolderRefused(error: unknown): boolean {
  const code = record(error)?.['code'];
  return code === 'private-folder-owner-required' || code === 'private-folder-approval-required';
}
