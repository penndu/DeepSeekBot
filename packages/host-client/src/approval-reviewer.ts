import type {
  WireApprovalReviewerModelView,
  WireApprovalReviewerRoute,
  WireBotApprovalReviewerModelView,
  WireBotApprovalReviewerOverride,
} from '@botharness/host-protocol/approval-reviewer-wire';
import { answer, optional, record, text, type HostCall } from './host-answer';
import type { ModelCatalogEntry } from './model-catalog';
import { loadModelCatalog } from './model-plans';

export const MANAGE_REVIEWER = 'approvals.reviewer';

export type {
  WireApprovalReviewerModelView as HostReviewerView,
  WireApprovalReviewerRoute as ReviewerRoute,
  WireBotApprovalReviewerModelView as BotReviewerView,
  WireBotApprovalReviewerOverride as BotReviewerOverride,
};

export interface BotReviewer {
  bot: WireBotApprovalReviewerModelView;
  host: WireApprovalReviewerModelView;
  models: ModelCatalogEntry[];
}

function isRoute(value: unknown): value is WireApprovalReviewerRoute {
  const route = record(value);
  return (
    text(route?.['provider']) && text(route['model']) && optional(route['reasoningEffort'], text)
  );
}

function isReviewerView(value: unknown): value is WireApprovalReviewerModelView {
  const view = record(value);
  const follows = view?.['follows'];
  return (
    view !== undefined &&
    (follows === 'bot' || follows === 'model' || follows === 'invalid') &&
    (view['model'] === null || isRoute(view['model'])) &&
    optional(view['available'], (available) => typeof available === 'boolean') &&
    optional(view['unavailableReason'], text)
  );
}

function isBotReviewerView(value: unknown): value is WireBotApprovalReviewerModelView {
  const view = record(value);
  const override = view?.['override'];
  const source = record(view?.['effective'])?.['source'];
  return (
    view !== undefined &&
    (override === null || override === 'bot' || isRoute(override)) &&
    isReviewerView(view['effective']) &&
    (source === 'host' || source === 'bot')
  );
}

export async function readHostReviewer(host: HostCall): Promise<WireApprovalReviewerModelView> {
  return answer(
    await host.call('approvalReviewerModel', {}),
    isReviewerView,
    'approvalReviewerModel',
  );
}

export async function setHostReviewer(
  host: HostCall,
  model: WireApprovalReviewerRoute | null,
): Promise<WireApprovalReviewerModelView> {
  return answer(
    await host.call('approvalReviewerModelSet', { model }),
    isReviewerView,
    'approvalReviewerModelSet',
  );
}

export async function readBotReviewer(
  host: HostCall,
  slug: string,
): Promise<WireBotApprovalReviewerModelView> {
  return answer(
    await host.call('botApprovalReviewerModel', { slug }),
    isBotReviewerView,
    'botApprovalReviewerModel',
  );
}

export async function setBotReviewer(
  host: HostCall,
  slug: string,
  model: WireBotApprovalReviewerOverride,
): Promise<WireBotApprovalReviewerModelView> {
  return answer(
    await host.call('botApprovalReviewerModelSet', { slug, model }),
    isBotReviewerView,
    'botApprovalReviewerModelSet',
  );
}

const HIDDEN = new Set([
  'permission-required',
  'bot-not-found',
  'gateway/method-not-found',
  'method-not-found',
  'not-supported',
]);

function errorCode(error: unknown): string | undefined {
  const code = record(error)?.['code'];
  return typeof code === 'string' ? code : undefined;
}

export function reviewerHidden(error: unknown): boolean {
  const code = errorCode(error);
  return code !== undefined && HIDDEN.has(code);
}

export async function loadBotReviewer(
  host: HostCall,
  slug: string,
): Promise<BotReviewer | undefined> {
  try {
    const bot = await readBotReviewer(host, slug);
    const [view, catalog] = await Promise.all([readHostReviewer(host), loadModelCatalog(host)]);
    return { bot, host: view, models: catalog.models };
  } catch (error) {
    if (reviewerHidden(error)) return undefined;
    throw error;
  }
}

export type ReviewerRefusal = 'permission' | 'models' | 'model' | 'bot';

export function reviewerRefusal(error: unknown): ReviewerRefusal | undefined {
  const code = errorCode(error);
  if (code === 'permission-required')
    return record(record(error)?.['details'])?.['permission'] === 'models.use'
      ? 'models'
      : 'permission';
  if (code === 'model-not-allowed') return 'model';
  return code === 'bot-not-found' ? 'bot' : undefined;
}

export function reviewerRevoked(error: unknown): boolean {
  const refusal = reviewerRefusal(error);
  return refusal === 'permission' || refusal === 'bot';
}

export type ReviewerSource = 'host' | 'own' | 'picked' | 'fallback' | 'unavailable';

export function reviewerSource({ override, effective }: BotReviewer['bot']): ReviewerSource {
  if (effective.follows === 'invalid' || effective.available === false) return 'unavailable';
  if (effective.source === 'bot') return override === 'bot' ? 'own' : 'picked';
  return override === null ? 'host' : 'fallback';
}
