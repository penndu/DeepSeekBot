import { isMessagingPlatform, messagingPlatform } from '../platforms/index.js';
import { MessagingProviderError } from '../provider.js';
import type {
  ApprovalSurface,
  InteractionPresenter,
  QuestionSurface,
  SurfaceContext,
} from './presenter.js';
import { textPresenter } from './text-presenter.js';

const cards = (context: SurfaceContext) =>
  isMessagingPlatform(context.identity.platform) &&
  !!messagingPlatform(context.identity.platform).features.cards;

const cardPresenter: InteractionPresenter = {
  tier: 'card',
  approval(context) {
    const card = context.provider.approvalCard;
    return card && cards(context)
      ? ({ replyTo: _replyTo, ...input }) => card.call(context.provider, input)
      : undefined;
  },
  question(context) {
    const card = context.provider.questionCard;
    return card && cards(context)
      ? ({ notice: _notice, replyTo: _replyTo, ...input }) => card.call(context.provider, input)
      : undefined;
  },
};

const PRESENTERS: readonly InteractionPresenter[] = [cardPresenter, textPresenter];

function withFallback<I extends { card: object }, R>(
  surfaces: ((input: I) => Promise<R>)[],
): ((input: I) => Promise<R>) | undefined {
  const [first, ...rest] = surfaces;
  const fallback = rest.length > 0 ? withFallback(rest) : undefined;
  if (!first || !fallback) return first;
  return async (input) => {
    try {
      return await first(input);
    } catch (error) {
      if (
        ('kind' in input.card && input.card.kind === 'pairing') ||
        !(error instanceof MessagingProviderError) ||
        error.code !== 'capability-unavailable' ||
        error.disposition !== 'not-started'
      )
        throw error;
      return fallback(input);
    }
  };
}

const present = <T>(surface: (presenter: InteractionPresenter) => T | undefined): T[] =>
  PRESENTERS.flatMap((presenter) => surface(presenter) ?? []);

export function approvalSurface(context: SurfaceContext): ApprovalSurface | undefined {
  return withFallback(present((presenter) => presenter.approval(context)));
}

export function questionSurface(context: SurfaceContext): QuestionSurface | undefined {
  return withFallback(present((presenter) => presenter.question(context)));
}
