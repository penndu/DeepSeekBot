import type { ReactElement } from 'react';
import * as stylex from '@stylexjs/stylex';
import type { HumanAvatarCache } from '@botharness/host-client/human-profile';
import { approvalDeciderShown } from '@botharness/host-client/shared/approval-decider';

import { Icon } from './ds/icon.js';
import { Note } from './ds/note.js';
import { size, space } from './ds/tobs.stylex.js';
import { RequestCard, requestCardStyles } from './ds/request-card.js';
import { actionColor, color, radius, text } from './ds/tokens.stylex.js';
import { HumanAvatarImage } from './human-avatar.js';
import { useTeamMode } from './team-state.js';
import type { BridgeActions } from './actions.js';
import type { BotHarnessTranslate } from './locale.js';
import type { ApprovalCardView, ChannelHumanMember } from './store.js';
import { approvalStateKey } from './approval-mask-text.js';

const styles = stylex.create({
  flush: { margin: 0 },
  meta: { margin: 0, color: color.muted, fontSize: text.metaSize, lineHeight: text.metaLine },
  decider: { display: 'inline-flex', alignItems: 'center', gap: space.x2, minWidth: 0 },
  avatar: {
    display: 'inline-flex',
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    width: size.icon,
    height: size.icon,
    overflow: 'hidden',
    borderRadius: radius.round,
    backgroundColor: actionColor.secondary,
  },
  name: { color: color.fg, fontWeight: text.strong },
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
  teamMode,
  humanMembers,
  avatars,
  t,
}: {
  approval: ApprovalCardView | undefined;
  teamMode: boolean;
  humanMembers: readonly ChannelHumanMember[];
  avatars: HumanAvatarCache | undefined;
  t: BotHarnessTranslate;
}): ReactElement | null {
  if (approval === undefined || approval.masked || approval.decidedBy === undefined) return null;
  const decider = approval.decidedBy;
  if (!approvalDeciderShown({ teamMode, deciderId: decider.humanId, humanMembers })) return null;
  const member = humanMembers.find((entry) => entry.humanId === decider.humanId);
  const name = decider.displayName ?? member?.displayName ?? t('team.otherMember');
  return (
    <p {...stylex.props(styles.meta, styles.decider)} data-approval-decider={decider.humanId}>
      <span {...stylex.props(styles.avatar)} data-approval-decider-avatar="" aria-hidden="true">
        <HumanAvatarImage
          cache={avatars}
          humanId={decider.humanId}
          version={member?.avatarVersion}
          fallback={<Icon name="user" size={12} />}
        />
      </span>
      <span {...stylex.props(styles.name)}>{name}</span>
      <span>{t('approval.decided')}</span>
    </p>
  );
}

function TeamApprovalDecider({
  approval,
  actions,
  humanMembers,
  t,
}: {
  approval: ApprovalCardView;
  actions: BridgeActions | undefined;
  humanMembers: readonly ChannelHumanMember[];
  t: BotHarnessTranslate;
}): ReactElement | null {
  const teamMode = useTeamMode(actions?.teamCall)?.enabled === true;
  return (
    <ApprovalDecider
      approval={approval}
      teamMode={teamMode}
      humanMembers={humanMembers}
      avatars={actions?.humanAvatars}
      t={t}
    />
  );
}

export function ChannelApprovalDecider({
  approval,
  ...rest
}: {
  approval: ApprovalCardView | undefined;
  actions: BridgeActions | undefined;
  humanMembers: readonly ChannelHumanMember[];
  t: BotHarnessTranslate;
}): ReactElement | null {
  if (approval === undefined || approval.masked || approval.decidedBy === undefined) return null;
  return <TeamApprovalDecider approval={approval} {...rest} />;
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
