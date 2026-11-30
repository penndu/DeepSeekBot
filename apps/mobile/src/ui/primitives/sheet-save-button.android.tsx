import { Host } from '@expo/ui';
import { FilledIconButton, Icon } from '@expo/ui/jetpack-compose';
import { defaultMinSize, semantics, testID } from '@expo/ui/jetpack-compose/modifiers';
import { hostTheme } from '../design/material-tokens';
import { useDesignTheme } from '../design/theme';
import { InlineLoadingIndicator } from './inline-loading-indicator.android';
import type { SheetSaveButtonProps } from './sheet-save-button';

export function SheetSaveButton(props: SheetSaveButtonProps) {
  const theme = useDesignTheme();
  return (
    <Host matchContents {...hostTheme(theme)}>
      <FilledIconButton
        enabled={!props.disabled && !props.busy}
        onClick={props.onPress}
        colors={{ containerColor: theme.color.accent, contentColor: theme.color.onAccent }}
        modifiers={[
          defaultMinSize({ minWidth: theme.touch, minHeight: theme.touch }),
          semantics({ contentDescription: props.label }),
          testID(props.testID),
        ]}
      >
        {props.busy ? (
          <InlineLoadingIndicator />
        ) : (
          <Icon
            source={require('../../../assets/toolbar/check.png')}
            size={theme.type.title.line}
          />
        )}
      </FilledIconButton>
    </Host>
  );
}
