import { Host, ModalBottomSheet, RNHostView } from '@expo/ui/jetpack-compose';
import { Shapes, clip } from '@expo/ui/jetpack-compose/modifiers';
import { useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { useKeyboardState } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { androidSettings, space } from '../design/tokens';
import { hostTheme } from '../design/material-tokens';
import { useDesignTheme } from '../design/theme';
import { SystemSheet } from '../primitives/system-sheet';
import type { SheetFrameProps } from './sheet-frame';

export function SheetFrame({
  visible,
  label,
  onClose,
  children,
  resizable,
  androidFill,
}: SheetFrameProps) {
  const theme = useDesignTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [hostWidth, setHostWidth] = useState(0);
  const keyboard = useKeyboardState((state) => (state.isVisible ? state.height : 0));
  const contentHeight = height - insets.top - insets.bottom - theme.touch * 2 - keyboard;
  const contentWidth = hostWidth > 0 ? hostWidth : Math.min(width, androidSettings.sheetMaxWidth);
  if (!visible) return null;
  return (
    <Host {...hostTheme(theme)} pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <ModalBottomSheet onDismissRequest={onClose} skipPartiallyExpanded={resizable !== true}>
        <RNHostView matchContents={{ vertical: true }} modifiers={[clip(Shapes.Rectangle)]}>
          <View onLayout={(event) => setHostWidth(event.nativeEvent.layout.width)}>
            <View
              accessibilityLabel={label}
              onAccessibilityEscape={onClose}
              style={{
                width: contentWidth,
                overflow: 'hidden',
                ...(resizable === true
                  ? { height: contentHeight }
                  : {
                      maxHeight: contentHeight,
                      height: androidFill ? contentHeight : undefined,
                      paddingBottom: space.x5,
                    }),
              }}
            >
              <SystemSheet value>{children}</SystemSheet>
            </View>
          </View>
        </RNHostView>
      </ModalBottomSheet>
    </Host>
  );
}
