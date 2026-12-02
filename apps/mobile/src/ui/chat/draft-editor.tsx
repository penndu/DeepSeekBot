import { useRef, type ComponentRef, type ReactNode } from 'react';
import { Modal, Platform, ScrollView, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDesignTheme } from '../design/theme';
import { draftEditor, rowFill, space } from '../design/tokens';
import { HardwareSend } from '../primitives/hardware-send';
import { TextInput } from '../primitives/system-text';
import { Text } from '../primitives/text';
import { ArrowUpIcon, CheckIcon } from '../shell/icons';
import { useStrings } from '../strings';
import { useMounted } from '../mounted';
import { HeaderCircleButton } from './header-chrome';
import { androidKeyboard, raiseKeyboard } from './raise-keyboard';

export function DraftEditor({
  value,
  placeholder,
  canSend,
  showSend = canSend,
  onChange,
  onSend,
  onClose,
  pinned,
  above,
  selection,
  onSelection,
}: {
  pinned?: ReactNode;
  value: string;
  placeholder?: string;
  canSend: boolean;
  showSend?: boolean;
  onChange(value: string): void;
  onSend(): void;
  onClose(): void;
  above?: ReactNode;
  selection?: { start: number; end: number } | undefined;
  onSelection?: ((caret: number) => void) | undefined;
}) {
  const t = useStrings();
  const theme = useDesignTheme();
  const insets = useSafeAreaInsets();
  const input = useRef<ComponentRef<typeof TextInput> | null>(null);
  const stopRaise = useRef<(() => void) | undefined>(undefined);
  const field = useMounted<ComponentRef<typeof TextInput>>((node) => {
    input.current = node;
    return () => {
      stopRaise.current?.();
      input.current = null;
    };
  }, []);
  return (
    <Modal
      visible
      presentationStyle="overFullScreen"
      animationType="slide"
      onRequestClose={onClose}
      onShow={() => {
        if (Platform.OS !== 'android') return;
        stopRaise.current?.();
        stopRaise.current = raiseKeyboard(() => input.current, androidKeyboard);
      }}
    >
      <KeyboardAvoidingView
        accessibilityViewIsModal
        onAccessibilityEscape={onClose}
        behavior="padding"
        style={{ flex: 1, backgroundColor: theme.color.base }}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.x3,
            paddingHorizontal: space.x4,
            paddingTop: insets.top + space.x2,
            paddingBottom: space.x3,
          }}
        >
          <HeaderCircleButton label={t.done} onPress={onClose}>
            <CheckIcon color={theme.color.accent} size={theme.type.title.line} />
          </HeaderCircleButton>
          <Text variant="title" style={rowFill}>
            {t.editDraft}
          </Text>
          {showSend ? (
            <HeaderCircleButton label={t.send} onPress={onSend} disabled={!canSend}>
              <ArrowUpIcon color={theme.color.accent} size={theme.type.title.line} />
            </HeaderCircleButton>
          ) : null}
        </View>
        {pinned}
        {above === undefined ? null : (
          <ScrollView
            style={{ flexGrow: 0, maxHeight: draftEditor.aboveMax }}
            keyboardShouldPersistTaps="handled"
          >
            {above}
          </ScrollView>
        )}
        <HardwareSend enabled={canSend} enter={false} onSend={onSend} style={{ flex: 1 }}>
          <TextInput
            ref={field}
            autoFocus={Platform.OS !== 'android'}
            multiline
            value={value}
            onChangeText={onChange}
            {...(selection === undefined ? {} : { selection })}
            {...(onSelection === undefined
              ? {}
              : {
                  onSelectionChange: (event: { nativeEvent: { selection: { end: number } } }) =>
                    onSelection(event.nativeEvent.selection.end),
                })}
            placeholder={placeholder}
            accessibilityLabel={t.editDraft}
            placeholderTextColor={theme.color.subtle}
            style={{
              flex: 1,
              textAlignVertical: 'top',
              paddingHorizontal: space.x5,
              paddingTop: space.x3,
              paddingBottom: Math.max(insets.bottom, space.x3),
              color: theme.color.fg,
              fontSize: theme.type.body.size,
              lineHeight: theme.type.body.line,
            }}
          />
        </HardwareSend>
      </KeyboardAvoidingView>
    </Modal>
  );
}
