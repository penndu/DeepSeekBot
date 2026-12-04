import { Directory, File, Paths } from 'expo-file-system';
import type { DraftFiles, SavedFile } from './composer-drafts';
import type { PickedFile } from './pick-files';

const root = () => new Directory(Paths.document, 'deepseekbot-draft-files');
const kept = new Map<string, SavedFile>();
const copying = new Set<string>();
let count = 0;
let restored = 0;

const storedIn = (uri: string): string | undefined => {
  const prefix = root().uri.replace(/\/?$/u, '/');
  return uri.startsWith(prefix) ? decodeURIComponent(uri.slice(prefix.length)) : undefined;
};

const existing = (uri: string): boolean => {
  if (!uri.startsWith('file:')) return true;
  try {
    return new File(uri).exists;
  } catch {
    return false;
  }
};

function copyIntoDrafts(file: PickedFile): string | undefined {
  count += 1;
  const stored = `${Date.now()}-${count}-${file.name.replace(/[^\p{L}\p{N}._-]/gu, '_')}`;
  try {
    const directory = root();
    directory.create({ intermediates: true, idempotent: true });
    const target = new File(directory, stored);
    copying.add(stored);
    void new File(file.uri)
      .copy(target)
      .catch(() => undefined)
      .finally(() => copying.delete(stored));
    return stored;
  } catch {
    copying.delete(stored);
    return undefined;
  }
}

export const draftFiles: DraftFiles = {
  keep(file) {
    if (file.uri.startsWith('data:')) return undefined;
    const known = kept.get(file.uri);
    if (known !== undefined) return known;
    const stored = storedIn(file.uri) ?? copyIntoDrafts(file);
    const saved: SavedFile = {
      kind: file.kind,
      uri: file.uri,
      name: file.name,
      ...(stored === undefined ? {} : { stored }),
    };
    kept.set(file.uri, saved);
    return saved;
  },
  restore(saved) {
    const durable = saved.stored === undefined ? undefined : new File(root(), saved.stored).uri;
    const uri =
      durable !== undefined && existing(durable)
        ? durable
        : existing(saved.uri)
          ? saved.uri
          : undefined;
    if (uri === undefined) return undefined;
    restored += 1;
    return {
      id: `draft-${restored}`,
      kind: saved.kind,
      name: saved.name,
      uri,
      read: async () => (await fetch(uri)).blob(),
    };
  },
  sweep(stored) {
    try {
      const directory = root();
      if (!directory.exists) return;
      for (const entry of directory.list())
        if (entry instanceof File && !stored.has(entry.name) && !copying.has(entry.name))
          entry.delete();
    } catch {}
  },
};
