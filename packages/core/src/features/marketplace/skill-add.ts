import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { lstat, rm } from 'node:fs/promises';

import {
  MARKETPLACE_SKILL_ID,
  type MarketplaceSkillUpdateReview,
  isMarketplaceSkillSearchSource,
  type MarketplaceSkillSearchGroup,
  MAX_MARKETPLACE_SKILL_QUERY,
  type MarketplaceSkillAddCandidates,
  type MarketplaceSkillAdded,
  type MarketplaceSkillAddedList,
  type MarketplaceSkillAddResult,
  type MarketplaceSkillDetail,
  type MarketplaceSkillPage,
  type MarketplaceSkillSection,
  type MarketplaceSkillReview,
} from '@botharness/host-protocol/marketplace-skill';
import { botAvatarUrl } from '../../bots/avatar-http.js';
import type { PersonaBotRecord } from '../../bots/persona-bot.js';
import { asObject, invalidInput, type BridgeResult } from '../../kernel/method-utils.js';
import type { MarketplaceBridgeDeps } from './methods.js';
import type { HumanContext } from '../../humans/context.js';
import { commitMemoryPathsAsync } from '../../memory/git.js';
import type { MarketplaceResult } from '../../marketplace/client.js';
import {
  freeSkillName,
  SkillStageError,
  skillExists,
  stageSkill,
  stagedFiles,
  writeSkill,
  type StagedSkill,
} from '../../marketplace/skill-install.js';
import {
  externalSkillReference,
  externalSkillRevision,
  fetchExternalSkill,
} from '../../marketplace/external-skill.js';
import { diffSkillCopy } from './skill-update.js';
import { addedMarketplaceSkills, backfillSkillRevision } from './skill-added.js';
import type { MarketplaceSkillSource } from '../../marketplace/skill-source.js';
import { requiredSkillConnections } from '../../skills/skill-document.js';
import { listBotSkills } from '../../skills/bot-skills.js';
import { ownsBot } from '../../team-policy/bot-access.js';

const MAX_REVIEWS = 32;
const UPDATE_TTL = 6 * 60 * 60_000;
const MAX_CACHED_REVISIONS = 256;
type RevisionCache = Map<string, { expires: number; revision: Promise<string | undefined> }>;
const revisionCaches = new WeakMap<MarketplaceSkillSource, RevisionCache>();

function checkExternalRevision(
  host: MarketplaceSkillSource,
  url: string,
  ref: string,
  folder: string,
  observedTree?: string,
) {
  const source = externalSkillReference(url);
  if (source === undefined) return undefined;
  let cache = revisionCaches.get(host);
  if (cache === undefined) {
    cache = new Map();
    revisionCaches.set(host, cache);
  }
  const key = JSON.stringify([source.owner.toLowerCase(), source.repo.toLowerCase(), ref, folder]);
  const now = Date.now();
  const prior = cache.get(key);
  if (observedTree === undefined && prior !== undefined && prior.expires > now)
    return prior.revision;
  for (const [key, entry] of cache) {
    if (entry.expires <= now) cache.delete(key);
  }
  if (!cache.has(key) && cache.size >= MAX_CACHED_REVISIONS) return undefined;
  const revision =
    observedTree === undefined
      ? externalSkillRevision(source, ref, folder)
      : Promise.resolve(observedTree);
  cache.set(key, { expires: now + UPDATE_TTL, revision });
  return revision;
}

const REVIEW_TTL_MS = 30 * 60_000;
const MAX_TARGET_BOTS = 50;
const BOT_SKILLS_DIR = join('.agents', 'skills');

export interface MarketplaceSkillsHost {
  source: MarketplaceSkillSource;
  hostSkillsDir: string;
  grantedConnections?(bot: string): string[];
  receipt(skillId: string, target: string): void;
}

export interface MarketplaceSkillBridgeDeps {
  marketplaceSkills?: MarketplaceSkillsHost;
}

