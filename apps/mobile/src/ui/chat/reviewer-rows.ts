import {
  reviewerRefusal,
  reviewerSource,
  type BotReviewer,
  type ReviewerRoute,
} from '@botharness/host-client/approval-reviewer';
import { turnTargetLabel } from '@botharness/host-client/turn-target';

import type { en } from '../../features/approvals/strings';

type ReviewerCopy = (typeof en)['reviewerModel'];

export interface ReviewerRow {
  kind: 'reviewer';
  key: string;
  choice: 'host' | 'bot' | 'model';
  title: string;
  detail?: string;
  selected: boolean;
}

function modelName(route: ReviewerRoute, models: BotReviewer['models']): string {
  return turnTargetLabel({ kind: 'dsh', provider: route.provider, model: route.model }, { models })
    .short;
}

function hostName(copy: ReviewerCopy, { host, models }: BotReviewer): string {
  if (host.follows === 'bot') return copy.followEach;
  if (host.follows === 'invalid' || host.available === false || host.model === null)
    return copy.followUnavailable;
  return modelName(host.model, models);
}

export function reviewerRows(copy: ReviewerCopy, reviewer: BotReviewer): ReviewerRow[] {
  const { override } = reviewer.bot;
  const picked = override === null || override === 'bot' ? undefined : override;
  return [
    {
      kind: 'reviewer',
      key: 'reviewer:host',
      choice: 'host',
      title: copy.follow(hostName(copy, reviewer)),
      selected: override === null,
    },
    {
      kind: 'reviewer',
      key: 'reviewer:bot',
      choice: 'bot',
      title: copy.own,
      selected: override === 'bot',
    },
    {
      kind: 'reviewer',
      key: 'reviewer:model',
      choice: 'model',
      title: copy.pick,
      ...(picked === undefined
        ? {}
        : {
            detail:
              reviewerSource(reviewer.bot) === 'picked'
                ? modelName(picked, reviewer.models)
                : copy.missing(modelName(picked, reviewer.models)),
          }),
      selected: picked !== undefined,
    },
  ];
}

export function reviewerSectionFooter(
  copy: ReviewerCopy,
  { bot, models }: BotReviewer,
): { text: string; tone?: 'warning' } {
  const source = reviewerSource(bot);
  const model = bot.effective.model;
  const text = copy.source[source](model === null ? copy.ownName : modelName(model, models));
  return source === 'fallback' || source === 'unavailable' ? { text, tone: 'warning' } : { text };
}

export function reviewerError(copy: ReviewerCopy, cause: unknown): Error {
  const refusal = reviewerRefusal(cause);
  return refusal === undefined
    ? cause instanceof Error
      ? cause
      : new Error(String(cause))
    : new Error(copy.refused[refusal], { cause });
}
