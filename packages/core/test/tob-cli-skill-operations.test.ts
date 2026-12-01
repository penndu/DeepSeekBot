import { expect, it, vi } from 'vitest';
import type { BridgeMethods } from '../src/bridge/methods.js';
import {
  prepareSkillCliOperation,
  skillCliRequest,
} from '../src/features/tob/cli-skill-operations.js';
import { skillInstallView } from '@botharness/host-client/shared/skill-install';
import { startTobCliBroker } from '../src/features/tob/cli-broker.js';
import { MARKETPLACE_SKILL_REVIEW_SCOPE } from '../src/features/marketplace/skill-add.js';

const id = '1'.repeat(24);
const origin = 'https://github.com/owner/repo/tree/main/pdf';

function setup(verdict: 'clean' | 'warning' | 'blocked', ownerDm = true) {
  const search: BridgeMethods['marketplaceSkillList'] = async () => ({
    ok: true,
    value: { skills: [], nextCursor: null },
  });
  const add = vi.fn<BridgeMethods['marketplaceSkillAdd']>(async () => ({
    ok: true,
    value: {
      name: 'pdf',
      added: [{ name: 'pdf', target: 'reader', path: '/fixture' }],
      missingConnections: [{ target: 'reader', services: ['drive'] }],
    },
  }));
  const review = vi.fn<BridgeMethods['marketplaceSkillReview']>(async () => ({
    ok: true,
    value: {
      reviewId: 'fixture-review',
      name: 'pdf-tools',
      skill: {
        id,
        name: 'pdf',
        description: 'PDF skill',
        owner: 'owner',
        repo: 'repo',
        fullName: 'owner/repo',
        path: 'pdf',
        htmlUrl: origin,
        commitSha: 'a'.repeat(40),
        stars: 0,
        installs: 0,
        scripts: [],
        scan: 'clean',
        findings: [],
        fileCount: 1,
        size: 50,
        official: false,
        pushedAt: '',
      },
      verdict,
      findings:
        verdict === 'warning'
          ? [{ kind: 'prompt-injection', path: 'SKILL.md', line: 6, severity: 'warning' }]
          : [],
      scripts: [],
      files: [{ path: 'SKILL.md', size: 50 }],
      hash: 'h',
      conflicts: { bots: [], global: false },
    },
  }));
  const markSideEffect = vi.fn();
  const authorize = vi.fn();
  const beginWrite = () => ({ approvalChannelId: 'owner-dm', authorize, markSideEffect });
  const authority = Object.assign(authorize, {
    sources: ['group-event'],
    beginWrite,
    ownerDm,
  });
  const bridge = {
    marketplaceSkillList: search,
    marketplaceSkillReview: review,
    marketplaceSkillAdd: add,
    marketplaceSkillAddCandidates: () => ({
      ok: true as const,
      value: {
        bots: [
          { slug: 'reader', displayName: 'Reader' },
          { slug: 'other', displayName: 'Other' },
        ],
        global: true,
      },
    }),
  };
  return { bridge, authority, review, add, markSideEffect };
}