export type MarketplaceSkillBridgeMethods = {
  marketplaceSkillList(payload: unknown): Promise<BridgeResult<MarketplaceSkillPage>>;
  marketplaceSkillSearch(payload: unknown): Promise<BridgeResult<MarketplaceSkillSearchGroup[]>>;
  marketplaceSkillSections(payload: unknown): Promise<BridgeResult<MarketplaceSkillSection[]>>;
  marketplaceSkillDetail(payload: unknown): Promise<BridgeResult<MarketplaceSkillDetail>>;
  marketplaceSkillAddCandidates(payload: unknown): BridgeResult<MarketplaceSkillAddCandidates>;
  marketplaceSkillReview(payload: unknown): Promise<BridgeResult<MarketplaceSkillReview>>;
  marketplaceSkillDiff(payload: unknown): Promise<BridgeResult<MarketplaceSkillUpdateReview>>;
  marketplaceSkillAdd(payload: unknown): Promise<BridgeResult<MarketplaceSkillAddResult>>;
  marketplaceSkillAdded(payload: unknown): Promise<BridgeResult<MarketplaceSkillAddedList>>;
};

const failure = (code: string, message = code): BridgeResult<never> => ({
  ok: false,
  error: { code, message },
});

export function createMarketplaceSkillMethods(
  human: HumanContext,
  deps: Pick<MarketplaceBridgeDeps, 'marketplaceSkills' | 'team' | 'registry' | 'skills' | 'warn'>,
  isHostOwner: () => boolean,
): MarketplaceSkillBridgeMethods {
  const { registry, team } = deps;
  const reviews = new Map<
    string,
    {
      staged: StagedSkill;
      expires: number;
      external: boolean;
      update?: { target: string; name: string; hash: string; fingerprint: string };
    }
  >();
  const active = () =>
    isHostOwner() || team === undefined || team.member(human.humanId)?.status === 'active';
  const allowed = (bot: PersonaBotRecord) => active() && ownsBot(human, bot);
  const call = async <T>(
    operation: (host: MarketplaceSkillsHost) => Promise<MarketplaceResult<T>>,
  ): Promise<BridgeResult<T>> => {
    const host = deps.marketplaceSkills;
    if (host === undefined) return failure('marketplace-unavailable');
    const result = await operation(host);
    return result.ok ? result : failure(result.code);
  };
  const validId = (payload: unknown): string | undefined => {
    const { id } = asObject(payload);
    return typeof id === 'string' && MARKETPLACE_SKILL_ID.test(id) ? id : undefined;
  };
  const botTarget = (slug: string) => {
    const bot = registry.get(slug);
    const memoryDir = bot === undefined ? undefined : registry.memoryDirFor(slug);
    return bot === undefined || memoryDir === undefined || !allowed(bot)
      ? undefined
      : { bot, memoryDir, skillsDir: join(memoryDir, BOT_SKILLS_DIR) };
  };
  const botHasSkill = async (memoryDir: string, skillsDir: string, name: string) =>
    skillExists(skillsDir, name) ||
    (await listBotSkills(memoryDir).catch(() => [])).some((skill) => skill.name === name);
  const candidates = () => registry.list().filter(allowed);

  const copyDirectory = (target: string) =>
    target === 'global'
      ? isHostOwner()
        ? deps.marketplaceSkills?.hostSkillsDir
        : undefined
      : botTarget(target)?.skillsDir;
  const loadStage = async (host: MarketplaceSkillsHost, id: string) => {
    const external = externalSkillReference(id);
    if (external !== undefined) {
      const { skill, files, sourceRef, sourceTree } = await fetchExternalSkill(external);
      return { ...stageSkill(skill, files), sourceRef, sourceTree };
    }
    const detail = await host.source.detail(id);
    if (!detail.ok) throw new SkillStageError(detail.code);
    const files = await host.source.files(
      detail.value.skill,
      detail.value.files.map(({ path }) => path),
    );
    if (!files.ok) throw new SkillStageError(files.code);
    return stageSkill(detail.value.skill, files.value);
  };

  const methods: MarketplaceSkillBridgeMethods = {
    marketplaceSkillList(payload) {
      const { q, cursor } = asObject(payload);
      if (q !== undefined && (typeof q !== 'string' || q.length > MAX_MARKETPLACE_SKILL_QUERY))
        return Promise.resolve(invalidInput('invalid query'));
      if (cursor !== undefined && (typeof cursor !== 'string' || !/^\d{1,6}$/u.test(cursor)))
        return Promise.resolve(invalidInput('invalid cursor'));
      return call((host) =>
        host.source.list({
          ...(q === undefined ? {} : { q: q.trim() }),
          ...(cursor === undefined ? {} : { cursor }),
        }),
      );
    },
    async marketplaceSkillSearch(payload) {
      const { q, source = 'all' } = asObject(payload);
      if (
        typeof q !== 'string' ||
        q.trim().length < 2 ||
        q.length > MAX_MARKETPLACE_SKILL_QUERY ||
        !isMarketplaceSkillSearchSource(source)
      )
        return invalidInput('invalid search query or source');
      const host = deps.marketplaceSkills;
      if (host === undefined) return failure('marketplace-unavailable');
      const [tobs, external] = await Promise.all([
        source === 'skills.sh' ? undefined : host.source.list({ q: q.trim() }),
        source === 'tobs' ? undefined : host.source.externalSearch?.(q.trim()),
      ]);
      const groups: MarketplaceSkillSearchGroup[] = [];
      if (source !== 'skills.sh')
        groups.push(
          tobs?.ok
            ? { source: 'tobs', skills: tobs.value.skills }
            : { source: 'tobs', error: 'source-unavailable' },
        );
      if (source !== 'tobs')
        groups.push(
          external?.ok
            ? { source: 'skills.sh', skills: external.value }
            : { source: 'skills.sh', error: 'source-unavailable' },
        );
      return { ok: true, value: groups };
    },
    marketplaceSkillSections() {
      return call((host) => host.source.sections());
    },
    marketplaceSkillDetail(payload) {
      const id = validId(payload);
      if (id === undefined) return Promise.resolve(invalidInput('invalid Skill ID'));
      return call((host) => host.source.detail(id));
    },
    async marketplaceSkillAdded() {
      const scans = candidates().map((bot) => {
        const target = botTarget(bot.slug);
        return target === undefined
          ? Promise.resolve([])
          : addedMarketplaceSkills(target.skillsDir, bot.slug);
      });
      const host = deps.marketplaceSkills;
      if (host !== undefined && isHostOwner())
        scans.push(addedMarketplaceSkills(host.hostSkillsDir, 'global'));
      const copies = (await Promise.all(scans)).flat();
      const skills: MarketplaceSkillAdded[] = [];
      const listings = new Map<string, Promise<string | undefined>>();
      const check = async ({
        revision,
        ref,
        folder,
        tree,
        ...copy
      }: (typeof copies)[number]): Promise<MarketplaceSkillAdded> => {
        if (host === undefined || copy.hash === '') return copy;
        const installedRevision = copy.external === undefined ? revision : tree;
        if (!installedRevision) return { ...copy, updateCheck: 'unavailable' };
        let upstream: string | undefined;
        if (copy.external !== undefined) {
          upstream =
            ref === undefined || folder === undefined
              ? undefined
              : await checkExternalRevision(host.source, copy.external, ref, folder);
        } else {
          let listing = listings.get(copy.id);
          if (listing === undefined) {
            listing = host.source.detail(copy.id).then(
              (result) =>
                result.ok
                  ? (result.value.skill.upload?.revision ?? result.value.skill.commitSha)
                  : undefined,
              () => undefined,
            );
            listings.set(copy.id, listing);
          }
          upstream = await listing;
        }
        if (!upstream) return { ...copy, updateCheck: 'unavailable' };
        return upstream === installedRevision ? copy : { ...copy, updateAvailable: true };
      };
      for (let offset = 0; offset < copies.length; offset += 4)
        skills.push(...(await Promise.all(copies.slice(offset, offset + 4).map(check))));
      return { ok: true, value: { skills } };
    },
    marketplaceSkillAddCandidates() {
      return {
        ok: true,
        value: {
          bots: candidates().map((bot) => ({
            slug: bot.slug,
            displayName: bot.displayName,
            ...(bot.avatar === undefined
              ? {}
              : {
                  avatar: bot.avatar.startsWith('data:image/')
                    ? botAvatarUrl(bot.slug, bot.avatar)
                    : bot.avatar,
                }),
            ...(bot.avatarSeed === undefined ? {} : { avatarSeed: bot.avatarSeed }),
          })),
          global: isHostOwner(),
        },
      };
    },
    async marketplaceSkillReview(payload) {
      const { id } = asObject(payload);
      if (typeof id !== 'string') return invalidInput('invalid Skill ID or URL');
      const external = externalSkillReference(id);
      if (external === undefined && !MARKETPLACE_SKILL_ID.test(id))
        return invalidInput('invalid Skill ID or URL');
      const host = deps.marketplaceSkills;
      if (host === undefined) return failure('marketplace-unavailable');
      let staged: StagedSkill;
      try {
        staged = await loadStage(host, id);
      } catch (error) {
        if (error instanceof SkillStageError) return failure(error.code);
        throw error;
      }
      const now = Date.now();
      for (const [key, entry] of reviews) if (entry.expires < now) reviews.delete(key);
      if (reviews.size >= MAX_REVIEWS) {
        const oldest = reviews.keys().next();
        if (!oldest.done) reviews.delete(oldest.value);
      }
      const reviewId = randomUUID();
      reviews.set(reviewId, {
        staged,
        external: external !== undefined,
        expires: now + REVIEW_TTL_MS,
      });
      const conflicting: string[] = [];
      for (const bot of candidates()) {
        const target = botTarget(bot.slug);
        if (target && (await botHasSkill(target.memoryDir, target.skillsDir, staged.name)))
          conflicting.push(bot.slug);
      }
      return {
        ok: true,
        value: {
          reviewId,
          skill: staged.skill,
          verdict: staged.verdict,
          findings: staged.findings,
          scripts: staged.scripts,
          files: stagedFiles(staged),
          hash: staged.hash,
          conflicts: {
            bots: conflicting,
            global: isHostOwner() && skillExists(host.hostSkillsDir, staged.name),
          },
        },
      };
    },
    async marketplaceSkillDiff(payload) {
      const { target, name } = asObject(payload);
      if (typeof target !== 'string' || typeof name !== 'string')
        return invalidInput('target and name are required');
      const dir = copyDirectory(target);
      if (dir === undefined) return failure('permission-required');
      const copy = (await addedMarketplaceSkills(dir, target)).find((entry) => entry.name === name);
      if (copy === undefined) return failure('skill-not-found');
      const result = await methods.marketplaceSkillReview({ id: copy.external ?? copy.id });
      if (!result.ok) return result;
      const entry = reviews.get(result.value.reviewId);
      if (entry === undefined) return failure('review-expired');
      const { staged } = entry;
      if (
        copy.external !== undefined &&
        staged.sourceRef !== undefined &&
        staged.sourceTree !== undefined &&
        deps.marketplaceSkills !== undefined
      )
        await checkExternalRevision(
          deps.marketplaceSkills.source,
          copy.external,
          staged.sourceRef,
          staged.skill.path,
          staged.sourceTree,
        );
      if (staged.hash === copy.hash) {
        reviews.delete(result.value.reviewId);
        try {
          backfillSkillRevision(join(dir, name), copy, {
            revision: staged.skill.upload?.revision ?? staged.skill.commitSha,
            ...(staged.sourceRef !== undefined && staged.sourceTree !== undefined
              ? { ref: staged.sourceRef, tree: staged.sourceTree, folder: staged.skill.path }
              : {}),
          });
        } catch {
          return failure('skill-files-unavailable');
        }
        return failure('skill-up-to-date');
      }
      try {
        const { files, fingerprint } = await diffSkillCopy(join(dir, name), entry.staged);
        entry.update = { target, name, hash: copy.hash, fingerprint };
        return { ok: true, value: { review: result.value, files } };
      } catch (error) {
        reviews.delete(result.value.reviewId);
        return failure(error instanceof SkillStageError ? error.code : 'skill-files-unavailable');
      }
    },
    async marketplaceSkillAdd(payload) {
      const input = asObject(payload);
      const { id } = input;
      const { reviewId, bots, global, onConflict } = input;
      if (typeof id !== 'string' || typeof reviewId !== 'string')
        return invalidInput('Skill ID and reviewId are required');
      if (
        bots !== undefined &&
        (!Array.isArray(bots) ||
          bots.length > MAX_TARGET_BOTS ||
          !bots.every((slug) => typeof slug === 'string' && slug.length > 0))
      )
        return invalidInput('bots must be a list of Bot slugs');
      if (global !== undefined && typeof global !== 'boolean')
        return invalidInput('global must be a boolean');
      if (onConflict !== undefined && onConflict !== 'replace' && onConflict !== 'rename')
        return invalidInput('onConflict must be replace or rename');
      const slugs = [...new Set((bots ?? []) as string[])];
      if (slugs.length === 0 && global !== true)
        return invalidInput('Choose at least one Bot or global');
      const host = deps.marketplaceSkills;
      if (host === undefined) return failure('marketplace-unavailable');
      const review = reviews.get(reviewId);
      if (
        review === undefined ||
        review.expires < Date.now() ||
        (review.staged.skill.id !== id &&
          (!review.external || externalSkillReference(id)?.url !== review.staged.skill.htmlUrl))
      )
        return failure('review-expired', 'Review this Skill again before adding it.');
      const { staged, update } = review;
      if ((input.update === true) !== (update !== undefined))
        return failure(
          'invalid-input',
          'Use an update review only with the explicit update action.',
        );
      if (update !== undefined) {
        if (
          global === true
            ? update.target !== 'global' || slugs.length !== 0
            : slugs.length !== 1 || slugs[0] !== update.target
        )
          return failure('invalid-input', 'Select the target from the update review.');
        const dir = copyDirectory(update.target);
        const copy =
          dir === undefined
            ? undefined
            : (await addedMarketplaceSkills(dir, update.target)).find(
                (entry) => entry.name === update.name,
              );
        if (
          dir === undefined ||
          copy === undefined ||
          copy.hash !== update.hash ||
          copy.id !== staged.skill.id
        )
          return failure('skill-files-changed');
        const current = await diffSkillCopy(join(dir, update.name), staged).catch(() => undefined);
        if (current?.fingerprint !== update.fingerprint) return failure('skill-files-changed');
      }
      if (staged.verdict === 'blocked')
        return failure('skill-blocked', 'This Skill failed the safety scan.');
      if (global === true && !isHostOwner())
        return failure('permission-required', 'Only the Host owner may add Host Skills');
      const targets = slugs.map((slug) => ({ slug, target: botTarget(slug) }));
      const missing = targets.find((entry) => entry.target === undefined);
      if (missing !== undefined)
        return failure('bot-not-found', `Bot unavailable: ${missing.slug}`);
      const plan: {
        target: string;
        skillsDir: string;
        memoryDir?: string;
        name: string;
        replace: boolean;
      }[] = [];
      if (update !== undefined) {
        const skillsDir = copyDirectory(update.target);
        if (
          skillsDir === undefined ||
          !(await lstat(join(skillsDir, update.name)).catch(() => undefined))?.isDirectory()
        )
          return failure('skill-files-changed');
        const memoryDir =
          update.target === 'global' ? undefined : botTarget(update.target)?.memoryDir;
        plan.push({
          target: update.target,
          name: update.name,
          skillsDir,
          ...(memoryDir === undefined ? {} : { memoryDir }),
          replace: true,
        });
      }
      for (const { slug, target } of update === undefined ? targets : []) {
        const { memoryDir, skillsDir } = target!;
        const taken = await botHasSkill(memoryDir, skillsDir, staged.name);
        if (taken && onConflict === undefined)
          return failure('skill-exists', `${slug} already has a Skill named ${staged.name}`);
        const listed = await listBotSkills(memoryDir).catch(() => []);
        const active = listed.find((skill) => skill.name === staged.name);
        if (
          taken &&
          onConflict === 'replace' &&
          active?.path !== `.agents/skills/${staged.name}/SKILL.md`
        )
          return failure(
            'skill-exists',
            `${slug} uses a Skill named ${staged.name} from outside .agents/skills/${staged.name}; choose rename instead`,
          );
        const names = new Set(listed.map((skill) => skill.name));
        const name =
          taken && onConflict === 'rename'
            ? freeSkillName(
                staged.name,
                (candidate) => names.has(candidate) || skillExists(skillsDir, candidate),
              )
            : staged.name;
        plan.push({
          target: slug,
          skillsDir,
          memoryDir,
          name,
          replace: taken && onConflict === 'replace',
        });
      }
      if (global === true && update === undefined) {
        const taken = skillExists(host.hostSkillsDir, staged.name);
        if (taken && onConflict === undefined)
          return failure('skill-exists', `A Host Skill named ${staged.name} already exists`);
        plan.push({
          target: 'global',
          skillsDir: host.hostSkillsDir,
          replace: taken && onConflict === 'replace',
          name:
            taken && onConflict === 'rename'
              ? freeSkillName(staged.name, (candidate) =>
                  skillExists(host.hostSkillsDir, candidate),
                )
              : staged.name,
        });
      }
      const added: MarketplaceSkillAddResult['added'] = [];
      for (const step of plan) {
        let written: string | undefined;
        try {
          const path = await writeSkill(staged, step.skillsDir, step.name, {
            replace: step.replace,
            external: review.external,
          });
          written = step.replace ? undefined : path;
          if (step.memoryDir !== undefined) {
            const relative = `.agents/skills/${step.name}`;
            await commitMemoryPathsAsync(
              step.memoryDir,
              [relative],
              `skills: add ${step.name} from Marketplace (${staged.skill.upload?.author.id ?? staged.skill.fullName})`,
            );
            deps.skills?.invalidateMemory(step.target);
            added.push({ target: step.target, name: step.name, path: relative });
          } else {
            deps.skills?.invalidateHost();
            added.push({ target: 'global', name: step.name, path });
          }
          if (!review.external && update === undefined) host.receipt(staged.skill.id, step.target);
        } catch (error) {
          if (error instanceof SkillStageError && error.code === 'skill-exists')
            return failure(
              'skill-exists',
              `${step.target} already has a Skill named ${step.name}; added ${added.length} target(s) first`,
            );
          if (written !== undefined && step.memoryDir !== undefined)
            await rm(written, { recursive: true, force: true }).catch(() => undefined);
          deps.warn?.(
            JSON.stringify({
              module: 'marketplace-skill',
              initiator: 'client',
              phase: 'write-failed',
              reason: error instanceof Error ? error.name : 'unknown',
            }),
          );
          return failure(
            'skill-write-failed',
            `Adding ${staged.name} to ${step.target} failed after ${added.length} target(s)`,
          );
        }
      }
      const required = requiredSkillConnections(
        new TextDecoder().decode(staged.files.get('SKILL.md')),
      );
      const missingConnections = added
        .filter(({ target }) => target !== 'global')
        .map(({ target }) => {
          const granted = new Set(host.grantedConnections?.(target));
          return { target, services: required.filter((service) => !granted.has(service)) };
        })
        .filter(({ services }) => services.length > 0);
      return {
        ok: true,
        value: {
          name: staged.name,
          added,
          source: staged.skill.htmlUrl,
          ...(missingConnections.length === 0 ? {} : { missingConnections }),
        },
      };
    },
  };
  return methods;
}
