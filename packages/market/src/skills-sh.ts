import {
  parseExternalMarketplaceSkill,
  type ExternalMarketplaceSkill,
} from '../../host-protocol/src/marketplace-skill.js';
import { readBoundedJson } from './bounded-json.js';

export const SKILLS_SH_SEARCH_PATH = '/v1/skills/external-search';

export async function searchSkillsSh(
  request: Request,
  token: string | undefined,
): Promise<Response> {
  const json = (body: unknown, status: number) => Response.json(body, { status });
  const unavailable = () => json({ error: { code: 'source-unavailable' } }, 503);
  if (request.method !== 'GET') return json({ error: { code: 'method-not-allowed' } }, 405);
  const url = new URL(request.url);
  const query = url.searchParams.get('q')?.trim() ?? '';
  if (query.length < 2 || query.length > 100)
    return json({ error: { code: 'invalid-query' } }, 400);
  if (!token) return unavailable();

  url.search = new URLSearchParams({ q: query }).toString();
  const cache = globalThis.caches === undefined ? undefined : await caches.open('skills-sh-v1');
  const cached = await cache?.match(url.href);
  if (cached !== undefined) return cached;
  const upstream = new URL('https://skills.sh/api/v1/skills/search');
  upstream.search = new URLSearchParams({ q: query, limit: '50' }).toString();
  try {
    const response = await fetch(upstream, {
      headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return unavailable();
    const parsed = await readBoundedJson(response, 256 * 1024);
    if (parsed.kind !== 'body' || !Array.isArray(parsed.body.data)) return unavailable();
    const skills: ExternalMarketplaceSkill[] = [];
    for (const row of parsed.body.data.slice(0, 50)) {
      if (typeof row !== 'object' || row === null || row.sourceType !== 'github') continue;
      const [owner, repo] = typeof row.source === 'string' ? row.source.split('/') : [];
      const skill = parseExternalMarketplaceSkill({ ...row, owner, repo });
      if (skill !== undefined) skills.push(skill);
    }
    const result = Response.json(
      { skills },
      { headers: { 'cache-control': 'public, max-age=60' } },
    );
    await cache?.put(url.href, result.clone()).catch(() => undefined);
    return result;
  } catch {
    return unavailable();
  }
}
