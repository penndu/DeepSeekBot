import {
  parseExternalMarketplaceSkill,
  type ExternalMarketplaceSkill,
} from '../../host-protocol/src/marketplace-skill.js';
import { readBoundedJson } from './bounded-json.js';

export interface ExternalSearchRateLimit {
  limit(input: { key: string }): Promise<{ success: boolean }>;
}

export const SKILLS_SH_SEARCH_PATH = '/v1/skills/external-search';

export async function searchSkillsSh(
  request: Request,
  config:
    | {
        url: string | undefined;
        secret: string | undefined;
        rateLimit: ExternalSearchRateLimit | undefined;
      }
    | undefined,
): Promise<Response> {
  const json = (body: unknown, status: number) => Response.json(body, { status });
  const unavailable = () => json({ error: { code: 'source-unavailable' } }, 503);
  if (request.method !== 'GET') return json({ error: { code: 'method-not-allowed' } }, 405);
  const url = new URL(request.url);
  const query =
    url.searchParams.get('q')?.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase() ?? '';
  if (query.length < 2 || query.length > 100)
    return json({ error: { code: 'invalid-query' } }, 400);
  if (!config?.url || !config.secret || !config.rateLimit) return unavailable();
  const relay = URL.parse(config.url);
  if (
    relay === null ||
    relay.protocol !== 'https:' ||
    !relay.hostname.endsWith('.vercel.app') ||
    relay.username ||
    relay.password ||
    relay.port ||
    relay.search ||
    relay.hash ||
    relay.pathname !== '/api/skills-search'
  )
    return unavailable();

  url.search = new URLSearchParams({ q: query }).toString();
  try {
    const key = request.headers.get('cf-connecting-ip') ?? 'unknown';
    if (!(await config.rateLimit.limit({ key })).success)
      return Response.json(
        { error: { code: 'rate-limited' } },
        { status: 429, headers: { 'retry-after': '60' } },
      );
    const cache = globalThis.caches === undefined ? undefined : await caches.open('skills-sh-v3');
    const cached = await cache?.match(url.href);
    if (cached !== undefined) return new Response(cached.body, cached);
    relay.search = new URLSearchParams({ q: query }).toString();
    const response = await fetch(relay, {
      headers: { authorization: `Bearer ${config.secret}`, accept: 'application/json' },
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
