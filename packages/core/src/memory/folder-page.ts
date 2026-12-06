import { readdirSync, type Dirent } from 'node:fs';
import { join } from 'node:path';
import { MemoryPathError, resolveMemoryPath, toMemoryRelativePath } from './jail.js';

export type MemoryFolderEntry =
  | { kind: 'folder'; name: string; path: string; count: number }
  | { kind: 'file'; name: string; path: string };

export interface MemoryFolderPage {
  folder: string;
  entries: MemoryFolderEntry[];
  total: number;
  nextCursor?: string;
}

export const MEMORY_FOLDER_PAGE_DEFAULT = 120;
export const MEMORY_FOLDER_PAGE_MAX = 500;

type Kind = MemoryFolderEntry['kind'];
interface Child {
  kind: Kind;
  name: string;
}

function children(directory: string, atRoot: boolean): Child[] {
  let entries: Dirent[];
  try {
    entries = readdirSync(directory, { withFileTypes: true });
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ENOENT' || code === 'ENOTDIR')
      throw new MemoryPathError(`memory folder does not exist: ${directory}`);
    throw error;
  }
  const result: Child[] = [];
  for (const entry of entries) {
    if (atRoot && entry.name === '.git') continue;
    if (entry.isDirectory()) result.push({ kind: 'folder', name: entry.name });
    else if (entry.isFile() || entry.isSymbolicLink())
      result.push({ kind: 'file', name: entry.name });
  }
  return result;
}

function compare(a: Child, b: Child): number {
  if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;
  return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
}

export function encodeFolderCursor(child: Child): string {
  return Buffer.from(`${child.kind === 'folder' ? 'd' : 'f'}/${child.name}`, 'utf8').toString(
    'base64url',
  );
}

function decodeFolderCursor(cursor: string): Child {
  const text = Buffer.from(cursor, 'base64url').toString('utf8');
  const kind = text.startsWith('d/') ? 'folder' : text.startsWith('f/') ? 'file' : undefined;
  const name = text.slice(2);
  if (kind === undefined || name === '' || name.includes('/'))
    throw new MemoryPathError('memory folder cursor is malformed');
  return { kind, name };
}

export function readMemoryFolderPage(
  root: string,
  input: { folder?: string; cursor?: string; limit?: number },
): MemoryFolderPage {
  const folder =
    input.folder === undefined || input.folder.replaceAll('/', '').trim() === ''
      ? ''
      : toMemoryRelativePath(input.folder);
  const directory = folder === '' ? root : resolveMemoryPath(root, folder);
  const limit = Math.max(
    1,
    Math.min(MEMORY_FOLDER_PAGE_MAX, input.limit ?? MEMORY_FOLDER_PAGE_DEFAULT),
  );
  const all = children(directory, folder === '').sort(compare);
  let start = 0;
  if (input.cursor !== undefined) {
    const after = decodeFolderCursor(input.cursor);
    start = all.findIndex((child) => compare(child, after) > 0);
    if (start === -1) start = all.length;
  }
  const page = all.slice(start, start + limit);
  const prefix = folder === '' ? '' : `${folder}/`;
  const entries = page.map((child): MemoryFolderEntry => {
    const path = `${prefix}${child.name}`;
    if (child.kind === 'file') return { kind: 'file', name: child.name, path };
    let count = 0;
    try {
      count = children(join(directory, child.name), false).length;
    } catch {
      count = 0;
    }
    return { kind: 'folder', name: child.name, path, count };
  });
  const last = page.at(-1);
  return {
    folder,
    entries,
    total: all.length,
    ...(last !== undefined && start + limit < all.length
      ? { nextCursor: encodeFolderCursor(last) }
      : {}),
  };
}
