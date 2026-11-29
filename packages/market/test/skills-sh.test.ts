import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { searchSkillsSh } from '../src/skills-sh.js';

const allow = { limit: async () => ({ success: true }) };
let entries: Map<string, Response>;

beforeEach(() => {
  entries = new Map();
  vi.stubGlobal('caches', {
    open: async () => ({
      match: async (key: string) => entries.get(key)?.clone(),
      put: async (key: string, value: Response) => {
        entries.set(key, value);
      },
    }),
  });
});

afterEach(() => vi.unstubAllGlobals());

const search = (q = 'pdf', ip = '192.0.2.1') =>
  new Request(`https://market.example/v1/skills/external-search?q=${q}`, {
    headers: { 'cf-connecting-ip': ip },
  });

const rows = [
  {
    id: 'owner/repo/pdf',
    slug: 'pdf',
    source: 'owner/repo',
    sourceType: 'github',
    name: 'PDF',
    installs: 5,
    installUrl: 'https://github.com/owner/repo',
    url: 'https://skills.sh/owner/repo/pdf',
  },
  {
    id: 'owner/other/pdf-lite',
    slug: 'pdf-lite',
    source: 'owner/other',
    sourceType: 'github',
    name: 'PDF lite',
    installs: 4,
    installUrl: null,
    url: 'https://skills.sh/owner/other/pdf-lite',
  },
  {
    id: 'docs.example.com/pdf',
    slug: 'pdf',
    source: 'docs.example.com',
    sourceType: 'well-known',
    name: 'PDF docs',
    installs: 6,
    installUrl: 'https://docs.example.com',
    url: 'https://skills.sh/docs.example.com/pdf',
  },
];

it('calls the documented skills.sh search without a credential and caches normalized results', async () => {
  const send = vi.fn(async () =>
    Response.json(
      { data: rows, query: 'pdf', searchType: 'fuzzy', count: 3 },
      { headers: { 'cache-control': 'public, max-age=45' } },
    ),
  );
  vi.stubGlobal('fetch', send);
  const first = await searchSkillsSh(search(), { rateLimit: allow });
  const second = await searchSkillsSh(search('%20ＰＤＦ%20&unused=1'), { rateLimit: allow });
  expect(first.status).toBe(200);
  expect(await first.json()).toEqual({
    skills: [
      {
        id: 'owner/repo/pdf',
        name: 'PDF',
        source: 'owner/repo',
        sourceType: 'github',
        owner: 'owner',
        repo: 'repo',
        installs: 5,
        url: 'https://skills.sh/owner/repo/pdf',
        addable: true,
      },
      {
        id: 'owner/other/pdf-lite',
        name: 'PDF lite',
        source: 'owner/other',
        sourceType: 'github',
        owner: 'owner',
        repo: 'other',
        installs: 4,
        url: 'https://skills.sh/owner/other/pdf-lite',
        addable: false,
      },
      {
        id: 'docs.example.com/pdf',
        name: 'PDF docs',
        source: 'docs.example.com',
        sourceType: 'well-known',
        installs: 6,
        url: 'https://skills.sh/docs.example.com/pdf',
        addable: false,
      },
    ],
  });
  expect(await second.json()).toMatchObject({ skills: [{ id: 'owner/repo/pdf' }, {}, {}] });
  expect(send).toHaveBeenCalledExactlyOnceWith(
    new URL('https://skills.sh/api/v1/skills/search?q=pdf&limit=50'),
    expect.objectContaining({ headers: { accept: 'application/json' }, redirect: 'error' }),
  );
  const [, init] = send.mock.calls[0] as unknown as [URL, RequestInit];
  expect(JSON.stringify(init.headers)).not.toMatch(/authorization|oidc/iu);
  expect(first.headers.get('cache-control')).toBe('public, max-age=45');
});

it.each([401, 403, 500, 503])(
  'reports source-unavailable when skills.sh answers %i',
  async (status) => {
    const send = vi.fn(async () => Response.json({ error: 'authentication_required' }, { status }));
    vi.stubGlobal('fetch', send);
    const response = await searchSkillsSh(search(), { rateLimit: allow });
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: { code: 'source-unavailable' } });
  },
);

it('reports source-unavailable when skills.sh cannot be reached or returns junk', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw new TypeError('network');
    }),
  );
  expect((await searchSkillsSh(search(), { rateLimit: allow })).status).toBe(503);
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('<html>', { status: 200 })),
  );
  expect((await searchSkillsSh(search('pdfs'), { rateLimit: allow })).status).toBe(503);
});

it('honours Retry-After from skills.sh before asking again', async () => {
  const send = vi.fn(async () =>
    Response.json({ error: 'rate_limited' }, { status: 429, headers: { 'retry-after': '120' } }),
  );
  vi.stubGlobal('fetch', send);
  const first = await searchSkillsSh(search(), { rateLimit: allow });
  expect(first.status).toBe(503);
  expect(first.headers.get('retry-after')).toBe('120');
  expect(await first.json()).toEqual({ error: { code: 'source-unavailable' } });
  const second = await searchSkillsSh(search('docx'), { rateLimit: allow });
  expect(second.status).toBe(503);
  expect(send).toHaveBeenCalledOnce();
});

it('rate-limits external search per IP before contacting skills.sh', async () => {
  const send = vi.fn();
  vi.stubGlobal('fetch', send);
  const limit = vi.fn(async () => ({ success: false }));
  const response = await searchSkillsSh(search(), { rateLimit: { limit } });
  expect(response.status).toBe(429);
  expect(limit).toHaveBeenCalledWith({ key: '192.0.2.1' });
  expect(send).not.toHaveBeenCalled();
});

it('reports unavailable without the rate-limit binding and never calls the undocumented search', async () => {
  const send = vi.fn();
  vi.stubGlobal('fetch', send);
  const response = await searchSkillsSh(search(), undefined);
  expect(response.status).toBe(503);
  expect(send).not.toHaveBeenCalled();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ data: [] })),
  );
  await searchSkillsSh(search('xlsx'), { rateLimit: allow });
  for (const [url] of vi.mocked(fetch).mock.calls as unknown as [URL][])
    expect(url.pathname).toBe('/api/v1/skills/search');
});

it.each(['no-store', 'private, max-age=60', 'public, max-age=0', 'no-cache'])(
  'does not cache a skills.sh answer marked %s',
  async (cacheControl) => {
    const send = vi.fn(async () =>
      Response.json({ data: rows.slice(0, 1) }, { headers: { 'cache-control': cacheControl } }),
    );
    vi.stubGlobal('fetch', send);
    const first = await searchSkillsSh(search(), { rateLimit: allow });
    expect(first.status).toBe(200);
    expect(first.headers.get('cache-control')).toBe('no-store');
    await searchSkillsSh(search(), { rateLimit: allow });
    expect(send).toHaveBeenCalledTimes(2);
    expect(entries.size).toBe(0);
  },
);

it('keeps a short upstream max-age instead of raising it, and caps a long one', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({ data: rows.slice(0, 1) }, { headers: { 'cache-control': 'max-age=10' } }),
    ),
  );
  expect((await searchSkillsSh(search(), { rateLimit: allow })).headers.get('cache-control')).toBe(
    'public, max-age=10',
  );
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({ data: rows.slice(0, 1) }, { headers: { 'cache-control': 's-maxage=86400' } }),
    ),
  );
  expect(
    (await searchSkillsSh(search('docx'), { rateLimit: allow })).headers.get('cache-control'),
  ).toBe('public, max-age=300');
});
