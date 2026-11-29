// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type {
  MarketplaceSkill,
  MarketplaceSkillAdded,
  MarketplaceSkillReview,
  MarketplaceSkillSearchGroup,
} from '@botharness/host-protocol/marketplace-skill';
import { buttonNamed } from './primitive-mocks.js';
import { BridgeCallError } from '../src/client/bridge.js';
import { zhTranslate as t } from '../src/client/locale.js';
import { MarketSkills } from '../src/client/market-skills.js';
import { ConnectSkillApp, isSkillLink } from '../src/client/market-skill-external.js';
import { lineDiff } from '../src/client/market-skill-update.js';
import { groupAddedSkills, MarketYours } from '../src/client/market-yours.js';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => {
  const { dialogPrimitives, shellPrimitives } = await import('./primitive-mocks.js');
  return { ...shellPrimitives(), ...dialogPrimitives() };
});

const skill: MarketplaceSkill = {
  id: 'a'.repeat(24),
  name: 'pdf-tools',
  description: 'Work with PDFs.',
  owner: 'carol',
  repo: 'skills',
  fullName: 'carol/skills',
  path: 'pdf-tools',
  htmlUrl: `https://github.com/carol/skills/tree/${'b'.repeat(40)}/pdf-tools`,
  commitSha: 'b'.repeat(40),
  stars: 3,
  installs: 2,
  scripts: [],
  scan: 'clean',
  findings: [],
  fileCount: 1,
  size: 120,
  official: false,
  pushedAt: '2026-11-01T00:00:00Z',
};

const external = {
  id: 'dana/kit/pdf',
  name: 'pdf',
  source: 'dana/kit',
  sourceType: 'github' as const,
  owner: 'dana',
  repo: 'kit',
  installs: 1200,
  url: 'https://skills.sh/dana/kit/pdf',
  addable: true,
};

const wellKnown = {
  id: 'docs.example.com/pdf',
  name: 'pdf-docs',
  source: 'docs.example.com',
  sourceType: 'well-known' as const,
  installs: 7,
  url: 'https://skills.sh/docs.example.com/pdf',
  addable: false,
};

const externalSkill: MarketplaceSkill = {
  ...skill,
  id: 'e'.repeat(24),
  name: 'pdf',
  owner: 'dana',
  repo: 'kit',
  fullName: 'dana/kit',
  path: 'pdf',
  htmlUrl: 'https://skills.sh/dana/kit/pdf',
};

const review: MarketplaceSkillReview = {
  reviewId: 'review-ext',
  skill: externalSkill,
  verdict: 'clean',
  findings: [],
  scripts: [],
  files: [{ path: 'SKILL.md', size: 100 }],
  hash: 'c'.repeat(64),
  conflicts: { bots: [], global: false },
};

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function actionsFor(groups: MarketplaceSkillSearchGroup[]) {
  return {
    marketplaceSkillList: vi.fn(async () => ({ skills: [skill], nextCursor: null })),
    marketplaceSkillSearch: vi.fn(async () => groups),
    marketplaceSkillDetail: vi.fn(async () => ({ skill, content: '', files: review.files })),
    marketplaceSkillAddCandidates: vi.fn(async () => ({
      bots: [
        { slug: 'ada', displayName: 'Ada' },
        { slug: 'bob', displayName: 'Bob' },
      ],
      global: false,
    })),
    marketplaceSkillReview: vi.fn(async () => review),
    marketplaceSkillReport: vi.fn(async () => undefined),
    marketplaceChallenge: vi.fn(async () => {
      throw new Error('unused');
    }),
    marketplaceSkillAdd: vi.fn(async () => ({
      name: 'pdf',
      source: 'https://skills.sh/dana/kit/pdf',
      added: [{ target: 'ada', name: 'pdf', path: '.agents/skills/pdf' }],
      missingConnections: [{ target: 'ada', services: ['gmail'] }],
    })),
  };
}

async function type(value: string) {
  const search = host.querySelector<HTMLInputElement>('input')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(search, value);
    search.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => new Promise((resolve) => setTimeout(resolve, 300)));
}

