import type { NativeStackHeaderProps } from 'expo-router/native-stack';
import { createContext, useContext } from 'react';
import { Platform, View } from 'react-native';

import { useDesignTheme } from '../design/theme';
import { space } from '../design/tokens';
import { BottomSheet } from './bottom-sheet-context';
import { DrawerHeader, type DrawerHeaderProps } from './drawer-header';
import { SystemSheet } from './system-sheet';
import { sheetFill } from '../surface/system-surface';

export const SheetFramed = createContext(false);

export function SheetHeader({ fill, onClose, ...props }: DrawerHeaderProps & { fill?: string }) {
  const theme = useDesignTheme();
  const framed = useContext(SheetFramed);
  const bottomSheet = useContext(BottomSheet);
  const system = useContext(SystemSheet);
  const close = Platform.OS === 'android' && (framed || bottomSheet) ? undefined : onClose;
  return (
    <View
      testID="sheet-header"
      collapsable={false}
      style={{
        paddingHorizontal: space.x5,
        paddingTop: framed ? 0 : Platform.OS === 'ios' ? space.x4 : space.x3,
        paddingBottom: space.x3,
        backgroundColor: fill ?? (system ? undefined : theme.overlay.fill),
      }}
    >
      <DrawerHeader
        {...(Platform.OS === 'android' && theme.largeText ? {} : { titleLines: 1 })}
        {...props}
        {...(close === undefined ? {} : { onClose: close })}
      />
    </View>
  );
}

export function sheetStackHeader(close: () => void) {
  return function SheetStackHeader({ navigation, options, route }: NativeStackHeaderProps) {
    const theme = useDesignTheme();
    const root = navigation.getState().routes[0]?.key === route.key;
    const trailing = options.headerRight?.({ canGoBack: !root });
    return (
      <SheetHeader
        fill={sheetFill('sheet', theme)}
        title={typeof options.title === 'string' ? options.title : route.name}
        {...(trailing === undefined || trailing === null ? {} : { trailing })}
        {...(!root
          ? { onBack: () => navigation.goBack() }
          : Platform.OS === 'ios'
            ? { onClose: close }
            : {})}
      />
    );
  };
}
