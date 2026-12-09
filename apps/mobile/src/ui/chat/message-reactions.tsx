import { useContext, useState } from 'react';
import { View } from 'react-native';

import { reactedByMe, type ConversationReaction } from '@botharness/host-client/conversation';
import { Pressable } from '../primitives/press';
import { edge, space } from '../design/tokens';
import { capsuleRadius } from '../design/large-text-fallback';
import { useDesignTheme } from '../design/theme';
import { Text } from '../primitives/text';
import { useStrings, t } from '../strings';
import { BADGE_HEIGHT } from './bubble-shape';
import { PopIn } from './pop-in';
import { shownReactions } from './reaction-presence';
import { ReplyPeopleContext, type ReplyPeople } from './reply-author';
import { SelfHumanContext } from './self-human';

export function reactionSummary(
  reaction: ConversationReaction,
  self: string,
  botName: (id: string) => string,
  people: ReplyPeople | undefined,
): string {
  const names = reaction.actors.map((actor) =>
    actor.kind === 'bot'
      ? botName(actor.id)
      : actor.id === self
        ? t.reactionYou
        : people?.find((member) => member.humanId === actor.id)?.displayName || t.reply.member,
  );
  return t.reactionSummary(names.join(t.reactionSeparator), reaction.emoji);
}

export function ReactionChips({
  reactions,
  still,
  human,
  botName,
  onToggle,
}: {
  reactions: readonly ConversationReaction[];
  still?: Set<string>;
  human: boolean;
  botName: (id: string) => string;
  onToggle?: (emoji: string, active: boolean) => void;
}) {
  const t = useStrings();
  const theme = useDesignTheme();
  const self = useContext(SelfHumanContext);
  const people = useContext(ReplyPeopleContext);
  const slop = Math.max(0, (theme.touch - BADGE_HEIGHT) / 2);
  const [shown, setShown] = useState(reactions);
  const next = shownReactions(shown, reactions);
  if (next !== shown) setShown(next);
  const live = new Set(reactions.map((reaction) => reaction.emoji));
  if (next.length === 0) return null;
  return (
    <View
      style={{
        flexDirection: human ? 'row-reverse' : 'row',
        gap: space.x1,
      }}
    >
      {next.map((reaction) => {
        const mine = reactedByMe(reaction, self);
        const present = live.has(reaction.emoji);
        return (
          <PopIn
            key={reaction.emoji}
            enabled={still?.has(reaction.emoji) !== true}
            show={present}
            onHidden={() => {
              still?.delete(reaction.emoji);
              setShown((current) => current.filter((item) => item.emoji !== reaction.emoji));
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={reactionSummary(reaction, self, botName, people)}
              accessibilityHint={mine ? t.unreact(reaction.emoji) : t.react(reaction.emoji)}
              accessibilityState={{ selected: mine }}
              disabled={onToggle === undefined || !present}
              hitSlop={{ top: slop, bottom: slop }}
              onPress={() => onToggle?.(reaction.emoji, !mine)}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.x2,
                paddingHorizontal: space.x4,
                minHeight: BADGE_HEIGHT,
                borderRadius: capsuleRadius(theme.fontScale),
                borderWidth: edge.focus,
                borderColor: theme.color.base,
                backgroundColor: mine
                  ? theme.layer.raised.chosen
                  : pressed
                    ? theme.layer.raised.pressed
                    : theme.layer.raised.fill,
              })}
            >
              <Text variant="meta">{reaction.emoji}</Text>
              <Text variant="meta" tone={mine ? 'fg' : 'muted'} strong={mine}>
                {String(reaction.actors.length)}
              </Text>
            </Pressable>
          </PopIn>
        );
      })}
    </View>
  );
}