function checkbox(label: string): HTMLInputElement {
  const found = [...document.querySelectorAll('label')].find(
    (candidate) => candidate.textContent?.trim() === label,
  );
  const input = found?.querySelector('input');
  if (!input) throw new Error(`No checkbox ${label}`);
  return input;
}

it('shows Tobs results first, then skills.sh, and reviews an external result by its link', async () => {
  const actions = actionsFor([
    { source: 'tobs', skills: [skill] },
    { source: 'skills.sh', skills: [external] },
  ]);
  const connect = { connectors: vi.fn(async () => ({ catalog: [], accounts: [] })) };
  await act(async () =>
    root.render(createElement(MarketSkills, { actions, connect: connect as never, t })),
  );
  await type('pdf');
  expect(actions.marketplaceSkillSearch).toHaveBeenCalledWith('pdf');
  expect(
    [...host.querySelectorAll('[data-market-skill-source]')].map((group) =>
      group.getAttribute('data-market-skill-source'),
    ),
  ).toEqual(['tobs', 'skills.sh']);
  const card = host.querySelector('[data-market-external-skill="dana/kit/pdf"]');
  expect(card?.textContent).toContain('skills.sh · dana/kit');
  expect(card?.textContent).toContain(t('market.skills.installs', { count: 1200 }));
  expect(host.querySelector('[data-market-skill-ranking]')).toBeNull();

  await act(async () => buttonNamed('pdfskills.sh · dana/kit').click());
  expect(actions.marketplaceSkillReview).toHaveBeenCalledWith('https://skills.sh/dana/kit/pdf');
  expect(document.querySelector('[data-market-skill-external]')?.textContent).toContain(
    t('market.skills.link.external'),
  );
  await act(async () => checkbox('Ada').click());
  await act(async () => buttonNamed(t('market.skills.add')).click());
  expect(actions.marketplaceSkillAdd).toHaveBeenCalledWith(
    externalSkill.id,
    'review-ext',
    { bots: ['ada'], global: false },
    undefined,
  );
  const prompt = document.querySelector('[data-market-skill-connections]');
  expect(prompt?.textContent).toContain(
    t('market.skills.connections.body', { bot: 'Ada', services: 'gmail' }),
  );
  await act(async () =>
    buttonNamed(t('market.skills.connections.connect', { service: 'gmail' })).click(),
  );
  expect(connect.connectors).toHaveBeenCalled();
});

it('shows a non-GitHub skills.sh result without a way to add it', async () => {
  const actions = actionsFor([
    { source: 'tobs', skills: [] },
    { source: 'skills.sh', skills: [wellKnown] },
  ]);
  const open = vi.spyOn(window, 'open').mockReturnValue(null);
  await act(async () => root.render(createElement(MarketSkills, { actions, t })));
  await type('pdf');
  const card = host.querySelector('[data-market-external-skill="docs.example.com/pdf"]');
  expect(card?.getAttribute('data-market-external-addable')).toBe('false');
  expect(card?.textContent).toContain('skills.sh · docs.example.com');
  expect(card?.textContent).toContain(t('market.skills.external.notAddable'));
  await act(async () => buttonNamed('pdf-docsskills.sh · docs.example.com').click());
  expect(actions.marketplaceSkillReview).not.toHaveBeenCalled();
  expect(open).toHaveBeenCalledWith(wellKnown.url, '_blank', 'noopener,noreferrer');
});

it('shows a quiet unavailable state for a source that is down', async () => {
  const actions = actionsFor([
    { source: 'tobs', skills: [skill] },
    { source: 'skills.sh', error: 'source-unavailable' },
  ]);
  await act(async () => root.render(createElement(MarketSkills, { actions, t })));
  await type('pdf');
  const group = host.querySelector('[data-market-skill-source="skills.sh"]');
  expect(group?.textContent).toContain(t('market.skills.source.unavailable'));
  expect(group?.querySelector('[role="alert"]')).toBeNull();
  expect(host.querySelector('[data-market-skill="pdf-tools"]')).not.toBeNull();
});

