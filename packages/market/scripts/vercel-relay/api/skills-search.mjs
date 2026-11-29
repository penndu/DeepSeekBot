import { createHash, timingSafeEqual } from 'node:crypto';

function matchesSecret(header, secret) {
  if (!header || !secret) return false;
  const digest = (value) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(header), digest(`Bearer ${secret}`));
}

export async function GET(request) {
  if (request.method !== 'GET') return new Response(null, { status: 405 });
  if (!matchesSecret(request.headers.get('authorization'), process.env.SKILLS_SH_RELAY_SECRET))
    return new Response(null, { status: 401 });
  const q = new URL(request.url).searchParams.get('q')?.trim() ?? '';
  if (q.length < 2 || q.length > 100) return new Response(null, { status: 400 });

  const token = request.headers.get('x-vercel-oidc-token');
  if (!token) return new Response(null, { status: 503 });
  const upstream = new URL('https://skills.sh/api/v1/skills/search');
  upstream.search = new URLSearchParams({ q, limit: '50' }).toString();
  try {
    const result = await fetch(upstream, {
      headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(4000),
    });
    if (!result.ok) {
      await result.body?.cancel();
      return new Response(null, { status: 503 });
    }
    return new Response(result.body, {
      headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
    });
  } catch {
    return new Response(null, { status: 503 });
  }
}
