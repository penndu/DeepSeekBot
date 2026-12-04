import { SLUG_PATTERN } from '../../bots/slug.js';
import { parseBotCliArgs } from '../../kernel/cli-options.js';
import type { BridgeMethods } from '../../bridge/methods.js';
import type { BridgeResult } from '../../kernel/method-utils.js';
import type { PreparedTobOperation, TobCliCapability } from '../../kernel/tob-cli-operations.js';
import type { MarketplaceSkillReview } from '@botharness/host-protocol/marketplace-skill';
import { MARKETPLACE_SKILL_REVIEW_SCOPE } from '../marketplace/skill-add.js';
import { TobCliCommandError } from './cli-host-commands.js';
import type { TobCliAuthority } from './cli-runtime.js';

type SkillBridge = Pick<
  BridgeMethods,
  | 'marketplaceSkillList'
  | 'marketplaceSkillReview'
  | 'marketplaceSkillAdd'
  | 'marketplaceSkillAddCandidates'
>;

export const SKILL_CLI_CAPABILITIES: readonly TobCliCapability[] = [
  { command: 'market-skills-search', description: 'Search Tobs Marketplace Skills', write: false },
  {
    command: 'skills-add',
    description: 'Preview, then install a Skill onto this Bot after the Host scan',
    write: true,
  },
];

export function skillOnlyRefusal(slug: string): string {
  return `This Bot has no App management grant, so only Skill commands work here. Search with \`deepseekbot market skills search <query>\`. Preview a Skill or a GitHub/skills.sh link with \`deepseekbot skills add <id|url> --bot ${slug}\`, then install it with the same command plus \`--review <reviewId> --confirm\`. Other changes need the Owner.`;
}

const PREVIEW_TTL_MS = 30 * 60_000;
const MAX_PREVIEWS = 64;
const previews = new Map<string, { expires: number; review: MarketplaceSkillReview }>();
const previewKey = (bot: string, id: string, reviewId: string) =>
  JSON.stringify([bot, id, reviewId]);

function value<T>(result: BridgeResult<T>): T {
  if (!result.ok) throw new TobCliCommandError(result.error.code, result.error.message);
  return result.value;
}

export function skillCliRequest(command: string, input: Record<string, unknown>) {
  if (command !== 'cli' || !Array.isArray(input.argv)) return undefined;
  const [name] = input.argv;
  if (!['market-skills-search', 'skills-add'].includes(name)) return undefined;
  if (
    input.argv.length > 16 ||
    !input.argv.every((arg) => typeof arg === 'string' && arg.length <= 512)
  )
    throw new TobCliCommandError('usage', 'Invalid Skill CLI arguments.');
  let parsed: ReturnType<typeof parseBotCliArgs>;
  try {
    parsed = parseBotCliArgs(input.argv);
  } catch {
    throw new TobCliCommandError('usage', 'Invalid Skill CLI options.');
  }
  const [, id, ...extra] = parsed.positionals;
  const { values } = parsed;
  const search = name === 'market-skills-search';
  const allowed = search
    ? ['timeout']
    : ['bot', 'global', 'timeout', 'on-conflict', 'review', 'confirm'];
  if (!id || extra.length || Object.keys(values).some((key) => !allowed.includes(key)))
    throw new TobCliCommandError(
      'usage',
      'Use market skills search <query> or skills add <id|url> (--bot <slug> | --global) [--review <id> --confirm].',
    );
  if (search) return { kind: 'search' as const, q: id };
  const { bot, global, 'on-conflict': onConflict, review, confirm } = values;
  if ((confirm === true) !== (review !== undefined))
    throw new TobCliCommandError(
      'usage',
      'skills add without flags previews the Skill. Install with --review <reviewId> --confirm from that preview.',
    );
  if (
    Boolean(bot) === (global === true) ||
    (bot !== undefined && !SLUG_PATTERN.test(bot)) ||
    (onConflict !== undefined && onConflict !== 'replace' && onConflict !== 'rename')
  )
    throw new TobCliCommandError(
      'usage',
      'Choose one Bot or --global. Conflicts require replace or rename.',
    );
  return {
    kind: 'add' as const,
    id,
    target: bot ?? 'global',
    bot,
    onConflict,
    reviewId: confirm === true ? review : undefined,
  };
}

