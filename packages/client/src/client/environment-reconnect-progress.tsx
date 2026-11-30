import * as stylex from '@stylexjs/stylex';
import { color, space, text } from './ds/tokens.stylex.js';
import type { ReactElement } from 'react';
import { isHostReconnecting, type ConnectionState } from '@botharness/host-client/client-contract';
import { Button } from './ds/button.js';
import type { BotHarnessTranslate } from './locale.js';

const styles = stylex.create({
  status: {
    display: 'block',
    flexShrink: 0,
    paddingBlock: space.x1,
    paddingInline: space.x3,
    color: color.muted,
    fontSize: text.metaSize,
  },
});

export function EnvironmentReconnectProgress({ t }: { t: BotHarnessTranslate }) {
  return (
    <span role="status" {...stylex.props(styles.status)}>
      {t('environment.reconnecting')}
    </span>
  );
}

export function EnvironmentReconnect({
  connection,
  hasRoster,
  onRetry,
  variant = 'outline',
  t,
}: {
  connection: ConnectionState | undefined;
  hasRoster: boolean;
  onRetry: (() => void) | undefined;
  variant?: 'outline' | 'ghost';
  t: BotHarnessTranslate;
}): ReactElement | null {
  if (connection === undefined || connection.status === 'connected') return null;
  if (connection.status === 'refused' && connection.code === 'sign-in-required') return null;
  if (isHostReconnecting(connection, hasRoster)) return <EnvironmentReconnectProgress t={t} />;
  if (onRetry === undefined) return null;
  return (
    <Button size="sm" variant={variant} onClick={onRetry}>
      {t('environment.reconnect')}
    </Button>
  );
}
