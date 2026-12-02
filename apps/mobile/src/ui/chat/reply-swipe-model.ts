import type { ConversationMessage } from '@botharness/host-client/conversation';
import { swipeReply } from '../design/tokens';

export const horizontalSwipeOwner = 'horizontal-swipe-owner';

export function replyTravel(translationX: number): number {
  'worklet';
  if (translationX <= 0) return 0;
  if (translationX <= swipeReply.reach) return translationX;
  return swipeReply.reach + (translationX - swipeReply.reach) / 4;
}

export function repliesAt(translationX: number): boolean {
  'worklet';
  return translationX >= swipeReply.commit;
}

export function replyable(message: ConversationMessage): boolean {
  return (
    message.author !== 'system' &&
    message.delivery === 'committed' &&
    message.welcome === undefined &&
    message.card === undefined &&
    message.activity === undefined
  );
}
