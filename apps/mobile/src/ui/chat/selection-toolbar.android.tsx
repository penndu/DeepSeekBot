import { Host, HorizontalFloatingToolbar, Row } from '@expo/ui/jetpack-compose';
import { testID } from '@expo/ui/jetpack-compose/modifiers';
import { use } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { hostTheme } from '../design/material-tokens';
import { useDesignTheme } from '../design/theme';
import { floatingToolbar, materialIconButton, space } from '../design/tokens';
import { ChatIslandInset } from '../primitives/chat-keyboard';
import { MaterialIconButton } from '../primitives/material-icon-button.android';
import { useStrings } from '../strings';
import type { SelectionToolbarProps } from './selection-toolbar';

const icons = {
  copy: require('../../../assets/row-icons/copy.xml'),
  share: require('../../../assets/row-icons/share.xml'),
  reply: require('../../../assets/row-icons/reply.xml'),
  feedback: require('../../../assets/row-icons/feedback.xml'),
};

export function SelectionToolbar({
  count,
  onCopy,
  onScreenshot,
  reply,
  feedback,
}: SelectionToolbarProps) {
  const t = useStrings();
  const theme = useDesignTheme();
  const insets = useSafeAreaInsets();
  const island = use(ChatIslandInset);
  const rest = insets.bottom + floatingToolbar.margin;
  const actions = [
    ...(reply === undefined
      ? []
      : [{ key: 'reply', label: t.reply.action, icon: icons.reply, onPress: reply.onPress }]),
    { key: 'copy', label: t.copy, icon: icons.copy, onPress: count > 0 ? onCopy : undefined },
    {
      key: 'screenshot',
      label: t.feedback.screenshot,
      icon: icons.share,
      onPress: count > 0 ? onScreenshot : undefined,
    },
    ...(feedback === undefined
      ? []
      : [
          {
            key: 'feedback',
            label: t.messageSelection.feedback,
            icon: icons.feedback,
            onPress: feedback.onPress,
          },
        ]),
  ];
  return (
    <View
      style={{
        alignItems: 'center',
        paddingTop: space.x3,
        ...(island > rest ? { marginBottom: rest - island } : { paddingBottom: rest }),
      }}
    >
      <Host matchContents {...hostTheme(theme)} ignoreSafeAreaKeyboardInsets>
        <HorizontalFloatingToolbar
          colors={{
            toolbarContainerColor: theme.tone.field.fill,
            toolbarContentColor: theme.tone.field.ink,
          }}
          modifiers={[testID('selection-toolbar')]}
        >
          <Row horizontalArrangement={{ spacedBy: space.x2 }} verticalAlignment="center">
            {actions.map(({ key, label, icon, onPress }) => (
              <MaterialIconButton
                key={key}
                style="standard"
                source={icon}
                label={label}
                id={`selection-${key}`}
                size={materialIconButton.target}
                disabled={onPress === undefined}
                onPress={() => onPress?.()}
              />
            ))}
          </Row>
        </HorizontalFloatingToolbar>
      </Host>
    </View>
  );
}
