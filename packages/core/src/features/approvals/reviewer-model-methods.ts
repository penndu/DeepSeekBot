import type {
  WireApprovalReviewerModelView,
  WireBotApprovalReviewerModelView,
  WireBotApprovalReviewerOverride,
} from '@botharness/host-protocol/approval-reviewer-wire';
import { isModelRoute, type ModelRoute } from '../../models/presets.js';
import { OWNER_HUMAN_CONTEXT, type HumanContext } from '../../humans/context.js';
import { asObject, asSlug, invalidInput, unavailable } from '../../kernel/method-utils.js';
import { ownsBot } from '../../team-policy/bot-access.js';
import { TeamError } from '../../team-policy/error.js';
import { requireBotModel } from '../../team/models.js';
import { resolveReviewerOverride } from '../../workspaces/approval-reviewer.js';
import type { ApprovalReviewerSettings } from '../../workspaces/approval-reviewer-settings.js';
import type { PersonaBotRecord } from '../../bots/persona-bot.js';
import type { PersonaBotRegistry } from '../../bots/registry.js';
import type { ApprovalsBridgeDeps, ApprovalsBridgeMethods } from './methods.js';

function normalizedRoute(route: ModelRoute): ModelRoute {
  return {
    provider: route.provider.trim(),
    model: route.model.trim(),
    ...(route.reasoningEffort === undefined
      ? {}
      : { reasoningEffort: route.reasoningEffort.trim() }),
  };
}

export function createReviewerModelMethods(
  human: HumanContext,
  deps: ApprovalsBridgeDeps,
  registry: PersonaBotRegistry,
): Pick<
  ApprovalsBridgeMethods,
  | 'approvalReviewerModel'
  | 'approvalReviewerModelSet'
  | 'botApprovalReviewerModel'
  | 'botApprovalReviewerModelSet'
> {
  const setting = deps.approvalReviewer;
  const requireReviewer = () => {
    const owner = deps.team?.isOwner(human) ?? human.humanId === OWNER_HUMAN_CONTEXT.humanId;
    if (human.caller === 'bot' || (!owner && !deps.team))
      throw new TeamError('permission-required', undefined, { permission: 'approvals.reviewer' });
    if (!owner) deps.team?.roles.require(human, 'approvals.reviewer');
    return owner;
  };

  const requireRoute = (route: ModelRoute) => {
    deps.team?.roles.require(human, 'models.use');
    deps.team?.roles.requireModel(human, route);
  };

  const hostView = async (
    settings: ApprovalReviewerSettings,
  ): Promise<WireApprovalReviewerModelView> => {
    const model = settings.model();
    if (model.kind === 'bot') return { follows: 'bot', model: null };
    if (model.kind === 'invalid')
      return {
        follows: 'invalid',
        model: null,
        available: false,
        unavailableReason: 'The reviewer model setting cannot be read.',
      };
    const view = { follows: 'model' as const, model: model.route };
    if (!deps.modelCatalog) return view;
    try {
      await deps.modelCatalog.validate(model.route);
      return { ...view, available: true };
    } catch (error) {
      return {
        ...view,
        available: false,
        unavailableReason: error instanceof Error ? error.message : String(error),
      };
    }
  };

  const managedBot = (slug: string, owner: boolean) => {
    const bot = registry.get(slug);
    return bot &&
      (owner ||
        ownsBot(human, bot) ||
        deps.team?.roles.permissions(human).includes('bots.manageAll'))
      ? bot
      : undefined;
  };
  const botRoute = (bot: PersonaBotRecord) =>
    bot.modelPlan?.orchestrator ?? deps.defaultReviewerRoute?.();
  const botView = async (
    settings: ApprovalReviewerSettings,
    bot: PersonaBotRecord,
    override: WireBotApprovalReviewerOverride,
  ): Promise<WireBotApprovalReviewerModelView> => {
    const route = await resolveReviewerOverride(
      override,
      () => botRoute(bot),
      async (route) => {
        requireBotModel(deps.team, bot, route);
        await deps.modelCatalog?.validate(route);
      },
    );
    if (route !== undefined)
      return {
        override,
        effective: {
          follows: override === 'bot' ? 'bot' : 'model',
          model: route,
          available: true,
          source: 'bot',
        },
      };
    const host = await hostView(settings);
    return {
      override,
      effective: {
        ...host,
        model: host.follows === 'bot' ? (botRoute(bot) ?? null) : host.model,
        source: 'host',
      },
    };
  };

  return {
    async approvalReviewerModel() {
      requireReviewer();
      if (!setting) return unavailable();
      return { ok: true, value: await hostView(setting) };
    },
    async approvalReviewerModelSet(payload) {
      requireReviewer();
      if (!setting) return unavailable();
      const model = asObject(payload)['model'];
      if (model !== null && !isModelRoute(model))
        return invalidInput(
          'model must be {provider, model, reasoningEffort?}, or null to follow each Bot',
        );
      const route = model === null ? undefined : normalizedRoute(model);
      if (route) requireRoute(route);
      setting.setModel(route, human.humanId);
      return { ok: true, value: await hostView(setting) };
    },
    async botApprovalReviewerModel(payload) {
      const owner = requireReviewer();
      const slug = asSlug(payload);
      if (slug === undefined) return invalidInput('slug is required');
      const bot = managedBot(slug, owner);
      if (!bot) throw new TeamError('bot-not-found');
      if (!setting?.override) return unavailable();
      return { ok: true, value: await botView(setting, bot, setting.override(slug)) };
    },
    async botApprovalReviewerModelSet(payload) {
      const owner = requireReviewer();
      const slug = asSlug(payload);
      if (slug === undefined) return invalidInput('slug is required');
      const bot = managedBot(slug, owner);
      if (!bot) throw new TeamError('bot-not-found');
      if (!setting?.setOverride) return unavailable();
      const model = asObject(payload)['model'];
      if (model !== null && model !== 'bot' && !isModelRoute(model))
        return invalidInput(
          'model must be {provider, model, reasoningEffort?}, bot, or null to follow the Host',
        );
      const override = model === null || model === 'bot' ? model : normalizedRoute(model);
      const route = override === 'bot' ? botRoute(bot) : override;
      if (route) {
        requireRoute(route);
        requireBotModel(deps.team, bot, route);
      }
      setting.setOverride(slug, override, human.humanId);
      return { ok: true, value: await botView(setting, bot, override) };
    },
  };
}
