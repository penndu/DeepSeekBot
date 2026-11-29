import type { BotHarnessKey } from '../locale.js';
import type { TeamMember, TeamModeView } from '../team-bridge.js';
import { MANAGE_MEMBERS, MANAGE_ROLES, canManage, type TeamRole } from '../team-roles-bridge.js';

export type TeamSectionGroupId = 'overview' | 'people' | 'resources' | 'permissions' | 'settings';

export type TeamSectionId =
  | 'overview'
  | 'members'
  | 'externalContacts'
  | 'requests'
  | 'bots'
  | 'channels'
  | 'roles'
  | 'externalRoles'
  | 'imConnections';

export interface TeamSectionContext {
  readonly view: TeamModeView | undefined;
  readonly roles: readonly TeamRole[];
  readonly members: readonly TeamMember[];
  readonly imConnections?: boolean;
  readonly requests?: number | undefined;
}

export interface TeamSectionGroup {
  readonly id: TeamSectionGroupId;
  readonly label: BotHarnessKey;
  readonly heading?: false;
}

export interface TeamSection {
  readonly id: TeamSectionId;
  readonly group: TeamSectionGroupId;
  readonly icon: string;
  readonly label: BotHarnessKey;
  readonly priority: number;
  visible(context: TeamSectionContext): boolean;
  count(context: TeamSectionContext): number | undefined;
  status?(context: TeamSectionContext): BotHarnessKey | undefined;
}

export const TEAM_SECTION_GROUPS: readonly TeamSectionGroup[] = [
  { id: 'overview', label: 'team.overview.title', heading: false },
  { id: 'people', label: 'team.workbench.section.people' },
  { id: 'resources', label: 'team.workbench.channels.resources' },
  { id: 'permissions', label: 'team.workbench.section.permissions' },
  { id: 'settings', label: 'team.workbench.section.settings' },
];

export const TEAM_SECTIONS: readonly TeamSection[] = [
  {
    id: 'overview',
    group: 'overview',
    icon: 'house',
    label: 'team.overview.title',
    priority: -1,
    visible: ({ view }) => view?.viewer.owner === true,
    count: () => undefined,
  },
  {
    id: 'members',
    group: 'people',
    icon: 'users',
    label: 'team.workbench.members',
    priority: 0,
    visible: ({ view }) => view !== undefined && canManage(view.viewer, MANAGE_MEMBERS),
    count: ({ view, members }) => (view?.enabled === true ? members.length : undefined),
    status: ({ view }) => (view?.enabled === true ? undefined : 'team.workbench.membersOff'),
  },
  {
    id: 'externalContacts',
    group: 'people',
    icon: 'user',
    label: 'team.externalContacts.title',
    priority: 3,
    visible: ({ view }) => view !== undefined && canManageContacts(view.viewer),
    count: () => undefined,
  },
  {
    id: 'requests',
    group: 'people',
    icon: 'user-plus',
    label: 'team.requests.title',
    priority: 3,
    visible: ({ view }) => view?.viewer.owner === true,
    count: ({ requests }) => (requests === 0 ? undefined : requests),
  },
  {
    id: 'bots',
    group: 'resources',
    icon: 'bot',
    label: 'team.workbench.bots.title',
    priority: 3,
    visible: ({ view }) => view?.enabled === true,
    count: () => undefined,
  },
  {
    id: 'channels',
    group: 'resources',
    icon: 'hash',
    label: 'team.workbench.channels.title',
    priority: 1,
    visible: ({ view }) => view?.enabled === true,
    count: () => undefined,
  },
  {
    id: 'roles',
    group: 'permissions',
    icon: 'lock',
    label: 'team.workbench.internalRoles',
    priority: 2,
    visible: ({ view }) => view?.enabled === true && canManage(view.viewer, MANAGE_ROLES),
    count: ({ roles }) => roles.length,
  },
  {
    id: 'externalRoles',
    group: 'permissions',
    icon: 'globe',
    label: 'team.externalRoles.title',
    priority: 3,
    visible: ({ view }) => view?.viewer.owner === true,
    count: () => undefined,
  },
  {
    id: 'imConnections',
    group: 'settings',
    icon: 'messages-square',
    label: 'team.imConnections.title',
    priority: 4,
    visible: ({ view, imConnections }) => imConnections === true && view?.viewer.owner === true,
    count: () => undefined,
  },
];

export const MANAGE_ALL_BOTS = 'bots.manageAll';
export const BIND_IM = 'im.bind';

export function canManageContacts(viewer: TeamModeView['viewer']): boolean {
  return canManage(viewer, MANAGE_ALL_BOTS) || viewer.permissions.includes(BIND_IM);
}

export function canManageBotContacts(
  viewer: TeamModeView['viewer'],
  ownerHumanId: string,
): boolean {
  return (
    canManage(viewer, MANAGE_ALL_BOTS) ||
    (viewer.permissions.includes(BIND_IM) && viewer.humanId === ownerHumanId)
  );
}

export function visibleSections(context: TeamSectionContext): readonly TeamSection[] {
  return TEAM_SECTIONS.filter((section) => section.visible(context));
}

export function resolveSection(
  context: TeamSectionContext,
  requested: TeamSectionId | undefined,
): TeamSection | undefined {
  const sections = visibleSections(context);
  return (
    sections.find((section) => section.id === requested) ??
    [...sections].sort((left, right) => left.priority - right.priority)[0]
  );
}
