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

function useRest(): number {
  return useSafeAreaInsets().bottom + floatingToolbar.margin;
}

export function SelectionToolbarSpace() {
  const band = materialIconButton.target + space.x3 * 2 + useRest();
  return <View style={{ height: Math.max(0, band - use(ChatIslandInset)) + space.x3 }} />;
}

export function SelectionToolbar({
  count,
  onCopy,
  onScreenshot,
  reply,
  feedback,
}: SelectionToolbarProps) {
  const t = useStrings();
  const theme = useDesignTheme();
  const rest = useRest();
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
      pointerEvents="box-none"
      style={{ position: 'absolute', left: 0, right: 0, bottom: rest, alignItems: 'center' }}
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