async function brokerFor(fixture: ReturnType<typeof setup>, approve = vi.fn(async () => {})) {
  const broker = await startTobCliBroker({
    signal: new AbortController().signal,
    authorize: fixture.authority,
    beginWrite: fixture.authority.beginWrite,
    approve,
    readSetting: () => ({ scope: 'global', value: 1, revision: 0 }),
    writeSetting: () => {
      throw new Error('Unexpected settings write');
    },
    prepareOperation(command, args) {
      const request = skillCliRequest(command, args);
      return request && prepareSkillCliOperation(request, { ...fixture, bot: 'reader' });
    },
  });
  const run = async (argv: string[]) =>
    (await (
      await fetch(new URL('/invoke', broker.endpoint), {
        method: 'POST',
        headers: { authorization: `Bearer ${broker.token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ command: 'cli', args: { argv } }),
      })
    ).json()) as { ok: boolean; value?: unknown; error?: { code: string } };
  return { broker, run, approve };
}

it.each([
  { verdict: 'clean' as const, flags: ['--bot', 'reader'], target: 'reader', explicit: false },
  ...['group member', 'Bot', 'external stranger'].map((requester) => ({
    verdict: 'clean' as const,
    flags: ['--bot', 'reader'],
    target: 'reader',
    explicit: true,
    requester,
  })),
  { verdict: 'warning' as const, flags: ['--bot', 'reader'], target: 'reader', explicit: true },
  { verdict: 'clean' as const, flags: ['--bot', 'other'], target: 'other', explicit: true },
  { verdict: 'clean' as const, flags: ['--global'], target: 'global', explicit: true },
  {
    verdict: 'clean' as const,
    flags: ['--bot', 'reader', '--on-conflict', 'replace'],
    target: 'reader',
    explicit: true,
  },
])(
  'previews, then routes a confirmed $verdict Skill for $target through approval with explicit=$explicit',
  async ({ verdict, flags, target, explicit, ...details }) => {
    const fixture = setup(verdict, !('requester' in details));
    const { broker, run, approve } = await brokerFor(
      fixture,
      vi.fn(async () => {
        expect(fixture.add).not.toHaveBeenCalled();
      }),
    );
    try {
      expect(await run(['skills-add', origin, ...flags])).toMatchObject({
        ok: true,
        value: { review: { reviewId: 'fixture-review', verdict } },
      });
      expect(approve).not.toHaveBeenCalled();
      expect(fixture.add).not.toHaveBeenCalled();
      expect(
        await run(['skills-add', origin, ...flags, '--review', 'fixture-review', '--confirm']),
      ).toMatchObject({
        ok: true,
        value: {
          verdict,
          chatReport: `Added pdf (reader) from ${origin}. Missing App connections for reader: drive.`,
        },
      });
      expect(fixture.review).toHaveBeenCalledExactlyOnceWith({
        id: origin,
        [MARKETPLACE_SKILL_REVIEW_SCOPE]: 'bot:reader',
      });
      expect(approve).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          command: 'skills-add',
          target,
          patch: expect.objectContaining({
            verdict,
            source: origin,
            global: target === 'global',
            ...(flags.includes('replace') ? { onConflict: 'replace' } : {}),
          }),
        }),
        expect.any(AbortSignal),
        expect.objectContaining({ approvalChannelId: 'owner-dm' }),
      );
      const [proposal] = approve.mock.calls[0] as unknown as [{ explicitApproval?: true }];
      expect(skillInstallView('deepseekbot skills-add', JSON.stringify(proposal))).toMatchObject({
        name: 'pdf-tools',
        target: target === 'global' ? { kind: 'all' } : { kind: 'bot', slug: target },
        files: ['SKILL.md'],
        other: [],
      });
      expect(proposal.explicitApproval === true).toBe(explicit);
      expect(fixture.add).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          id,
          reviewId: 'fixture-review',
          [MARKETPLACE_SKILL_REVIEW_SCOPE]: 'bot:reader',
        }),
      );
      expect(fixture.markSideEffect).toHaveBeenCalledOnce();
    } finally {
      await broker.close();
    }
  },
);

it('never installs from the plain form, even when the approval rule would allow it', async () => {
  const fixture = setup('clean');
  const { broker, run, approve } = await brokerFor(fixture);
  try {
    const preview = await run(['skills-add', origin, '--bot', 'reader']);
    expect(preview).toMatchObject({
      ok: true,
      value: { next: expect.stringContaining('--confirm') },
    });
    expect(approve).not.toHaveBeenCalled();
    expect(fixture.add).not.toHaveBeenCalled();
    expect(fixture.markSideEffect).not.toHaveBeenCalled();
  } finally {
    await broker.close();
  }
});

it('installs only a review this Bot previewed for the same Skill', async () => {
  const fixture = setup('clean');
  const { broker, run, approve } = await brokerFor(fixture);
  try {
    expect(
      await run(['skills-add', origin, '--bot', 'reader', '--review', 'unknown', '--confirm']),
    ).toMatchObject({ ok: false, error: { code: 'review-expired' } });
    await run(['skills-add', origin, '--bot', 'reader']);
    expect(
      await run([
        'skills-add',
        'https://github.com/owner/repo/tree/main/other',
        '--bot',
        'reader',
        '--review',
        'fixture-review',
        '--confirm',
      ]),
    ).toMatchObject({ ok: false, error: { code: 'review-expired' } });
    expect(approve).not.toHaveBeenCalled();
    expect(fixture.add).not.toHaveBeenCalled();
  } finally {
    await broker.close();
  }
});

it('refuses --confirm without --review, and a blocked Skill at confirmation', async () => {
  expect(() =>
    skillCliRequest('cli', { argv: ['skills-add', origin, '--bot', 'reader', '--confirm'] }),
  ).toThrow('cli-command-failed');
  expect(() =>
    skillCliRequest('cli', { argv: ['skills-add', origin, '--bot', 'reader', '--review', 'r'] }),
  ).toThrow('cli-command-failed');
  const fixture = setup('blocked');
  const { broker, run, approve } = await brokerFor(fixture);
  try {
    expect(await run(['skills-add', origin, '--bot', 'reader'])).toMatchObject({
      ok: true,
      value: { review: { verdict: 'blocked' } },
    });
    expect(
      await run([
        'skills-add',
        origin,
        '--bot',
        'reader',
        '--review',
        'fixture-review',
        '--confirm',
      ]),
    ).toMatchObject({ ok: false, error: { code: 'skill-blocked' } });
    expect(approve).not.toHaveBeenCalled();
    expect(fixture.add).not.toHaveBeenCalled();
  } finally {
    await broker.close();
  }
});

it('refuses a --bot value that is not a Bot slug', () => {
  for (const slug of ['Reader', 'reader_2', '-reader', 'reader-'])
    expect(() => skillCliRequest('cli', { argv: ['skills-add', origin, '--bot', slug] })).toThrow(
      'cli-command-failed',
    );
  expect(
    skillCliRequest('cli', { argv: ['skills-add', origin, '--bot', 'reader-2'] }),
  ).toMatchObject({ kind: 'add', bot: 'reader-2' });
});
