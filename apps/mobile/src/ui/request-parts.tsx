import { ReadFailure } from './primitives/read-failure';
import { space } from './design/tokens';
import { Text } from './primitives/system-text';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { useStrings } from './strings';
import { useTheme } from './theme';
import { surfaceEdge } from './design/surface-edge';
import { LoadingIndicator } from './primitives/loading-indicator';

export type NoticeTone = 'success' | 'warning' | 'danger';

export function Notice({ tone, children }: { tone: NoticeTone; children: ReactNode }) {
  const theme = useTheme();
  const colors = {
    success: { ink: theme.brand, surface: theme.surface },
    warning: { ink: theme.warning, surface: theme.warningSurface },
    danger: { ink: theme.danger, surface: theme.dangerSurface },
  }[tone];
  return (
    <View
      accessibilityRole="alert"
      testID={`notice-${tone}`}
      style={{
        backgroundColor: colors.surface,
        ...(tone === 'success' ? surfaceEdge(theme.border) : {}),
        borderRadius: 10,
        padding: 12,
      }}
    >
      <Text style={{ color: colors.ink, fontSize: 15 }}>{children}</Text>
    </View>
  );
}

export function ActionButton({
  label,
  onPress,
  tone = 'primary',
  disabled = false,
  busy = false,
}: {
  label: string;
  onPress: () => void;
  tone?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  busy?: boolean;
}) {
  const theme = useTheme();
  const filled = tone === 'primary';
  const ink = filled ? theme.onAccent : tone === 'danger' ? theme.danger : theme.accent;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        minHeight: 48,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 12,
        paddingHorizontal: 16,
        backgroundColor: filled ? theme.accent : theme.surface,
        ...(filled ? {} : surfaceEdge(theme.border)),
        opacity: disabled ? 0.45 : pressed ? 0.7 : 1,
      })}
    >
      {busy ? (
        <LoadingIndicator size="control" color={ink} />
      ) : (
        <Text style={{ color: ink, fontSize: 16, fontWeight: '600' }}>{label}</Text>
      )}
    </Pressable>
  );
}

export function Loading() {
  return (
    <View style={{ padding: 32, alignItems: 'center' }}>
      <LoadingIndicator />
    </View>
  );
}

export function LoadFailed({ error, onRetry }: { error: string; onRetry: () => void }) {
  const t = useStrings();
  return (
    <View style={{ padding: space.x5 }}>
      <ReadFailure title={t.loadFailed} detail={error} onRetry={onRetry} />
    </View>
  );
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
