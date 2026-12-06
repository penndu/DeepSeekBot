import { useState } from 'react';
import { View } from 'react-native';
import { copyFailureReport } from '../../host/failure-report';
import { useStrings } from '../strings';
import { space } from '../design/tokens';
import { Text } from './text';
import { Button } from './button';

export function ReadFailure({
  title,
  detail,
  onRetry,
  busy = false,
  disabled = false,
}: {
  title: string;
  detail?: string | undefined;
  onRetry(): void;
  busy?: boolean;
  disabled?: boolean;
}) {
  const t = useStrings();
  const [copied, setCopied] = useState<'idle' | 'copied' | 'failed'>('idle');
  const shown = detail === undefined ? undefined : detail.trim() || t.failureNoDetail;
  const copy = () => {
    void copyFailureReport(title, shown ?? t.failureNoDetail).then(
      () => setCopied('copied'),
      () => setCopied('failed'),
    );
  };
  return (
    <View style={{ gap: space.x3 }}>
      <Text accessibilityRole="alert" tone="danger">
        {title}
      </Text>
      {shown === undefined ? null : (
        <Text testID="read-failure-detail" selectable variant="support" tone="muted">
          {shown}
        </Text>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.x2 }}>
        <Button
          symbol="refresh"
          label={t.tryAgain}
          disabled={disabled}
          busy={busy}
          onPress={onRetry}
        />
        {shown === undefined ? null : (
          <Button
            testID="read-failure-copy"
            variant="text"
            label={
              copied === 'copied' ? t.connectionDiagnostic.copied : t.connectionDiagnostic.copy
            }
            onPress={copy}
          />
        )}
      </View>
      {copied === 'failed' ? <Text tone="danger">{t.connectionDiagnostic.copyFailed}</Text> : null}
    </View>
  );
}
