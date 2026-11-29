import * as stylex from '@stylexjs/stylex';
import type { ReactElement } from 'react';
import { Icon } from './ds/icon.js';
import { color, radius, space, text } from './ds/tokens.stylex.js';

const styles = stylex.create({
  line: {
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'center',
    gap: space.x2,
    maxWidth: '100%',
    marginBlock: space.x2,
    paddingBlock: space.x2,
    paddingInline: space.x3,
    borderRadius: radius.sm,
    color: color.muted,
    fontSize: text.metaSize,
    lineHeight: text.metaLine,
  },
  icon: { flex: 'none', display: 'inline-flex', paddingBlockStart: space.x1 },
  body: { minWidth: 0, overflowWrap: 'anywhere' },
});

export function PrivateAccessNoticeLine({
  messageId,
  body,
}: {
  messageId: string;
  body: string;
}): ReactElement {
  return (
    <div className="bh-memory-commit-row">
      <div {...stylex.props(styles.line)} data-private-access-notice="" data-message-id={messageId}>
        <span {...stylex.props(styles.icon)} aria-hidden="true">
          <Icon name="lock" />
        </span>
        <span {...stylex.props(styles.body)}>{body}</span>
      </div>
    </div>
  );
}
