import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import {
  MARKETPLACE_SKILL_ID,
  type MarketplaceSkillAdded,
} from '@botharness/host-protocol/marketplace-skill';
import { parseSkillDocument, readSkillDocumentMetadata } from '../../skills/skill-document.js';

type InstalledSkill = MarketplaceSkillAdded & { revision?: string; ref?: string };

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
        const { source, hash, external, revision, ref } = readSkillDocumentMetadata(text);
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
          ...(external === undefined ? {} : { external }),
        };
      }),
  );
  return found
    .filter((skill) => skill !== undefined)
    .sort((left, right) => left.name.localeCompare(right.name));
}
