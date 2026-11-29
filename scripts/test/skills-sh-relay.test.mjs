import { afterEach, expect, it, vi } from 'vitest';
import { GET } from '../../packages/market/scripts/vercel-relay/api/skills-search.mjs';

const url = 'https://fixture.vercel.app/api/skills-search?q=pdf';
const request = (secret) => new Request(url, { headers: { authorization: `Bearer ${secret}` } });

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('rejects unauthenticated relay callers and refuses when Vercel OIDC is absent', async () => {
  vi.stubEnv('SKILLS_SH_RELAY_SECRET', 'fixture-shared-secret');
  vi.stubEnv('VERCEL_OIDC_TOKEN', '');
  const send = vi.fn();
  vi.stubGlobal('fetch', send);
  expect((await GET(request('wrong'))).status).toBe(401);
  expect((await GET(request('fixture-shared-secret'))).status).toBe(503);
  expect(send).not.toHaveBeenCalled();
});

it('reads each current Vercel token and sends it only to the documented search endpoint', async () => {
  vi.stubEnv('SKILLS_SH_RELAY_SECRET', 'fixture-shared-secret');
  const send = vi.fn(async () => Response.json({ data: [] }));
  vi.stubGlobal('fetch', send);
  for (const token of ['fixture-oidc-1', 'fixture-oidc-2']) {
    vi.stubEnv('VERCEL_OIDC_TOKEN', 'stale-fallback');
    const incoming = request('fixture-shared-secret');
    incoming.headers.set('x-vercel-oidc-token', token);
    const result = await GET(incoming);
    expect(result.status).toBe(200);
    expect(await result.json()).toEqual({ data: [] });
    expect(send).toHaveBeenLastCalledWith(
      new URL('https://skills.sh/api/v1/skills/search?q=pdf&limit=50'),
      expect.objectContaining({
        redirect: 'error',
        headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
      }),
    );
  }
});
