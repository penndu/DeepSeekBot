import type { ReactNode } from 'react';
import { View } from 'react-native';

import { Pressable } from './press';
import { radius, rowFill, space } from '../design/tokens';
import { pressTint, useDesignTheme } from '../design/theme';
import { controlCase } from '../platform-copy';
import { BackIcon } from '../shell/back-icon';
import { CheckIcon, CloseIcon } from '../shell/icons';
import { useStrings } from '../strings';
import type { DrawerHeaderProps } from './drawer-header';
import { Text } from './text';

export type { DrawerHeaderProps } from './drawer-header';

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
      android_ripple={{ color: pressTint(theme.color.fg), borderless: true }}
      style={{
        width: theme.touch,
        height: theme.touch,
        borderRadius: radius.round,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {children}
    </Pressable>
  );
}

export function DrawerHeader({
  title,
  subtitle,
  icon,
  headingRef,
  onClose,
  closeLabel,
  onBack,
  onConfirm,
  confirmLabel,
  trailing,
  titleLines,
}: DrawerHeaderProps) {
  const t = useStrings();
  const theme = useDesignTheme();
  const glyph = theme.type.title.line;
  return (
    <View style={{ gap: space.x1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.x2 }}>
        {onBack === undefined ? null : (
          <View style={{ marginLeft: -space.x4 }}>
            <HeaderButton label={t.back} onPress={onBack}>
              <BackIcon color={theme.color.fg} size={glyph} />
            </HeaderButton>
          </View>
        )}
        <View
          ref={headingRef}
          accessible
          accessibilityRole="header"
          accessibilityLabel={title}
          style={{
            ...rowFill,
            minWidth: 0,
            minHeight: theme.touch,
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.x3,
            paddingVertical: space.x2,
          }}
        >
          {icon === undefined ? null : <View accessible={false}>{icon}</View>}
          <Text
            variant="title"
            strong
            {...(titleLines === undefined ? {} : { numberOfLines: titleLines })}
            style={{ flexShrink: 1 }}
          >
            {controlCase(title)}
          </Text>
        </View>
        {trailing ??
          (onConfirm === undefined ? null : (
            <HeaderButton label={confirmLabel ?? t.done} onPress={onConfirm}>
              <CheckIcon color={theme.color.accentText} size={glyph} />
            </HeaderButton>
          ))}
        {onClose === undefined ? null : (
          <View style={{ marginRight: -space.x4 }}>
            <HeaderButton label={closeLabel ?? t.close} testID="sheet-close" onPress={onClose}>
              <CloseIcon color={theme.color.fg} size={glyph} />
            </HeaderButton>
          </View>
        )}
      </View>
      {subtitle === undefined ? null : (
        <Text variant="meta" tone="muted">
          {subtitle}
        </Text>
      )}
    </View>
  );
}
