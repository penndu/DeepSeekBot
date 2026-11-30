import type { ReactElement, ReactNode } from 'react';

import type { BridgeCall } from '../bridge.js';
import { Icon } from '../ds/icon.js';
import type { BotHarnessTranslate } from '../locale.js';
import { AuditLogSection, PrivateContentSection } from '../team-audit.js';
import type { TeamMember, TeamModeView } from '../team-bridge.js';
import { canManage, type TeamRole } from '../team-roles-bridge.js';
import { SpacesSection } from '../team-spaces.js';
import { TeamUsageSection } from '../team-usage-section.js';
import { DetailColumn } from './frame.js';
import { teamSection } from './sections.js';

export type OversightPageId = 'spaces' | 'usage' | 'audit' | 'privateContent';

export function OversightPage({
  id,
  call,
  t,
  view,
  roles,
  members,
}: {
  id: OversightPageId;
  call: BridgeCall;
  t: BotHarnessTranslate;
  view: TeamModeView;
  roles: readonly TeamRole[];
  members: readonly TeamMember[];
}): ReactElement {
  const section = teamSection(id);
  const pages: Record<OversightPageId, () => ReactNode> = {
    spaces: () => (
      <SpacesSection
        call={call}
        t={t}
        titled={false}
        canManageShared={canManage(view.viewer, 'workspaces.manageShared')}
        roles={roles}
        members={members}
      />
    ),
    usage: () => <TeamUsageSection call={call} t={t} titled={false} />,
    audit: () => <AuditLogSection call={call} t={t} titled={false} />,
    privateContent: () => <PrivateContentSection call={call} t={t} titled={false} />,
  };
  return (
    <DetailColumn
      icon={<Icon name={section.icon} />}
      title={t(section.label)}
      data={{ 'data-team-page': id }}
    >
      {pages[id]()}
    </DetailColumn>
  );
}
