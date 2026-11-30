import type { MessagingProvider, MessagingReceipt, MessagingReplyRoute } from '../provider.js';

type ApprovalSend = NonNullable<MessagingProvider['approvalCard']>;
type QuestionSend = NonNullable<MessagingProvider['questionCard']>;
export type Sent = {
  sent?: true;
  updated?: true;
  receipt?: MessagingReceipt;
  replyTo?: MessagingReplyRoute;
};
export type ApprovalSurface = (
  input: Parameters<ApprovalSend>[0] & { replyTo?: MessagingReplyRoute },
) => Promise<Sent>;
export type QuestionSurface = (
  input: Parameters<QuestionSend>[0] & { notice?: true; replyTo?: MessagingReplyRoute },
) => Promise<Sent>;
export interface SurfaceContext {
  provider: MessagingProvider;
  identity: { platform: string };
  paired?: { actorId: string };
}

export interface InteractionPresenter {
  tier: 'card' | 'buttons' | 'text';
  approval(context: SurfaceContext): ApprovalSurface | undefined;
  question(context: SurfaceContext): QuestionSurface | undefined;
}