it('falls back to the Tobs list when the Host has no grouped search', async () => {
  const actions = actionsFor([]);
  actions.marketplaceSkillSearch.mockRejectedValue(
    new BridgeCallError('unknown-method', 'unknown'),
  );
  await act(async () => root.render(createElement(MarketSkills, { actions, t })));
  await type('pdf');
  expect(actions.marketplaceSkillList).toHaveBeenLastCalledWith({ q: 'pdf' });
  expect(host.querySelector('[data-market-skill-source]')).toBeNull();
  expect(host.querySelector('[data-market-skill="pdf-tools"]')).not.toBeNull();
});

it('reviews a pasted GitHub folder link through the same review card', async () => {
  const actions = actionsFor([]);
  await act(async () => root.render(createElement(MarketSkills, { actions, t })));
  await act(async () => buttonNamed(t('market.skills.link.open')).click());
  const field = document.querySelector<HTMLInputElement>('[data-market-skill-link]')!;
  const set = async (value: string) =>
    act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, value);
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
  await set('https://example.com/skill');
  await act(async () => buttonNamed(t('market.skills.link.review')).click());
  expect(document.body.textContent).toContain(t('market.skills.link.invalid'));
  expect(actions.marketplaceSkillReview).not.toHaveBeenCalled();
  const link = 'https://github.com/dana/kit/tree/main/pdf';
  await set(link);
  await act(async () => buttonNamed(t('market.skills.link.review')).click());
  expect(actions.marketplaceSkillReview).toHaveBeenCalledWith(link);
  expect(document.querySelector('[data-market-skill-review="clean"]')).not.toBeNull();
});

it('offers to review a Skill link typed into search instead of searching it', async () => {
  const actions = actionsFor([]);
  await act(async () => root.render(createElement(MarketSkills, { actions, t })));
  await type('https://skills.sh/dana/kit/pdf');
  expect(actions.marketplaceSkillSearch).not.toHaveBeenCalled();
  await act(async () => buttonNamed(t('market.skills.link.reviewOpen')).click());
  expect(actions.marketplaceSkillReview).toHaveBeenCalledWith('https://skills.sh/dana/kit/pdf');
});

it('recognizes GitHub folder and skills.sh links only', () => {
  expect(isSkillLink('https://github.com/a/b/tree/main/skills/pdf')).toBe(true);
  expect(isSkillLink('https://skills.sh/a/b/pdf')).toBe(true);
  expect(isSkillLink('https://github.com/a/b')).toBe(false);
  expect(isSkillLink('pdf')).toBe(false);
});

function added(overrides: Partial<MarketplaceSkillAdded> = {}): MarketplaceSkillAdded {
  return {
    id: skill.id,
    name: 'pdf-tools',
    description: '',
    target: 'ada',
    hash: 'h',
    ...overrides,
  };
}

function yoursActions(skills: MarketplaceSkillAdded[]) {
  return {
    marketplaceSkillAdded: vi.fn(async () => ({ skills })),
    marketplaceSkillAddCandidates: vi.fn(async () => ({
      bots: [{ slug: 'ada', displayName: 'Ada' }],
      global: false,
    })),
    marketplaceSkillDetail: vi.fn(),
    marketplaceSkillDiff: vi.fn(async () => ({
      review: { ...review, reviewId: 'review-up', skill },
      files: [
        {
          path: 'SKILL.md',
          kind: 'changed' as const,
          before: 'one\ntwo\n',
          after: 'one\nthree\n',
        },
      ],
    })),
    marketplaceSkillAdd: vi.fn(async () => ({ name: 'pdf-tools', added: [] })),
    connectorReconnect: undefined,
    connectorLogos: undefined,
  };
}

it('marks an update in Yours, shows the diff and updates only after confirming', async () => {
  const actions = yoursActions([added({ updateAvailable: true })]);
  const onChanged = vi.fn();
  await act(async () =>
    root.render(
      createElement(MarketYours, {
        actions: actions as never,
        view: undefined,
        t,
        refresh: 0,
        onOpenSkill: () => undefined,
        onChanged,
      }),
    ),
  );
  const row = host.querySelector('[data-market-skill-update="available"]');
  expect(row?.textContent).toContain(t('market.skills.update.badge'));
  await act(async () =>
    buttonNamed(t('market.skills.update.openLabel', { name: 'pdf-tools' })).click(),
  );
  expect(actions.marketplaceSkillDiff).toHaveBeenCalledWith('ada', 'pdf-tools');
  expect(actions.marketplaceSkillAdd).not.toHaveBeenCalled();
  const diff = document.querySelector('[data-market-skill-diff="SKILL.md"]');
  expect(diff?.textContent).toContain('- two');
  expect(diff?.textContent).toContain('+ three');
  await act(async () => buttonNamed(t('market.skills.update.confirm')).click());
  expect(actions.marketplaceSkillAdd).toHaveBeenCalledWith(
    skill.id,
    'review-up',
    { bots: ['ada'], global: false },
    undefined,
    true,
  );
  expect(document.body.textContent).toContain(
    t('market.skills.update.done', { name: 'pdf-tools' }),
  );
  expect(onChanged).toHaveBeenCalled();
});