export async function prepareSkillCliOperation(
  request: NonNullable<ReturnType<typeof skillCliRequest>>,
  { bridge, bot, authority }: { bridge: SkillBridge; bot: string; authority: TobCliAuthority },
): Promise<PreparedTobOperation> {
  authority();
  if (request.kind === 'search') {
    return {
      completed: true,
      run: async (guard) => {
        guard();
        authority();
        return value(await bridge.marketplaceSkillList({ q: request.q }));
      },
    };
  }
  const candidates = value(bridge.marketplaceSkillAddCandidates({}));
  const global = request.bot === undefined;
  if (global ? !candidates.global : !candidates.bots.some(({ slug }) => slug === request.bot))
    throw new TobCliCommandError(
      'permission-required',
      'The Bot owner cannot install a Skill at this target.',
    );
  if (request.reviewId === undefined)
    return {
      completed: true,
      run: async (guard) => {
        guard();
        authority();
        const review = value(
          await bridge.marketplaceSkillReview({
            id: request.id,
            [MARKETPLACE_SKILL_REVIEW_SCOPE]: `bot:${bot}`,
          }),
        );
        authority();
        const now = Date.now();
        for (const [key, entry] of previews) if (entry.expires <= now) previews.delete(key);
        while (previews.size >= MAX_PREVIEWS) previews.delete(previews.keys().next().value!);
        previews.set(previewKey(bot, request.id, review.reviewId), {
          expires: now + PREVIEW_TTL_MS,
          review,
        });
        return {
          review,
          next: 'Nothing was installed. Tell the Human what the scan found, then repeat with --review <reviewId> --confirm to install exactly this review.',
        };
      },
    };
  const key = previewKey(bot, request.id, request.reviewId);
  const preview = previews.get(key);
  if (preview === undefined || preview.expires <= Date.now())
    throw new TobCliCommandError(
      'review-expired',
      'Preview this Skill with skills add first, then confirm the reviewId it returned.',
    );
  const { review } = preview;
  if (review.verdict === 'blocked')
    throw new TobCliCommandError('skill-blocked', 'The Skill failed its safety scan.');
  const source =
    review.skill.upload === undefined
      ? review.skill.htmlUrl
      : `Tobs Marketplace (${review.skill.upload.author.name})`;
  const hardGuard =
    global ||
    request.bot !== bot ||
    review.verdict !== 'clean' ||
    request.onConflict === 'replace' ||
    !authority.ownerDm;
  const run = async (guard: () => void, beforeEffect?: () => void) => {
    guard();
    authority();
    if (beforeEffect === undefined)
      throw new TobCliCommandError('permission-required', 'Owner approval required.');
    beforeEffect();
    previews.delete(key);
    const installed = value(
      await bridge.marketplaceSkillAdd({
        id: review.skill.id,
        reviewId: review.reviewId,
        [MARKETPLACE_SKILL_REVIEW_SCOPE]: `bot:${bot}`,
        ...(global ? { global: true } : { bots: [request.bot] }),
        onConflict: request.onConflict,
      }),
    );
    const names = installed.added.map(({ name, target }) => `${name} (${target})`).join(', ');
    const missing = installed.missingConnections
      ?.map(({ target, services }) => `${target}: ${services.join(', ')}`)
      .join('; ');
    return {
      ...installed,
      source,
      verdict: review.verdict,
      chatReport: `Added ${names} from ${source}.${missing ? ` Missing App connections for ${missing}.` : ''}`,
    };
  };
  return {
    proposal: {
      command: 'skills-add',
      target: request.target,
      ...(hardGuard ? { explicitApproval: true as const } : {}),
      previousValue: null,
      patch: {
        source,
        name: review.name ?? review.skill.name,
        hash: review.hash,
        verdict: review.verdict,
        findings: review.findings,
        scripts: review.scripts,
        files: review.files,
        global,
        ...(request.onConflict === undefined ? {} : { onConflict: request.onConflict }),
      },
    },
    run,
  };
}
