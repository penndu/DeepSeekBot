import {
  MessagingProviderError,
  type MessagingReceipt,
  type MessagingReplyRoute,
} from '../provider.js';
import type {
  ApprovalSurface,
  InteractionPresenter,
  QuestionSurface,
  Sent,
  SurfaceContext,
} from './presenter.js';
import { approvalReference, renderApprovalText } from './text-approvals.js';
import { renderQuestionText } from './text-answers.js';

const replyRoute = (
  route: MessagingReplyRoute | MessagingReceipt,
  actorId: string,
): MessagingReplyRoute =>
  'actorId' in route
    ? route
    : { messageId: route.messageId, conversationId: route.conversationId, actorId };

async function sendText(
  context: SurfaceContext,
  input: Parameters<ApprovalSurface>[0] | Parameters<QuestionSurface>[0],
  text: string,
): Promise<Sent> {
  if (!input.beforeSend()) throw new MessagingProviderError('request-expired', 'not-started');
  const route =
    (input.update ? input.replyTo : undefined) ??
    replyRoute(input.route, context.paired?.actorId ?? '');
  const result = await context.provider.reply!({
    accountRef: input.accountRef,
    fingerprint: input.fingerprint,
    route,
    text,
    signal: input.signal,
    beforeSend: input.beforeSend,
    standalone: true,
  });
  if (input.update) return { updated: true };
  if (!result.receipt) throw new MessagingProviderError('provider-result-unknown', 'unknown');
  return { sent: true, receipt: result.receipt, replyTo: route };
}

const settled = (detail: string, reference: string) => `${detail.split('\n')[0]}\n#${reference}`;

function approvalText(context: SurfaceContext): ApprovalSurface | undefined {
  if (!context.provider.reply) return undefined;
  return async (input) => {
    if (input.card.kind === 'pairing')
      throw new MessagingProviderError('capability-unavailable', 'not-started');
    const reference = approvalReference(input.card.requestId);
    if (input.update && input.card.status === 'pending') return { updated: true };
    return sendText(
      context,
      input,
      input.update
        ? settled(input.card.detail, reference)
        : renderApprovalText(input.card, reference),
    );
  };
}

const QUESTION_STATUS = {
  pending: '',
  answered: 'Answered / 已回答',
  cancelled: 'Cancelled / 已取消',
  expired: 'Expired / 已过期',
  'web-required': 'Answer not confirmed; check in Web / 回答结果未确认，请在 Web 核对',
} as const;

function questionText(context: SurfaceContext): QuestionSurface | undefined {
  if (!context.provider.reply) return undefined;
  return async ({ notice, ...input }) => {
    if (input.update && input.card.status === 'pending' && !notice) return { updated: true };
    return sendText(
      context,
      input,
      input.update
        ? [
            ...(input.card.status === 'pending' ? [] : [QUESTION_STATUS[input.card.status]]),
            ...(input.card.status === 'answered' || input.card.status === 'pending'
              ? [input.card.detail]
              : []),
            `#${input.card.reference}`,
          ].join('\n')
        : renderQuestionText(input.card.questions, input.card.reference),
    );
  };
}

export const textPresenter: InteractionPresenter = {
  tier: 'text',
  approval: approvalText,
  question: questionText,
};
