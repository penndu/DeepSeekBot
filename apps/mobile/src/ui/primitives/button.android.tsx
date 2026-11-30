import { useState, type ComponentProps } from 'react';
import {
  Button as FilledButton,
  FilledTonalButton,
  Host,
  Icon,
  RNHostView,
  Row,
  Text,
  TextButton,
} from '@expo/ui/jetpack-compose';
import {
  defaultMinSize,
  fillMaxWidth,
  semantics,
  testID,
} from '@expo/ui/jetpack-compose/modifiers';
import { useMaterialRoles } from '../design/material-tokens';
import { useDesignTheme } from '../design/theme';
import { materialButton } from '../design/tokens';
import { controlCase } from '../platform-copy';
import { useStrings } from '../strings';
import type { Button as SharedButton, ButtonSymbol } from './button';
import { ComposeTreeContext, useComposeTree } from './compose-tree';
import { InlineLoadingIndicator } from './inline-loading-indicator.android';
import { Button as PressableButton } from './pressable-button';

export type { ButtonTone } from '../design/controls';
export type { ButtonSymbol } from './button';

const symbols: Record<ButtonSymbol, number> = {
  refresh: require('../../../assets/button/refresh.xml'),
  check: require('../../../assets/button/check.xml'),
  'shield-check': require('../../../assets/button/shield-check.xml'),
  x: require('../../../assets/button/x.xml'),
  trash: require('../../../assets/button/trash.xml'),
  archive: require('../../../assets/button/archive.xml'),
  plus: require('../../../assets/button/plus.xml'),
  'message-square': require('../../../assets/button/message-square.xml'),
  settings: require('../../../assets/button/settings.xml'),
  'folder-key': require('../../../assets/button/folder-key.xml'),
  'external-link': require('../../../assets/button/external-link.xml'),
  terminal: require('../../../assets/button/terminal.xml'),
  info: require('../../../assets/button/info.xml'),
  photo: require('../../../assets/button/photo.xml'),
};

export function Button(props: ComponentProps<typeof SharedButton>) {
  const tree = useComposeTree();
  if (props.variant !== 'card-solid') return <NativeButton {...props} />;
  if (tree === undefined) return <PressableButton {...props} />;
  const fullWidth = tree.fill && !props.fit;
  return (
    <RNHostView
      matchContents={fullWidth ? { vertical: true } : true}
      {...(fullWidth ? { modifiers: [fillMaxWidth()] } : {})}
    >
      <ComposeTreeContext.Provider value={undefined}>
        <PressableButton {...props} />
      </ComposeTreeContext.Provider>
    </RNHostView>
  );
}

function NativeButton({
  label,
  onPress,
  tone = 'secondary',
  disabled = false,
  busy = false,
  selected = false,
  variant = 'filled',
  symbol,
  testID: id,
  fit = false,
}: ComponentProps<typeof SharedButton>) {
  const t = useStrings();
  const theme = useDesignTheme();
  const roles = useMaterialRoles();
  const tree = useComposeTree();
  const [height, setHeight] = useState<number>();
  const danger = tone === 'danger';
  const text = variant === 'text';
  const Control = text
    ? TextButton
    : tone === 'primary' || danger
      ? FilledButton
      : FilledTonalButton;
  const chosenFill = danger
    ? roles.error
    : tone === 'primary'
      ? roles.primary
      : roles.secondaryContainer;
  const chosenInk = danger
    ? roles.onError
    : tone === 'primary'
      ? roles.onPrimary
      : roles.onSecondaryContainer;
  const contentColor = danger ? roles.error : roles.primary;
  const colors = text
    ? danger || selected
      ? { contentColor, ...(selected ? { disabledContentColor: contentColor } : {}) }
      : undefined
    : danger || selected
      ? {
          ...(danger ? { containerColor: roles.error, contentColor: roles.onError } : {}),
          ...(selected
            ? { disabledContainerColor: chosenFill, disabledContentColor: chosenInk }
            : {}),
        }
      : undefined;
  const fullWidth = tree?.fill !== false && !fit;
  const shownLabel = selected ? label + ' · ' + t.selectedChoice : label;
  const control = (
    <Control
      enabled={!disabled && !busy}
      onClick={onPress}
      {...(colors ? { colors } : {})}
      modifiers={[
        ...(fullWidth ? [fillMaxWidth()] : []),
        defaultMinSize({ minHeight: theme.touch }),
        ...(id ? [testID(id)] : []),
        ...(selected ? [semantics({ contentDescription: shownLabel })] : []),
      ]}
    >
      <Row horizontalArrangement={{ spacedBy: materialButton.iconGap }} verticalAlignment="center">
        {busy ? (
          <InlineLoadingIndicator size="label" />
        ) : symbol ? (
          <Icon source={symbols[symbol]} size={materialButton.icon} />
        ) : null}
        <Text style={{ textAlign: 'center' }}>{controlCase(shownLabel)}</Text>
      </Row>
    </Control>
  );
  if (tree !== undefined) return control;
  if (fit)
    return (
      <Host
        matchContents
        colorScheme={theme.scheme}
        seedColor={theme.color.accent}
        ignoreSafeAreaKeyboardInsets
      >
        {control}
      </Host>
    );
  return (
    <Host
      matchContents={{ vertical: true }}
      colorScheme={theme.scheme}
      seedColor={theme.color.accent}
      ignoreSafeAreaKeyboardInsets
      style={{ alignSelf: 'stretch', flexGrow: 1, maxHeight: height }}
      onLayoutContent={(event) => setHeight(event.nativeEvent.height)}
    >
      {control}
    </Host>
  );
}
