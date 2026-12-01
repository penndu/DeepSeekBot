import type { ReactElement } from 'react';
import * as stylex from '@stylexjs/stylex';

import { Note } from './ds/note.js';
import { RequestCard, requestCardStyles } from './ds/request-card.js';
import { color, text } from './ds/tokens.stylex.js';
import type { BotHarnessTranslate } from './locale.js';
import type { ApprovalCardView } from './store.js';
import { approvalStateKey } from './approval-mask-text.js';

const styles = stylex.create({
  flush: { margin: 0 },
  meta: { margin: 0, color: color.muted, fontSize: text.metaSize, lineHeight: text.metaLine },
});

export function MaskedApprovalCard({
  approval,
  t,
}: {
  approval: ApprovalCardView;
  t: BotHarnessTranslate;
}): ReactElement {
  return (
    <RequestCard hook="bh-masked-approval" data-approval-masked={approval.kind} role="group">
      <p {...stylex.props(requestCardStyles.prompt, styles.flush)}>
        {t(`approval.masked.${approval.kind}`)}
      </p>
      <p {...stylex.props(requestCardStyles.caption, styles.flush)}>
        {t(approvalStateKey(approval.state))}
      </p>
    </RequestCard>
  );
}

export function ApprovalDecider({
  approval,
  t,
}: {
  approval: ApprovalCardView | undefined;
  t: BotHarnessTranslate;
}): ReactElement | null {
  if (approval === undefined || approval.masked || approval.decidedBy === undefined) return null;
  return (
    <p {...stylex.props(styles.meta)} data-approval-decider={approval.decidedBy.humanId}>
      {t('approval.decidedBy', {
        name: approval.decidedBy.displayName ?? t('team.otherMember'),
      })}
    </p>
  );
}

export function OpaqueToolWarning({
  approval,
  t,
}: {
  approval: ApprovalCardView | undefined;
  t: BotHarnessTranslate;
}): ReactElement | null {
  if (approval === undefined || approval.masked || !approval.opaque) return null;
  return <Note tone="warning">{t('approval.opaqueWarning')}</Note>;
}
