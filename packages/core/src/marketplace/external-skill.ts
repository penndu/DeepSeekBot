import { createHash } from 'node:crypto';

import { type MarketplaceSkill } from '@botharness/host-protocol/marketplace-skill';
import { readBoundedJson } from '../../../market/src/bounded-json.js';
import {
  MAX_SKILL_BYTES,
  MAX_SKILL_FILES,
  parseSkillFrontmatter,
} from '../../../market/src/skill-scan.js';
import { safeSkillPath, SkillStageError } from './skill-install.js';

const component = /^[\w.-]{1,128}$/u;
const shaPattern = /^[0-9a-f]{40}$/u;

export function externalSkillReference(input: string) {
  const match = /^(?:https:\/\/(github\.com|(?:www\.)?skills\.sh)\/)?([^?#]+)$/u.exec(input);
  if (match?.[2] === undefined || input.length > 400) return undefined;
  let parts: string[];
  try {
    parts = match[2].replace(/\/$/u, '').split('/').map(decodeURIComponent);
  } catch {
    return undefined;
  }
  if (!parts.every((part) => component.test(part) && safeSkillPath(part))) return undefined;
  const [owner, repo, slug, ref, ...directory] = parts;
  if (!owner || !repo || !slug) return undefined;
  if (match[1] === 'github.com')
    return slug === 'tree' && ref !== undefined
      ? {
          owner,
          repo,
          ref,
          folder: directory.join('/'),
          url: `https://github.com/${parts.join('/')}`,
        }
      : undefined;
  if (parts.length !== 3) return undefined;
  return { owner, repo, slug, url: `https://skills.sh/${owner}/${repo}/${slug}` };
}

const fail = (code: string) => {
  throw new SkillStageError(code);
};

export async function fetchExternalSkill(
  source: NonNullable<ReturnType<typeof externalSkillReference>>,
  send: typeof fetch = fetch,
): Promise<{ skill: MarketplaceSkill; files: Map<string, Uint8Array> }> {
  const { owner, repo } = source;
  const api = `https://api.github.com/repos/${owner}/${repo}`;
  const signal = AbortSignal.timeout(20_000);
  const get = async (path: string, limit: number) => {
    const response = await send(`${api}/${path}`, {
      headers: { accept: 'application/vnd.github+json' },
      redirect: 'error',
      signal,
    });
    if (!response.ok) return fail('source-unavailable');
    const result = await readBoundedJson(response, limit);
    if (result.kind !== 'body')
      return fail(result.kind === 'oversize' ? 'skill-too-large' : 'source-unavailable');
    return result.body;
  };
  try {
    const commit = await get(`commits/${source.ref ?? 'HEAD'}`, 1024 * 1024);
    const sha = commit.sha;
    if (typeof sha !== 'string' || !shaPattern.test(sha)) return fail('source-unavailable');
    const tree = await get(`git/trees/${sha}?recursive=1`, 2 * 1024 * 1024);
    if (tree.truncated !== false || !Array.isArray(tree.tree)) return fail('skill-too-large');
    let folder = source.folder;
    if (folder === undefined) {
      const candidates = tree.tree.filter(
        (item) =>
          item?.type === 'blob' &&
          typeof item.path === 'string' &&
          (item.path === 'SKILL.md' ||
            item.path === `${source.slug}/SKILL.md` ||
            item.path.endsWith(`/${source.slug}/SKILL.md`)),
      );
      const named = candidates.filter((item) => item.path !== 'SKILL.md');
      const selected = named.length > 0 ? named : candidates;
      if (selected.length !== 1) return fail('skill-folder-ambiguous');
      folder = selected[0].path.slice(0, -'SKILL.md'.length).replace(/\/$/u, '');
    }
    if (typeof folder !== 'string' || (folder !== '' && !safeSkillPath(folder)))
      return fail('unsafe-skill-path');
    const prefix = folder === '' ? '' : `${folder}/`;
    const entries = new Map<string, { sha: string; size: number }>();
    let total = 0;
    for (const item of tree.tree) {
      if (typeof item?.path !== 'string' || !item.path.startsWith(prefix)) continue;
      const path = item.path.slice(prefix.length);
      if (!safeSkillPath(path)) return fail('unsafe-skill-path');
      if (item.type === 'tree' && item.mode === '040000') continue;
      if (
        item.type !== 'blob' ||
        !['100644', '100755'].includes(item.mode) ||
        typeof item.sha !== 'string' ||
        !shaPattern.test(item.sha) ||
        entries.has(path)
      )
        return fail('unsafe-skill-path');
      if (!Number.isSafeInteger(item.size) || item.size < 0) return fail('source-unavailable');
      total += item.size;
      if (total > MAX_SKILL_BYTES || entries.size >= MAX_SKILL_FILES)
        return fail('skill-too-large');
      entries.set(path, { sha: item.sha, size: item.size });
    }
    if (!entries.has('SKILL.md')) return fail('skill-md-missing');
    const files = new Map<string, Uint8Array>();
    for (const [path, entry] of entries) {
      const blob = await get(`git/blobs/${entry.sha}`, entry.size * 2 + 1024);
      if (blob.encoding !== 'base64' || typeof blob.content !== 'string')
        return fail('source-unavailable');
      const bytes = Buffer.from(blob.content, 'base64');
      if (bytes.length !== entry.size) return fail('source-unavailable');
      files.set(path, bytes);
    }
    const document = parseSkillFrontmatter(new TextDecoder().decode(files.get('SKILL.md')));
    if (document === undefined) return fail('invalid-skill-md');
    return {
      files,
      skill: {
        id: createHash('sha256').update(source.url).digest('hex').slice(0, 24),
        name: document.name,
        description: document.description,
        owner,
        repo,
        fullName: `${owner}/${repo}`,
        path: folder,
        htmlUrl: source.url,
        commitSha: sha,
        stars: 0,
        installs: 0,
        scripts: [],
        scan: 'clean',
        findings: [],
        fileCount: entries.size,
        size: total,
        official: false,
        pushedAt: '',
      },
    };
  } catch (error) {
    if (error instanceof SkillStageError) throw error;
    return fail('source-unavailable');
  }
}
