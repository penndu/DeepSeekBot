import * as stylex from '@stylexjs/stylex';
import { color, space, text } from './ds/tokens.stylex.js';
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
