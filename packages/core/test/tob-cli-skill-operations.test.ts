import { expect, it, vi } from 'vitest';
import type { BridgeMethods } from '../src/bridge/methods.js';
import {
  prepareSkillCliOperation,
  skillCliRequest,
} from '../src/features/tob/cli-skill-operations.js';
import { startTobCliBroker } from '../src/features/tob/cli-broker.js';

const id = '1'.repeat(24);
const origin = 'https://github.com/owner/repo/tree/main/pdf';

function setup(verdict: 'clean' | 'warning' | 'blocked', ownerDm = true) {
  const search: BridgeMethods['marketplaceSkillSearch'] = async () => ({
    ok: true,
    value: [
      { source: 'tobs', skills: [] },
      { source: 'skills.sh', error: 'source-unavailable' },
    ],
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
    marketplaceSkillSearch: search,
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
  'routes a $verdict Skill for $target through approval with explicit=$explicit',
  async ({ verdict, flags, target, explicit, ...details }) => {
    const fixture = setup(verdict, !('requester' in details));
    const approved = vi.fn(async () => {
      expect(fixture.review).toHaveBeenCalledWith({ id: origin });
      expect(fixture.add).not.toHaveBeenCalled();
    });
    const broker = await startTobCliBroker({
      signal: new AbortController().signal,
      authorize: fixture.authority,
      beginWrite: fixture.authority.beginWrite,
      approve: approved,
      readSetting: () => ({ scope: 'global', value: 1, revision: 0 }),
      writeSetting: () => {
        throw new Error('Unexpected settings write');
      },
      prepareOperation(command, args) {
        const request = skillCliRequest(command, args);
        return request && prepareSkillCliOperation(request, { ...fixture, bot: 'reader' });
      },
    });
    try {
      const response = await fetch(new URL('/invoke', broker.endpoint), {
        method: 'POST',
        headers: { authorization: `Bearer ${broker.token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ command: 'cli', args: { argv: ['skills-add', origin, ...flags] } }),
      });
      expect(await response.json()).toMatchObject({
        ok: true,
        value: {
          verdict,
          chatReport: `Added pdf (reader) from ${origin}. Missing App connections for reader: drive.`,
        },
      });
      expect(approved).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          command: 'skills-add',
          target,
          patch: expect.objectContaining({ verdict, source: origin }),
        }),
        expect.any(AbortSignal),
        expect.objectContaining({ approvalChannelId: 'owner-dm' }),
      );
      const [proposal] = approved.mock.calls[0] as unknown as [{ explicitApproval?: true }];
      expect(proposal.explicitApproval === true).toBe(explicit);
      expect(fixture.add).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ id, reviewId: 'fixture-review' }),
      );
      expect(fixture.markSideEffect).toHaveBeenCalledOnce();
    } finally {
      await broker.close();
    }
  },
);

it('refuses a blocked Skill and refuses a Bot-supplied confirmation flag', async () => {
  const fixture = setup('blocked');
  const command = ['skills-add', origin, '--bot', 'reader'];
  const request = skillCliRequest('cli', { argv: command });
  if (!request) throw new Error('Invalid fixture');
  await expect(
    prepareSkillCliOperation(request, { ...fixture, bot: 'reader' }),
  ).rejects.toMatchObject({ commandCode: 'skill-blocked' });
  expect(fixture.add).not.toHaveBeenCalled();
  expect(() => skillCliRequest('cli', { argv: [...command, '--confirm'] })).toThrow(
    'cli-command-failed',
  );
});
