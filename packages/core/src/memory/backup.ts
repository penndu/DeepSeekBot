import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PersonaBotRegistry } from '../bots/registry.js';
import type { PersonaBotDeletions } from '../bots/deletion.js';

export function memoryAttachmentReferences(
  registry: PersonaBotRegistry,
  deletions: PersonaBotDeletions,
): Set<string> {
  const references = new Set<string>();
  const roots = new Set<string>();
  for (const bot of registry.listHistorical()) {
    const deletion = deletions.get(bot.slug);
    if (deletion?.memory === 'erased') continue;
    roots.add(deletion?.memoryDir ?? bot.memoryDir ?? join(registry.rootDir, bot.slug, 'memory'));
  }
  const walk = (dir: string): void => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch (error) {
      if (missing(error)) return;
      throw error;
    }
    for (const entry of entries) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== '.git') walk(path);
      } else if (entry.isFile() && /\.(md|json|txt)$/iu.test(entry.name)) {
        let text;
        try {
          text = readFileSync(path, 'utf8');
        } catch (error) {
          if (missing(error)) continue;
          throw error;
        }
        for (const match of text.matchAll(/sha256:[0-9a-f]{64}/gu)) references.add(match[0]);
      }
    }
  };
  for (const root of roots) walk(root);
  return references;
}

function missing(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException | undefined)?.code;
  return code === 'ENOENT' || code === 'ENOTDIR';
}
