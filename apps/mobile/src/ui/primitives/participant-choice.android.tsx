import { Checkbox, Host, Row, Text } from '@expo/ui/jetpack-compose';
import {
  defaultMinSize,
  fillMaxWidth,
  toggleable,
  weight,
  testID,
} from '@expo/ui/jetpack-compose/modifiers';
import { hostTheme } from '../design/material-tokens';
import { useDesignTheme } from '../design/theme';
import type { ParticipantChoiceProps } from './participant-choice';
export function ParticipantChoice({
  id,
  label,
  checked,
  disabled,
  onChange,
}: ParticipantChoiceProps) {
  const theme = useDesignTheme();
  return (
    <Host matchContents={{ vertical: true }} {...hostTheme(theme)}>
      <Row
        verticalAlignment="center"
        modifiers={[
          fillMaxWidth(),
          defaultMinSize({ minHeight: theme.touch }),
          testID(`create-channel-bot-${id}`),
          toggleable(checked, onChange, { role: 'checkbox', enabled: !disabled }),
        ]}
      >
        <Checkbox value={checked} enabled={!disabled} />
        <Text modifiers={[weight(1)]}>{label}</Text>
      </Row>
    </Host>
  );
}
