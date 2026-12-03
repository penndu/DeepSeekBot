import type { ReactNode, RefCallback } from 'react';
import { useRouter } from 'expo-router';
import { Platform, View, type ViewInstance } from 'react-native';

import { Pressable } from './press';
import type { DesignTheme } from '../design/theme';
import { useDesignTheme } from '../design/theme';
import { radius, space } from '../design/tokens';
import { useStrings } from '../strings';
import { SheetGrabber } from './sheet-grabber';
import { BottomSheet } from './sheet-header';
import { SystemSheet } from './system-sheet';
import { attachedBars, sheetFill } from '../surface/system-surface';

export function sheetScreenOptions(theme: DesignTheme, full = false) {
  const opaque = attachedBars();
  return {
    headerShown: false,
    presentation: 'formSheet' as const,
    sheetAllowedDetents: full || Platform.OS === 'android' ? [1] : [0.75, 1],
    sheetGrabberVisible: true,
    contentStyle: { backgroundColor: sheetFill('sheet', theme) },
    ...(opaque ? { headerStyle: { backgroundColor: sheetFill('sheet', theme) } } : {}),
    ...(Platform.OS === 'android' ? { sheetCornerRadius: radius.xl } : {}),
  };
}

export function SheetScreen({
  children,
  onMount,
  onClose,
}: {
  children: ReactNode;
  onMount?: RefCallback<ViewInstance>;
  onClose?: () => void;
}) {
  const t = useStrings();
  const theme = useDesignTheme();
  const router = useRouter();
  const close = onClose ?? (() => router.back());
  return (
    <View
      ref={onMount}
      collapsable={false}
      onAccessibilityEscape={close}
      style={{ flex: 1, backgroundColor: sheetFill('sheet', theme) }}
    >
      {Platform.OS === 'android' ? (
        <Pressable
          testID="sheet-screen-handle"
          accessibilityRole="button"
          accessibilityLabel={t.close}
          accessibilityActions={[{ name: 'dismiss', label: t.close }]}
          onAccessibilityAction={({ nativeEvent }) => {
            if (nativeEvent.actionName === 'dismiss') close();
          }}
          onPress={close}
          style={{
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: theme.touch,
            paddingVertical: space.x3,
          }}
        >
          <SheetGrabber />
        </Pressable>
      ) : null}
      <BottomSheet value>
        <SystemSheet value={Platform.OS === 'ios'}>{children}</SystemSheet>
      </BottomSheet>
    </View>
  );
}
