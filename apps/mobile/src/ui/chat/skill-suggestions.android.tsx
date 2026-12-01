import { useContext } from 'react';

import { useStrings } from '../strings';
import { MessageIdentities } from './message-identities';
import type { SkillOption } from './skill-draft';
import { SkillOwnerMark, skillOwnerName } from './skill-owner';
import { SuggestionMenu } from './suggestion-menu.android';

const ICON = 24;

export function SkillSuggestions({
  options,
  onChoose,
}: {
  options: readonly SkillOption[];
  onChoose(option: SkillOption): void;
}) {
  const t = useStrings();
  const { host } = useContext(MessageIdentities);
  if (options.length === 0) return null;
  return (
    <SuggestionMenu
      label={t.skillSuggestions}
      testID="skill-suggestions"
      items={options.map((option) => {
        const owner = skillOwnerName(option, host?.name ?? t.skillOwnerHost);
        return {
          key: `${option.owner.kind}:${owner}:${option.name}`,
          label: `/${option.name} · ${owner}`,
          detail: option.description === '' ? undefined : option.description,
          accessibilityLabel: t.skillOption(option.name, owner),
          testID: `skill-option-${option.name}`,
          icon: <SkillOwnerMark option={option} size={ICON} />,
          onPress: () => onChoose(option),
        };
      })}
    />
  );
}
