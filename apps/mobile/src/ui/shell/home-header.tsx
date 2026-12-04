import { isHostReconnecting, type ConnectionState } from '@botharness/host-client/client-contract';
import { Pressable } from '../primitives/press';
import { ConnectionProgress, useConnectionPresence } from '../primitives/connection-progress';
import { useIsFocused, useRouter } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { StatusBar } from 'expo-status-bar';
import { useState, type ReactNode } from 'react';
import type { NativeStackHeaderItem } from 'expo-router';
import { Platform, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SharedValue } from 'react-native-reanimated';
import type { ConversationEnvironment } from '../../host/conversation-environments';
import { hostColorInk } from '@botharness/host-client/ui/design/host-look';
import { materialSearchHeight } from '../design/material-search';
import { useDesignTheme } from '../design/theme';
import { headerLabelScaleCeiling } from '../design/capped-text';
import { headerBarItem, space } from '../design/tokens';
import { Text } from '../primitives/text';
import { useStrings } from '../strings';
import { ChatsIcon, ChevronDownIcon, CloudIcon } from './icons';
import { HostGlyph } from './host-tile';
import { FixedToolbar } from './fixed-toolbar';
import { TabPageHeader } from './tab-page-header';
import { TabNativeHeader, type TabHeaderSearch } from './tab-native-header';
import { ListEdgeFades } from './list-edge-fades';
import {
  environmentChipShowsName,
  environmentChipSizes,
  nativeChipRoom,
} from './environment-chip-fit';
import { systemGlass } from '../surface/system-surface';

export function useGlassHomeHeader(): boolean {
  const theme = useDesignTheme();
  return systemGlass();
}

export function HomeHeader({
  environment,
  connection,
  disruptedSince,
  hasRoster = false,
  actions,
  search,
  nativeSearch,
  nativeItems,
  scrollOffset,
  children,
}: {
  environment: ConversationEnvironment;
  connection?: ConnectionState | undefined;
  disruptedSince?: number | undefined;
  hasRoster?: boolean | undefined;
  actions?: ReactNode;
  search?: ReactNode;
  nativeSearch?: TabHeaderSearch | undefined;
  nativeItems?: NativeStackHeaderItem[] | undefined;
  scrollOffset: SharedValue<number>;
  children: ReactNode;
}) {
  const t = useStrings();
  const { label: connectionLabel } = useConnectionPresence(
    connection,
    false,
    disruptedSince,
    hasRoster,
  );
  const theme = useDesignTheme();
  const router = useRouter();
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const headerHeight = useHeaderHeight();
  const native = Platform.OS === 'ios' && nativeSearch !== undefined;
  const glass = useGlassHomeHeader() && native;
  const android = Platform.OS === 'android';
  const minimumHeight = insets.top + space.x2 * 2 + materialSearchHeight(theme.fontScale);
  const [measured, setMeasured] = useState(0);
  const height = Math.max(minimumHeight, measured);
  const measure = ({ nativeEvent }: LayoutChangeEvent) => setMeasured(nativeEvent.layout.height);
  const title = environment.kind === 'all' ? t.chats : environment.title;
  const chip = environmentChipSizes(theme.type, theme.fontScale, glass);
  const nativeRoom = native ? nativeChipRoom(window.width, insets) : undefined;
  const [measuredRoom, setMeasuredRoom] = useState<number>();
  const showsName = environmentChipShowsName(nativeRoom ?? measuredRoom, chip);
  const location = (
    <Pressable
      testID="chats-environment-name"
      accessibilityRole="button"
      accessibilityLabel={[environment.accessibilityLabel ?? environment.title, connectionLabel]
        .filter(Boolean)
        .join(', ')}
      accessibilityHint={t.environmentSheet.switch}
      accessibilityState={{ busy: connectionLabel !== undefined }}
      onPress={() => router.push('/environment')}
      style={({ pressed }) => ({
        minHeight: native ? headerBarItem.size : theme.touch,
        ...(nativeRoom === undefined ? {} : { maxWidth: nativeRoom }),
        flexShrink: 1,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.x2,
        paddingHorizontal: chip.padding,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      {environment.kind === 'computer' && environment.hostIcon ? (
        <HostGlyph
          icon={environment.hostIcon}
          size={chip.icon}
          color={hostColorInk(theme.scheme, theme.color, environment.hostColor)}
        />
      ) : environment.kind === 'cloud' ? (
        <CloudIcon color={theme.color.accent} size={chip.icon} />
      ) : (
        <ChatsIcon color={theme.color.accent} size={chip.icon} />
      )}
      {showsName ? (
        <Text
          variant="title"
          strong
          maxFontSizeMultiplier={headerLabelScaleCeiling}
          numberOfLines={1}
          ellipsizeMode="tail"
          style={{ flexShrink: 1 }}
        >
          {title}
        </Text>
      ) : null}
      <ConnectionProgress
        active={connectionLabel !== undefined}
        label={
          (hasRoster && isHostReconnecting(connection, hasRoster)) ||
          (connection?.status === 'reconnecting' && connection.cause === 'live-route-lost')
            ? connectionLabel
            : undefined
        }
      />
      {showsName ? <ChevronDownIcon color={theme.color.muted} size={chip.chevron} /> : null}
    </Pressable>
  );
  const header = native ? (
    <TabNativeHeader
      title={title}
      leading={location}
      search={nativeSearch}
      items={nativeItems}
      glass={glass}
    />
  ) : (
    <TabPageHeader
      testID="home-header"
      onLayout={android ? measure : undefined}
      leading={
        search ?? (
          <View
            style={{ minWidth: 0 }}
            onLayout={({ nativeEvent }) => {
              const next = Math.round(nativeEvent.layout.width);
              setMeasuredRoom((previous) => (previous === next ? previous : next));
            }}
          >
            {location}
          </View>
        )
      }
      actions={search === undefined ? actions : undefined}
    />
  );
  return (
    <View
      style={{
        flex: 1,
        overflow: android ? 'hidden' : undefined,
        backgroundColor: theme.color.base,
      }}
    >
      {focused ? <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} /> : null}
      {android ? (
        <>
          <View style={{ flex: 1, marginTop: height }}>
            {children}
            <ListEdgeFades scrollOffset={scrollOffset} />
          </View>
          <FixedToolbar height={height}>{header}</FixedToolbar>
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              height: insets.top,
              backgroundColor: theme.color.base,
            }}
          />
        </>
      ) : (
        <View style={{ flex: 1, paddingTop: native && !glass ? headerHeight : 0 }}>
          {header}
          {glass ? (
            children
          ) : (
            <View style={{ flex: 1 }}>
              {children}
              <ListEdgeFades scrollOffset={scrollOffset} />
            </View>
          )}
        </View>
      )}
    </View>
  );
}
