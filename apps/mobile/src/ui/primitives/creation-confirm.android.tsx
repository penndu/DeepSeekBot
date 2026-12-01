import { Host, Icon, IconButton } from '@expo/ui/jetpack-compose';
import { defaultMinSize, semantics, testID } from '@expo/ui/jetpack-compose/modifiers';
import { hostTheme } from '../design/material-tokens';
import { useDesignTheme } from '../design/theme';
import type { CreationConfirmProps } from './creation-confirm';
import { InlineLoadingIndicator } from './inline-loading-indicator.android';

export function CreationConfirm(props: CreationConfirmProps) {
  const theme = useDesignTheme();
  return (
    <Host matchContents {...hostTheme(theme)}>
      <IconButton
        enabled={!props.disabled && !props.busy}
        onClick={props.onPress}
        colors={{ contentColor: theme.color.accent }}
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
      </IconButton>
    </Host>
  );
}
