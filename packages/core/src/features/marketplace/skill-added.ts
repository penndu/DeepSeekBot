import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { atomicWriteFile } from '../../fs/atomic-write.js';
import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import {
  MARKETPLACE_SKILL_ID,
  type MarketplaceSkillAdded,
} from '@botharness/host-protocol/marketplace-skill';
import {
  parseSkillDocument,
  readSkillDocumentMetadata,
  withSkillDocumentMetadata,
} from '../../skills/skill-document.js';

type InstalledSkill = MarketplaceSkillAdded & {
  revision?: string;
  ref?: string;
  folder?: string;
  tree?: string;
};

export async function addedMarketplaceSkills(
  skillsDir: string,
  target: MarketplaceSkillAdded['target'],
): Promise<InstalledSkill[]> {
  const folders = await readdir(skillsDir, { withFileTypes: true }).catch(() => []);
  const found = await Promise.all(
    folders
      .filter((folder) => folder.isDirectory() && !folder.name.startsWith('.'))
      .map(async (folder): Promise<InstalledSkill | undefined> => {
        const text = await readFile(join(skillsDir, folder.name, 'SKILL.md'), 'utf8').catch(
          () => undefined,
        );
        if (text === undefined) return undefined;
        const {
          source,
          hash,
          external,
          revision,
          ref,
          folder: sourceFolder,
          tree,
        } = readSkillDocumentMetadata(text);
        let document: ReturnType<typeof parseSkillDocument>;
        try {
          document = parseSkillDocument(text);
        } catch {
          return undefined;
        }
        if (source === undefined || !MARKETPLACE_SKILL_ID.test(source) || document === undefined)
          return undefined;
        return {
          id: source,
          name: document.name,
          description: document.description,
          target,
          hash: hash ?? '',
          ...(revision === undefined ? {} : { revision }),
          ...(ref === undefined ? {} : { ref }),
          ...(sourceFolder === undefined ? {} : { folder: sourceFolder }),
          ...(tree === undefined ? {} : { tree }),
          ...(external === undefined ? {} : { external }),
        };
      }),
  );
  return found
    .filter((skill) => skill !== undefined)
    .sort((left, right) => left.name.localeCompare(right.name));
}

export function backfillSkillRevision(
  root: string,
  copy: InstalledSkill,
  revision: Record<string, string>,
): void {
  const file = join(root, 'SKILL.md');
  if (realpathSync(root) !== resolve(root)) return;
  const stat = lstatSync(file);
  if (!stat.isFile()) return;
  const text = readFileSync(file, 'utf8');
  const metadata = readSkillDocumentMetadata(text);
  if (
    metadata.source !== copy.id ||
    metadata.hash !== copy.hash ||
    metadata.external !== copy.external
  )
    return;
  if (Object.entries(revision).every(([key, value]) => metadata[key] === value)) return;
  atomicWriteFile(
    file,
    withSkillDocumentMetadata(text, { ...metadata, ...revision }),
    stat.mode & 0o777,
  );
}
