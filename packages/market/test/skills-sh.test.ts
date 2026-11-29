import { afterEach, expect, it, vi } from 'vitest';
import { searchSkillsSh } from '../src/skills-sh.js';

afterEach(() => vi.unstubAllGlobals());

it('reports unavailable without calling skills.sh when the Worker secret is missing', async () => {
  const send = vi.fn();
  vi.stubGlobal('fetch', send);
  const response = await searchSkillsSh(
    new Request('https://market.example/v1/skills/external-search?q=pdf'),
    undefined,
  );
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: { code: 'source-unavailable' } });
  expect(send).not.toHaveBeenCalled();
});

it('authenticates to the Vercel relay and caches normalized public results', async () => {
  const entries = new Map<string, Response>();
  vi.stubGlobal('caches', {
    open: async () => ({
      match: async (key: string) => entries.get(key)?.clone(),
      put: async (key: string, value: Response) => entries.set(key, value),
    }),
  });
  const send = vi.fn(async () =>
    Response.json({
      data: [
        {
          id: 'owner/repo/pdf',
          source: 'owner/repo',
          sourceType: 'github',
          name: 'PDF',
          installs: 5,
        },
        {
          id: 'domain.example/pdf',
          source: 'domain.example',
          sourceType: 'well-known',
          name: 'PDF',
          installs: 6,
        },
      ],
    }),
  );
  vi.stubGlobal('fetch', send);
  const request = new Request('https://market.example/v1/skills/external-search?q=pdf');
  const config = { url: 'https://fixture.vercel.app/api/skills-search', secret: 'fixture' };
  const first = await searchSkillsSh(request, config);
  const second = await searchSkillsSh(request, config);
  expect(await first.json()).toEqual({
    skills: [
      {
        id: 'owner/repo/pdf',
        name: 'PDF',
        owner: 'owner',
        repo: 'repo',
        installs: 5,
        url: 'https://skills.sh/owner/repo/pdf',
      },
    ],
  });
  expect(await second.json()).toEqual({
    skills: [expect.objectContaining({ id: 'owner/repo/pdf' })],
  });
  expect(send).toHaveBeenCalledExactlyOnceWith(
    new URL('https://fixture.vercel.app/api/skills-search?q=pdf'),
    expect.objectContaining({
      headers: { authorization: 'Bearer fixture', accept: 'application/json' },
      redirect: 'error',
    }),
  );
});
