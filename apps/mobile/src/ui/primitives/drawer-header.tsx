import type { ReactNode, Ref } from 'react';
import { Platform, View, type ViewInstance } from 'react-native';

import { Pressable } from './press';
import { headerLabelScaleCeiling } from '../design/capped-text';
import { radius, rowFill, space } from '../design/tokens';
import { useDesignTheme } from '../design/theme';
import { controlCase } from '../platform-copy';
import { BackIcon } from '../shell/back-icon';
import { CheckIcon, CloseIcon } from '../shell/icons';
import { useStrings } from '../strings';
import { Text } from './text';
import { HeaderCircleButton } from '../chat/header-chrome';

export function HeaderButton({
  label,
  onPress,
  testID,
  children,
}: {
  label: string;
  onPress: () => void;
  testID?: string;
  children: ReactNode;
}) {
  const theme = useDesignTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      onPress={onPress}
      style={({ pressed }) => ({
        width: theme.touch,
        height: theme.touch,
        borderRadius: radius.round,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? theme.layer.raised.pressed : theme.layer.raised.fill,
      })}
    >
      {children}
    </Pressable>
  );
}

export type DrawerHeaderProps = {
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  headingRef?: Ref<ViewInstance>;
  onClose?: () => void;
  glassClose?: boolean;
  closeLabel?: string;
  onBack?: () => void;
  onConfirm?: () => void;
  confirmLabel?: string;
  trailing?: ReactNode;
  titleLines?: number;
};

export function DrawerHeader({
  title,
  subtitle,
  icon,
  headingRef,
  onClose,
  glassClose = false,
  closeLabel: requestedCloseLabel,
  onBack,
  onConfirm,
  confirmLabel: requestedConfirmLabel,
  trailing,
  titleLines,
}: DrawerHeaderProps) {
  const t = useStrings();
  const closeLabel = requestedCloseLabel ?? t.close;
  const confirmLabel = requestedConfirmLabel ?? t.done;
  const theme = useDesignTheme();
  const slot = { width: theme.touch, minHeight: theme.touch };
  const glyph =
    theme.type.title.line *
    (Platform.OS === 'ios' ? Math.min(theme.fontScale, headerLabelScaleCeiling) : 1);
  return (
    <View style={{ gap: space.x3 }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'flex-start',
          gap: space.x3,
        }}
      >
        <View style={slot}>
          {onBack !== undefined ? (
            <HeaderButton label={t.back} onPress={onBack}>
              <BackIcon color={theme.color.fg} size={glyph} />
            </HeaderButton>
          ) : onClose !== undefined && glassClose ? (
            <HeaderCircleButton label={closeLabel} testID="sheet-close" onPress={onClose}>
              <CloseIcon color={theme.color.fg} size={glyph} />
            </HeaderCircleButton>
          ) : onClose !== undefined ? (
            <HeaderButton label={closeLabel} testID="sheet-close" onPress={onClose}>
              <CloseIcon color={theme.color.fg} size={glyph} />
            </HeaderButton>
          ) : null}
        </View>
        <View style={{ ...rowFill, minWidth: 0, alignItems: 'center' }}>
          <View
            ref={headingRef}
            accessible
            accessibilityRole="header"
            accessibilityLabel={title}
            style={{
              maxWidth: '100%',
              minHeight: theme.touch,
              flexDirection: 'row',
              alignItems: 'center',
              gap: space.x3,
              paddingVertical: space.x3,
            }}
          >
            {icon === undefined ? null : <View accessible={false}>{icon}</View>}
            <Text
              variant="title"
              strong
              {...(titleLines === undefined ? {} : { numberOfLines: titleLines })}
              style={{ flexShrink: 1, textAlign: 'center' }}
            >
              {controlCase(title)}
            </Text>
          </View>
        </View>
        <View style={slot}>
          {trailing ??
            (onConfirm === undefined ? null : (
              <HeaderButton label={confirmLabel} onPress={onConfirm}>
                <CheckIcon color={theme.color.fg} size={glyph} />
              </HeaderButton>
            ))}
        </View>
      </View>
      {subtitle === undefined ? null : (
        <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
          {subtitle}
        </Text>
      )}
    </View>
  );
}
