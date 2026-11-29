import { expect, it } from 'vitest';
import { parseExternalMarketplaceSkill } from '../src/marketplace-skill.js';

it('keeps GitHub skills.sh rows addable and fills the source from owner and repo', () => {
  expect(
    parseExternalMarketplaceSkill({
      id: 'owner/repo/pdf',
      name: 'PDF',
      owner: 'owner',
      repo: 'repo',
      installs: 3,
    }),
  ).toEqual({
    id: 'owner/repo/pdf',
    name: 'PDF',
    source: 'owner/repo',
    sourceType: 'github',
    owner: 'owner',
    repo: 'repo',
    installs: 3,
    url: 'https://skills.sh/owner/repo/pdf',
    addable: true,
  });
  expect(
    parseExternalMarketplaceSkill({
      id: 'owner/repo/pdf',
      name: 'PDF',
      source: 'owner/repo',
      sourceType: 'github',
      installs: 3,
      addable: false,
    })?.addable,
  ).toBe(false);
});

it('never makes a well-known row addable and rejects malformed sources', () => {
  expect(
    parseExternalMarketplaceSkill({
      id: 'docs.example.com/pdf',
      name: 'PDF',
      source: 'docs.example.com',
      sourceType: 'well-known',
      installs: 1,
      addable: true,
    }),
  ).toMatchObject({ sourceType: 'well-known', addable: false, source: 'docs.example.com' });
  for (const row of [
    { id: 'evil.example/pdf', source: 'other.example', sourceType: 'well-known' },
    { id: 'localhost/pdf', source: 'localhost', sourceType: 'well-known' },
    { id: 'a/b/c/d', source: 'a/b', sourceType: 'github' },
    { id: 'a/b/c', source: 'a/b', sourceType: 'gitlab' },
  ])
    expect(parseExternalMarketplaceSkill({ ...row, name: 'x', installs: 1 })).toBeUndefined();
});
