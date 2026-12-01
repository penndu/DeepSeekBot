import { BotAvatar } from '../bot-avatar';
import { useDesignTheme } from '../design/theme';
import { SystemSymbol } from '../primitives/system-symbol';
import { useStrings } from '../strings';
import type { MentionCandidate } from './mention-draft';
import { SuggestionMenu } from './suggestion-menu.android';

const AVATAR = 24;

export function MentionSuggestions({
  candidates,
  onChoose,
}: {
  candidates: readonly MentionCandidate[];
  onChoose(candidate: MentionCandidate): void;
}) {
  const t = useStrings();
  const theme = useDesignTheme();
  if (candidates.length === 0) return null;
  return (
    <SuggestionMenu
      label={t.mentionSuggestions}
      testID="mention-suggestions"
      items={candidates.map((candidate) => {
        const bot = candidate.kind === 'bot';
        const name = bot ? candidate.bot.displayName : candidate.label;
        const detail = bot ? undefined : t.mentionAllHint(candidate.preview.recipients.length);
        return {
          key: bot ? candidate.bot.slug : 'all',
          label: name,
          detail,
          accessibilityLabel: `@${name}`,
          testID: `mention-option-${bot ? candidate.bot.slug : 'all'}`,
          icon: bot ? (
            <BotAvatar bot={candidate.bot} size={AVATAR} ring={false} />
          ) : (
            <SystemSymbol
              name={{ ios: 'at', android: 'alternate_email' }}
              color={theme.color.muted}
              size={AVATAR}
            />
          ),
          onPress: () => onChoose(candidate),
        };
      })}
    />
  );
}
