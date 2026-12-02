import { z } from 'zod';
import type { PersonaBotRecord } from '../../bots/persona-bot.js';
import type { HumanContext } from '../../humans/context.js';
import {
  BOT_OVERRIDE_SECTIONS,
  type BotOverrideSection,
} from '../../kernel/bot-override-sections.js';
import { invalidInput, type BridgeResult } from '../../kernel/method-utils.js';
import type { ApprovalReviewerSettings } from '../../workspaces/approval-reviewer-settings.js';
import { INHERIT_APPROVAL_TEMPLATE } from '../../workspaces/approval-templates.js';

export interface BotOverridesView {
  section: BotOverrideSection;
  bots: { slug: string; displayName: string }[];
}

export interface BotOverridesBridgeContext {
  deps: {
    registry: { list(): PersonaBotRecord[] };
    connectors?: { forBot(slug: string): readonly unknown[] };
    approvalReviewer?: Pick<ApprovalReviewerSettings, 'override'>;
  };
  human: HumanContext;
  isHostOwner(): boolean;
}

export type BotOverridesMethods = {
  botOverrides(payload: unknown): BridgeResult<BotOverridesView>;
};

const input = z.object({ section: z.enum(BOT_OVERRIDE_SECTIONS) }).strict();
const filled = (value: object | undefined) => value !== undefined && Object.keys(value).length > 0;

export function createBotOverridesMethods({
  deps,
  human,
  isHostOwner,
}: BotOverridesBridgeContext): BotOverridesMethods {
  const overrides: Record<BotOverrideSection, (bot: PersonaBotRecord) => boolean> = {
    approvals: (bot) =>
      bot.approvalTemplate !== INHERIT_APPROVAL_TEMPLATE ||
      (deps.approvalReviewer?.override?.(bot.slug) ?? null) !== null,
    prompts: (bot) =>
      bot.promptPreset !== undefined || filled(bot.promptOverrides) || filled(bot.promptLimits),
    voice: (bot) => bot.voice !== undefined || bot.asr !== undefined,
    connectors: (bot) => (deps.connectors?.forBot(bot.slug).length ?? 0) > 0,
    loadouts: (bot) => bot.preset !== undefined,
  };
  return {
    botOverrides(payload) {
      const parsed = input.safeParse(payload);
      if (!parsed.success)
        return invalidInput(`section must be one of ${BOT_OVERRIDE_SECTIONS.join(', ')}`);
      const { section } = parsed.data;
      if (human.caller === 'bot' || (section !== 'loadouts' && !isHostOwner()))
        return {
          ok: false,
          error: {
            code: 'permission-required',
            message: 'Only a Human who can open this Host setting can read it',
            details: { permission: section === 'loadouts' ? 'models.configure' : 'owner' },
          },
        };
      return {
        ok: true,
        value: {
          section,
          bots: deps.registry
            .list()
            .filter(overrides[section])
            .map(({ slug, displayName }) => ({ slug, displayName }))
            .sort(
              (a, b) => a.displayName.localeCompare(b.displayName) || a.slug.localeCompare(b.slug),
            ),
        },
      };
    },
  };
}
