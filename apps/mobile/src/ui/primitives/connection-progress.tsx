import { useCallback, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { LoadingIndicator } from './loading-indicator';
import { Text } from './text';
import { space } from '../design/tokens';
import { isHostReconnecting, type ConnectionState } from '@botharness/host-client/client-contract';
import {
  connectionPresence,
  connectionDisrupted,
  CONNECTION_OFFLINE_MS,
  CONNECTION_QUIET_MS,
  type ConnectionPresence,
} from '../connection-presence';
import { useDesignTheme } from '../design/theme';
import { useStrings } from '../strings';

export function useConnectionPresence(
  connection?: ConnectionState,
  interrupted = false,
  disruptedSince?: number,
  hasRoster = false,
): ConnectionPresence & { label?: string } {
  const t = useStrings();
  const status = connection?.status;
  const recovering = hasRoster && isHostReconnecting(connection, hasRoster);
  const active = connectionDisrupted(status, interrupted);
  const [seen, setSeen] = useState<number>();
  if (!active && seen !== undefined) setSeen(undefined);
  if (active && seen === undefined) setSeen(Date.now());
  const start = active ? (disruptedSince ?? seen ?? Date.now()) : undefined;
  const subscribe = useCallback(
    (notify: () => void) => {
      if (start === undefined) return () => {};
      const timers = [CONNECTION_QUIET_MS, CONNECTION_OFFLINE_MS]
        .map((at) => start + at - Date.now())
        .filter((wait) => wait > 0)
        .map((wait) => setTimeout(notify, wait));
      return () => timers.forEach(clearTimeout);
    },
    [start],
  );
  const elapsed = () =>
    start === undefined
      ? 'none'
      : Date.now() - start >= CONNECTION_OFFLINE_MS
        ? 'long'
        : Date.now() - start >= CONNECTION_QUIET_MS
          ? 'brief'
          : 'quiet';
  const phase = useSyncExternalStore(subscribe, elapsed, elapsed);
  const liveRouteLost =
    connection?.status === 'reconnecting' && connection.cause === 'live-route-lost';
  if (recovering && (liveRouteLost || phase === 'brief' || phase === 'long'))
    return { progress: 'reconnecting', offline: false, label: t.reconnecting };
  const presence = connectionPresence(
    status,
    interrupted,
    phase === 'none'
      ? undefined
      : phase === 'long'
        ? CONNECTION_OFFLINE_MS
        : phase === 'brief' || liveRouteLost
          ? CONNECTION_QUIET_MS
          : 0,
  );
  return {
    ...presence,
    ...(presence.progress === 'connecting'
      ? { label: t.connecting }
      : presence.progress === 'reconnecting'
        ? { label: t.reconnecting }
        : {}),
  };
}

export function ConnectionProgress({
  active,
  label,
  children,
}: {
  active: boolean;
  label?: string | undefined;
  children?: ReactNode;
}) {
  const theme = useDesignTheme();
  if (!active && children === undefined) return null;
  return (
    <View style={{ flexShrink: label === undefined ? 0 : 1, minWidth: 0 }}>
      {children}
      {active ? (
        <View
          testID="connection-progress"
          pointerEvents="none"
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[
            children === undefined ? { flexShrink: 1, minWidth: 0 } : StyleSheet.absoluteFill,
            {
              flexDirection: 'row',
              gap: space.x2,
              alignItems: 'center',
              justifyContent: 'center',
            },
          ]}
        >
          <LoadingIndicator
            size="control"
            color={Platform.OS === 'android' ? theme.color.accentText : theme.color.fg}
          />
          {label === undefined ? null : (
            <Text variant="meta" numberOfLines={1} style={{ flexShrink: 1 }}>
              {label}
            </Text>
          )}
        </View>
      ) : null}
    </View>
  );
}
