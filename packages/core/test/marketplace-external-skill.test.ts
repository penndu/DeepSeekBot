import { expect, it } from 'vitest';
import { MAX_SKILL_BYTES, MAX_SKILL_FILES } from '../../market/src/skill-scan.js';
import { externalSkillReference, fetchExternalSkill } from '../src/marketplace/external-skill.js';
import { stageSkill } from '../src/marketplace/skill-install.js';

const sha = 'a'.repeat(40);
const text = '---\nname: pdf\ndescription: Read PDF files.\n---\n';
const root = 'skills/pdf';
const file = (path: string, size = text.length, mode = '100644') => ({
  path: `${root}/${path}`,
  size,
  mode,
  sha,
  type: 'blob',
});

function fetchTree(tree: ReturnType<typeof file>[]) {
  const requests: string[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    expect(url.origin).toBe('https://api.github.com');
    expect(init?.redirect).toBe('error');
    requests.push(url.pathname);
    if (url.pathname.includes('/matching-refs/heads/'))
      return Response.json([{ ref: 'refs/heads/main', object: { sha } }]);
    if (url.pathname.includes('/matching-refs/tags/')) return Response.json([]);
    if (url.pathname.endsWith('/commits/main') || url.pathname.endsWith('/commits/HEAD'))
      return Response.json({ sha });
    if (url.pathname.includes('/commits/')) return new Response(null, { status: 404 });
    if (url.pathname.includes('/git/trees/'))
      return Response.json({
        sha,
        truncated: false,
        tree: [{ path: root, type: 'tree', sha }, ...tree],
      });
    return Response.json({ encoding: 'base64', content: Buffer.from(text).toString('base64') });
  };
  return { fetchImpl, requests };
}

it('resolves both supported external sources to the same locally scanned content', async () => {
  const { fetchImpl } = fetchTree([file('SKILL.md')]);
  const results = await Promise.all(
    [
      'https://github.com/owner/repo/tree/main/skills/pdf',
      'https://skills.sh/owner/repo/pdf',
      'owner/repo/pdf',
    ].map(async (input) => {
      const source = externalSkillReference(input);
      if (source === undefined) throw new Error('invalid fixture');
      const { skill, files } = await fetchExternalSkill(source, fetchImpl);
      return stageSkill(skill, files);
    }),
  );
  expect(new Set(results.map(({ hash }) => hash)).size).toBe(1);
  expect(results.every(({ verdict, name }) => verdict === 'clean' && name === 'pdf')).toBe(true);
});

it.each([
  [[file('SKILL.md'), file('link', 10, '120000')], 'unsafe-skill-path'],
  [[file('SKILL.md'), file('../escape')], 'unsafe-skill-path'],
  [[file('SKILL.md'), file('large', MAX_SKILL_BYTES)], 'skill-too-large'],
  [
    [file('SKILL.md'), ...Array.from({ length: MAX_SKILL_FILES }, (_, i) => file(`extra-${i}`))],
    'skill-too-large',
  ],
])('rejects a disallowed Git tree before fetching blobs', async (tree, code) => {
  const source = externalSkillReference('https://github.com/owner/repo/tree/main/skills/pdf');
  if (source === undefined) throw new Error('invalid fixture');
  const { fetchImpl, requests } = fetchTree(tree);
  await expect(fetchExternalSkill(source, fetchImpl)).rejects.toMatchObject({ code });
  expect(requests.filter((path) => path.includes('/git/blobs/'))).toEqual([]);
});

it.each([
  'http://github.com/owner/repo/tree/main/skills/pdf',
  'https://github.com.example/owner/repo/tree/main/skills/pdf',
  'https://github.com/owner/repo/tree/main/%2e%2e/pdf',
  'https://github.com/owner/repo/tree/main/a%2fb',
])('refuses unsafe source %s', (source) => {
  expect(externalSkillReference(source)).toBeUndefined();
});

it('resolves a slash branch before fetching its skill and gives each blob its own deadline', async () => {
  const source = externalSkillReference(
    'https://github.com/owner/repo/tree/release/next/skills/pdf',
  );
  if (!source) throw new Error('Invalid fixture');
  const signals = new Set<AbortSignal>();
  const refRequests: string[] = [];
  const commitRequests: string[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const path = new URL(String(input)).pathname;
    if (path.includes('/matching-refs/')) {
      refRequests.push(path);
      return Response.json(
        path.includes('/heads/') ? [{ ref: 'refs/heads/release/next', object: { sha } }] : [],
      );
    }
    if (path.includes('/commits/')) {
      commitRequests.push(path);
      return path.endsWith('/commits/release%2Fnext')
        ? Response.json({ sha })
        : new Response(null, { status: 404 });
    }
    if (path.includes('/git/trees/'))
      return Response.json({
        truncated: false,
        sha,
        tree: [
          { path: root, type: 'tree', sha },
          file('SKILL.md'),
          { ...file('notes.md'), sha: 'b'.repeat(40) },
        ],
      });
    if (init?.signal) signals.add(init.signal);
    return Response.json({ encoding: 'base64', content: Buffer.from(text).toString('base64') });
  };
  const { skill } = await fetchExternalSkill(source, fetchImpl);
  expect(skill.path).toBe('skills/pdf');
  expect(signals.size).toBe(2);
  await fetchExternalSkill(source, fetchImpl);
  expect(refRequests).toHaveLength(2);
  expect(commitRequests).toHaveLength(2);
});
