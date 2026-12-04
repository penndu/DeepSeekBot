import { lstatSync } from 'node:fs';
import { join } from 'node:path';
import { collectAttachmentReferences } from '../attachments/backup.js';
import { MEDIA_DIRECTORY } from '../attachments/media-versions.js';
import type { AttachmentStore } from '../attachments/store.js';
import { attachOperationalModule, type OperationalDatabaseOwner } from '../database/owner.js';
import { ProfileBackupError, treeFiles } from './files.js';

export function profileAttachmentFiles(
  database: OperationalDatabaseOwner,
  store: AttachmentStore,
  soulReferences: readonly string[],
): { path: string; local: string }[] {
  const required = new Set(soulReferences);
  const candidates = attachOperationalModule(database, 'attachments').read((db) =>
    collectAttachmentReferences(db, required),
  );
  const result: { path: string; local: string }[] = [];
  for (const id of new Set([...required, ...candidates])) {
    try {
      if (id.startsWith('file:')) {
        const root = join(store.rootDir, 'files', id.slice(5));
        if (!required.has(id) && !lstatSync(root, { throwIfNoEntry: false })) continue;
        store.fileTarget(id);
        result.push(
          ...treeFiles(root)
            .filter((file) => !file.local.startsWith(MEDIA_DIRECTORY + '/'))
            .map((file) => ({
              path: file.path,
              local: 'attachments/files/' + id.slice(5) + '/' + file.local,
            })),
        );
      } else {
        const hex = id.slice(7);
        const path = join(store.rootDir, 'objects', hex.slice(0, 2), hex);
        if (!required.has(id) && !lstatSync(path, { throwIfNoEntry: false })) continue;
        result.push({ path, local: 'attachments/objects/' + hex.slice(0, 2) + '/' + hex });
      }
    } catch (cause) {
      throw new ProfileBackupError(
        'required-file-missing',
        'A referenced attachment is unavailable',
        { cause },
      );
    }
  }
  return result;
}
