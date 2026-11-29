import {
  parseExternalMarketplaceSkill,
  type ExternalMarketplaceSkill,
} from '../../host-protocol/src/marketplace-skill.js';
import { readBoundedJson } from './bounded-json.js';

export interface ExternalSearchRateLimit {
  limit(input: { key: string }): Promise<{ success: boolean }>;
}

export const SKILLS_SH_SEARCH_PATH = '/v1/skills/external-search';
const UPSTREAM = 'https://skills.sh/api/v1/skills/search';
const CACHE = 'skills-sh-v4';
const BACKOFF_KEY = 'https://skills-sh.invalid/backoff';
const DEFAULT_TTL = 60;
const MAX_TTL = 300;
const UNAVAILABLE_TTL = 60;
const MAX_BACKOFF = 900;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

function cacheSeconds(header: string | null): number {
  if (header === null) return DEFAULT_TTL;
  if (/(?:^|,)\s*(?:no-store|private|no-cache)\b/iu.test(header)) return 0;
  const shared = /(?:^|,)\s*s-maxage=(\d+)/iu.exec(header);
  const own = /(?:^|,)\s*max-age=(\d+)/iu.exec(header);
  const match = shared ?? own;
  return match === null ? DEFAULT_TTL : Math.min(Number(match[1]), MAX_TTL);
}

function retryAfter(header: string | null): number {
  if (header === null) return UNAVAILABLE_TTL;
  const seconds = /^\d+$/u.test(header.trim())
    ? Number(header.trim())
    : Math.ceil((Date.parse(header) - Date.now()) / 1000);
  return Number.isFinite(seconds) ? clamp(seconds, 1, MAX_BACKOFF) : UNAVAILABLE_TTL;
}

function githubInstall(row: Record<string, unknown>): boolean {
  const install = row['installUrl'];
  const source = row['source'];
  if (typeof install !== 'string' || typeof source !== 'string') return false;
  const url = URL.parse(install);
  return (
    url !== null &&
    url.protocol === 'https:' &&
    url.hostname === 'github.com' &&
    url.pathname.replace(/\/+$/u, '').toLowerCase() === `/${source}`.toLowerCase()
  );
}

export async function searchSkillsSh(
  request: Request,
  config: { rateLimit: ExternalSearchRateLimit | undefined } | undefined,
): Promise<Response> {
  const json = (body: unknown, status: number, headers?: HeadersInit) =>
    Response.json(body, { status, ...(headers === undefined ? {} : { headers }) });
  const unavailable = (seconds = UNAVAILABLE_TTL) =>
    json({ error: { code: 'source-unavailable' } }, 503, { 'retry-after': String(seconds) });
  if (request.method !== 'GET') return json({ error: { code: 'method-not-allowed' } }, 405);
  const url = new URL(request.url);
  const query =
    url.searchParams.get('q')?.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase() ?? '';
  if (query.length < 2 || query.length > 100)
    return json({ error: { code: 'invalid-query' } }, 400);
  if (!config?.rateLimit) return unavailable();

  url.search = new URLSearchParams({ q: query }).toString();
  try {
    const key = request.headers.get('cf-connecting-ip') ?? 'unknown';
    if (!(await config.rateLimit.limit({ key })).success)
      return json({ error: { code: 'rate-limited' } }, 429, { 'retry-after': '60' });
    const cache = globalThis.caches === undefined ? undefined : await caches.open(CACHE);
    const cached = await cache?.match(url.href);
    if (cached !== undefined) return new Response(cached.body, cached);
    const backoff = await cache?.match(BACKOFF_KEY);
    if (backoff !== undefined) {
      const until = Number(await backoff.text());
      const left = Math.ceil((until - Date.now()) / 1000);
      if (left > 0) return unavailable(left);
    }
    const remember = async (seconds: number) => {
      await cache
        ?.put(
          BACKOFF_KEY,
          new Response(String(Date.now() + seconds * 1000), {
            headers: { 'cache-control': `max-age=${seconds}` },
          }),
        )
        .catch(() => undefined);
      return unavailable(seconds);
    };
    const upstream = new URL(UPSTREAM);
    upstream.search = new URLSearchParams({ q: query, limit: '50' }).toString();
    const response = await fetch(upstream, {
      headers: { accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      return remember(
        response.status === 429 || response.status === 503
          ? retryAfter(response.headers.get('retry-after'))
          : UNAVAILABLE_TTL,
      );
    }
    const parsed = await readBoundedJson(response, 512 * 1024);
    if (parsed.kind !== 'body' || !Array.isArray(parsed.body.data)) return unavailable();
    const skills: ExternalMarketplaceSkill[] = [];
    for (const row of parsed.body.data.slice(0, 50)) {
      if (typeof row !== 'object' || row === null) continue;
      const entry = row as Record<string, unknown>;
      const skill = parseExternalMarketplaceSkill({
        id: entry['id'],
        name: entry['name'],
        installs: entry['installs'],
        source: entry['source'],
        sourceType: entry['sourceType'],
        addable: entry['sourceType'] === 'github' && githubInstall(entry),
      });
      if (skill !== undefined) skills.push(skill);
    }
    const ttl = cacheSeconds(response.headers.get('cache-control'));
    const result = json({ skills }, 200, {
      'cache-control': ttl === 0 ? 'no-store' : `public, max-age=${ttl}`,
    });
    if (ttl > 0) await cache?.put(url.href, result.clone()).catch(() => undefined);
    return result;
  } catch {
    return unavailable();
  }
}
