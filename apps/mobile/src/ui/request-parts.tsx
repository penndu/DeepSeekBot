import { ReadFailure } from './primitives/read-failure';
import { space } from './design/tokens';
import { Text } from './primitives/system-text';
import { Text as Sentence } from './primitives/text';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { useStrings } from './strings';
import { errorText, ownerOnlyRefusal } from './refusal-text';
import { useTheme } from './theme';
import { surfaceEdge } from './design/surface-edge';
import { LoadingIndicator } from './primitives/loading-indicator';

export { errorText, ownerOnlyRefusal } from './refusal-text';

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

export function OwnerOnlyNote({ kind = 'view' }: { kind?: 'view' | 'change' }) {
  const t = useStrings();
  return (
    <Sentence tone="muted" testID={`owner-only-${kind === 'view' ? 'read' : 'change'}`}>
      {t.ownerOnly[kind]}
    </Sentence>
  );
}

export function LoadFailed({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const t = useStrings();
  return (
    <View style={{ padding: space.x5 }}>
      {ownerOnlyRefusal(error) ? (
        <OwnerOnlyNote />
      ) : (
        <ReadFailure title={t.loadFailed} detail={errorText(error)} onRetry={onRetry} />
      )}
    </View>
  );
}