it('shows a subtle hint when an update check is unavailable and no badge', async () => {
  const actions = yoursActions([added({ updateCheck: 'unavailable' })]);
  await act(async () =>
    root.render(
      createElement(MarketYours, {
        actions: actions as never,
        view: undefined,
        t,
        refresh: 0,
        onOpenSkill: () => undefined,
        onChanged: () => undefined,
      }),
    ),
  );
  expect(host.textContent).toContain(t('market.skills.update.unavailable'));
  expect(host.querySelector('[data-market-skill-update]')).toBeNull();
});

it('groups update flags per copy', () => {
  expect(
    groupAddedSkills([
      added({ updateAvailable: true }),
      added({ target: 'global', name: 'pdf-tools-2' }),
    ]),
  ).toEqual([
    {
      id: skill.id,
      name: 'pdf-tools',
      targets: ['ada', 'global'],
      updates: [{ target: 'ada', name: 'pdf-tools' }],
      unchecked: false,
    },
  ]);
});

it('diffs lines with a little context', () => {
  expect(lineDiff('a\nb\nc\nd\ne\nf', 'a\nb\nc\nX\ne\nf')).toEqual([
    { kind: 'same', text: 'b' },
    { kind: 'same', text: 'c' },
    { kind: 'removed', text: 'd' },
    { kind: 'added', text: 'X' },
    { kind: 'same', text: 'e' },
    { kind: 'same', text: 'f' },
  ]);
});

it('lets the Human dismiss the connect note after the connector list fails to load', async () => {
  const onClose = vi.fn();
  const connect = {
    connectors: vi.fn(async () => {
      throw new Error('denied');
    }),
  };
  await act(async () =>
    root.render(
      createElement(ConnectSkillApp, {
        actions: connect as never,
        service: 'gmail',
        t,
        onClose,
      }),
    ),
  );
  expect(host.textContent).toContain(t('market.skills.connections.where'));
  await act(async () => buttonNamed(t('common.close')).click());
  expect(onClose).toHaveBeenCalledOnce();
});

it('falls back to a line-count summary instead of diffing very large files', () => {
  const before = Array.from({ length: 3000 }, (_, i) => `line ${i}`).join('\n');
  const after = `${before}\nlast`;
  const started = performance.now();
  expect(lineDiff(before, after)).toBeUndefined();
  expect(performance.now() - started).toBeLessThan(50);
});

it('summarizes a large changed file in the update dialog', async () => {
  const big = Array.from({ length: 3000 }, (_, i) => `line ${i}`).join('\n');
  const actions = yoursActions([added({ updateAvailable: true })]);
  actions.marketplaceSkillDiff.mockResolvedValue({
    review: { ...review, reviewId: 'review-up', skill },
    files: [{ path: 'data.md', kind: 'changed', before: big, after: `${big}\nmore` }],
  });
  await act(async () =>
    root.render(
      createElement(MarketYours, {
        actions: actions as never,
        view: undefined,
        t,
        refresh: 0,
        onOpenSkill: () => undefined,
        onChanged: () => undefined,
      }),
    ),
  );
  await act(async () =>
    buttonNamed(t('market.skills.update.openLabel', { name: 'pdf-tools' })).click(),
  );
  expect(document.querySelector('[data-market-skill-diff="data.md"]')).toBeNull();
  expect(document.body.textContent).toContain(
    t('market.skills.update.tooLarge', { before: 3000, after: 3001 }),
  );
});
