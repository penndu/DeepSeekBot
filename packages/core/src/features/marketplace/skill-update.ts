import { createHash } from 'node:crypto';
import { lstat, readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

import { MAX_SKILL_BYTES, MAX_SKILL_FILES } from '../../../../market/src/skill-scan.js';
import { withSkillDocumentMetadata } from '../../skills/skill-document.js';
import { uploadFileKind } from '../../../../market/src/upload-files.js';
import {
  safeSkillPath,
  SkillStageError,
  type StagedSkill,
} from '../../marketplace/skill-install.js';

export async function diffSkillCopy(root: string, staged: StagedSkill) {
  const before = new Map<string, Buffer>();
  let total = 0;
  let count = 0;
  const walk = async (directory: string, prefix: string) => {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      count++;
      if (count > MAX_SKILL_FILES * 2) throw new SkillStageError('skill-too-large');
      const path = prefix + entry.name;
      const full = join(directory, entry.name);
      if (!safeSkillPath(path)) throw new SkillStageError('unsafe-skill-path');
      if (entry.isDirectory()) {
        await walk(full, path + '/');
      } else if (entry.isFile()) {
        total += (await lstat(full)).size;
        if (total > MAX_SKILL_BYTES * 2) throw new SkillStageError('skill-too-large');
        before.set(path, await readFile(full));
      } else {
        throw new SkillStageError('unsafe-skill-path');
      }
    }
  };
  if (!(await lstat(root)).isDirectory()) throw new SkillStageError('unsafe-skill-path');
  await walk(root, '');
  const files: {
    path: string;
    kind: 'added' | 'removed' | 'changed';
    before?: string;
    after?: string;
  }[] = [];
  for (const path of [...new Set([...before.keys(), ...staged.files.keys()])].sort()) {
    const clean = (bytes: Uint8Array | undefined) =>
      bytes === undefined || path !== 'SKILL.md'
        ? bytes
        : Buffer.from(withSkillDocumentMetadata(Buffer.from(bytes).toString('utf8'), {}));
    const previous = clean(before.get(path));
    const next = clean(staged.files.get(path));
    if (previous !== undefined && next !== undefined && Buffer.from(previous).equals(next))
      continue;
    const kind = uploadFileKind(path);
    const text = kind === 'text' || kind === 'script';
    files.push({
      path,
      kind: previous === undefined ? 'added' : next === undefined ? 'removed' : 'changed',
      ...(text && previous !== undefined ? { before: new TextDecoder().decode(previous) } : {}),
      ...(text && next !== undefined ? { after: new TextDecoder().decode(next) } : {}),
    });
  }
  const fingerprint = createHash('sha256');
  for (const [path, bytes] of [...before].sort(([left], [right]) => left.localeCompare(right))) {
    fingerprint.update(`${path}\0${bytes.length}\0`);
    fingerprint.update(bytes);
  }
  return { files, fingerprint: fingerprint.digest('hex') };
}
