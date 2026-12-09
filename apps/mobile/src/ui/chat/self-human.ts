import { createContext } from 'react';
import {
  LOCAL_HUMAN,
  reactedByMe,
  type ConversationReaction,
} from '@botharness/host-client/conversation';

export const SelfHumanContext = createContext<string>(LOCAL_HUMAN);

export function myReactions(
  reactions: readonly ConversationReaction[] | undefined,
  self: string,
): Set<string> {
  return new Set(
    (reactions ?? [])
      .filter((reaction) => reactedByMe(reaction, self))
      .map((reaction) => reaction.emoji),
  );
}
