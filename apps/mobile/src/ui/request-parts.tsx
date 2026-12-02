import { MethodRefused } from '@botharness/host-client/client';
import { ReadFailure } from './primitives/read-failure';
import { space } from './design/tokens';
import { Text } from './primitives/system-text';
import { Text as Sentence } from './primitives/text';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { t as current, useStrings } from './strings';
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

export function Loading() {
  return (
    <View style={{ padding: 32, alignItems: 'center' }}>
      <LoadingIndicator />
    </View>
  );
}

export function LoadFailed({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const t = useStrings();
  return (
    <View style={{ padding: space.x5 }}>
      {ownerOnlyRefusal(error) ? (
        <Sentence tone="muted" testID="owner-only-read">
          {t.ownerOnly.view}
        </Sentence>
      ) : (
        <ReadFailure title={t.loadFailed} detail={errorText(error)} onRetry={onRetry} />
      )}
    </View>
  );
}

const OWNER_ONLY_REFUSALS: ReadonlySet<string> = new Set([
  'permission-required',
  'owner-required',
  'forbidden',
]);

export function ownerOnlyRefusal(error: unknown): boolean {
  return error instanceof MethodRefused && OWNER_ONLY_REFUSALS.has(error.code);
}

export function errorText(error: unknown): string {
  if (ownerOnlyRefusal(error)) return current.ownerOnly.change;
  return error instanceof Error ? error.message : String(error);
}
