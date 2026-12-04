import { Button, Host, Image, Menu, Section } from '@expo/ui/swift-ui';
import {
  accessibilityAddTraits,
  accessibilityIdentifier,
  accessibilityLabel,
  buttonStyle,
  dynamicTypeSize,
  font,
  foregroundStyle,
  frame,
  tint,
} from '@expo/ui/swift-ui/modifiers';
import { useDesignTheme } from '../../ui/design/theme';
import { useStrings } from '../../ui/strings';
import type { SessionOptionsMenuProps } from './session-options-menu';
import { systemGlass } from '../../ui/surface/system-surface';
import { glassShape } from '../../ui/surface/glass-modifiers.ios';

export function SessionOptionsMenu({ active, groups, onReset }: SessionOptionsMenuProps) {
  const strings = useStrings();
  const t = strings.hostSessions;
  const theme = useDesignTheme();
  const glass = systemGlass();
  return (
    <Host key={theme.scheme} colorScheme={theme.scheme} matchContents>
      <Menu
        label={
          <Image
            systemName="line.3.horizontal.decrease"
            modifiers={[
              font({ textStyle: 'body', weight: 'medium' }),
              dynamicTypeSize({ max: 'xxxLarge' }),
              foregroundStyle(active ? theme.color.accent : theme.color.fg),
              frame({ width: theme.touch, height: theme.touch }),
            ]}
          />
        }
        modifiers={[
          buttonStyle('plain'),
          tint(theme.color.fg),
          ...glassShape(glass, { shape: 'circle', interactive: true }),
          accessibilityLabel(t.options),
          accessibilityAddTraits(active ? ['isSelected'] : []),
          accessibilityIdentifier('session-drawer-options'),
        ]}
      >
        {groups.map((group) => (
          <Section key={group.id} title={group.label}>
            {group.choices.map((choice) => (
              <Button
                key={choice.id}
                label={choice.label}
                {...(choice.id === group.selected ? { systemImage: 'checkmark' } : {})}
                onPress={choice.select}
              />
            ))}
          </Section>
        ))}
        {active ? (
          <Section>
            <Button label={strings.activityReset} onPress={onReset} />
          </Section>
        ) : null}
      </Menu>
    </Host>
  );
}
