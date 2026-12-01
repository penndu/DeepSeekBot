import type { BotHarnessKey } from '../locale.js';
import type { TeamMember, TeamModeView } from '../team-bridge.js';
import { AUDIT_VIEW, PRIVATE_VIEW } from '../team-audit-bridge.js';
import { USAGE_VIEW } from '../team-usage.js';
import { MANAGE_MEMBERS, MANAGE_ROLES, canManage, type TeamRole } from '../team-roles-bridge.js';

export type TeamSectionGroupId =
  | 'overview'
  | 'people'
  | 'resources'
  | 'permissions'
  | 'oversight'
  | 'settings';

export type TeamSectionId =
  | 'overview'
  | 'members'
  | 'externalContacts'
  | 'requests'
  | 'bots'
  | 'channels'
  | 'spaces'
  | 'roles'
  | 'externalRoles'
  | 'usage'
  | 'audit'
  | 'privateContent'
  | 'imConnections';

export interface TeamSectionContext {
  readonly view: TeamModeView | undefined;
  readonly roles: readonly TeamRole[];
  readonly members: readonly TeamMember[];
  readonly imConnections?: boolean;
  readonly requests?: number | undefined;
  readonly focused?: TeamSectionId | undefined;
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
  { id: 'oversight', label: 'team.permissionGroup.oversight' },
  { id: 'settings', label: 'team.workbench.section.settings' },
];

const MANAGES_BOTS = [
  'bots.manageAll',
  'bots.manageGrants',
  'bots.createPrivate',
  'bots.createPublic',
  'im.bind',
  MANAGE_MEMBERS,
  MANAGE_ROLES,
  PRIVATE_VIEW,
];
const MANAGES_CHANNELS = [
  'channels.manageAll',
  'channels.create',
  MANAGE_MEMBERS,
  MANAGE_ROLES,
  PRIVATE_VIEW,
];

function teamModeAllows({ view }: TeamSectionContext, permissions: readonly string[]): boolean {
  return (
    view?.enabled === true && permissions.some((permission) => canManage(view.viewer, permission))
  );
}

function linkedTo({ view, focused }: TeamSectionContext, id: TeamSectionId): boolean {
  return view?.enabled === true && focused === id;
}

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
    visible: (context) => teamModeAllows(context, MANAGES_BOTS) || linkedTo(context, 'bots'),
    count: () => undefined,
  },
  {
    id: 'channels',
    group: 'resources',
    icon: 'hash',
    label: 'team.workbench.channels.title',
    priority: 1,
    visible: (context) =>
      teamModeAllows(context, MANAGES_CHANNELS) || linkedTo(context, 'channels'),
    count: () => undefined,
  },
  {
    id: 'spaces',
    group: 'resources',
    icon: 'files',
    label: 'team.spaces.title',
    priority: 5,
    visible: ({ view }) => view?.enabled === true,
    count: () => undefined,
  },
  {
    id: 'roles',
    group: 'permissions',
    icon: 'lock',
    label: 'team.workbench.internalRoles',
    priority: 2,
    visible: ({ view, roles }) =>
      view !== undefined &&
      (roles.length > 0
        ? canManage(view.viewer, MANAGE_ROLES) || canManage(view.viewer, MANAGE_MEMBERS)
        : view.enabled && canManage(view.viewer, MANAGE_ROLES)),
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
    id: 'usage',
    group: 'oversight',
    icon: 'gauge',
    label: 'team.usage.title',
    priority: 6,
    visible: (context) => teamModeAllows(context, [USAGE_VIEW]),
    count: () => undefined,
  },
  {
    id: 'audit',
    group: 'oversight',
    icon: 'eye',
    label: 'team.audit.title',
    priority: 6,
    visible: (context) => teamModeAllows(context, [AUDIT_VIEW]),
    count: () => undefined,
  },
  {
    id: 'privateContent',
    group: 'oversight',
    icon: 'lock-open',
    label: 'team.private.title',
    priority: 6,
    visible: (context) => teamModeAllows(context, [PRIVATE_VIEW]),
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

export function teamSection(id: TeamSectionId): TeamSection {
  const section = TEAM_SECTIONS.find((item) => item.id === id);
  if (section === undefined) throw new Error(`Unknown Team section ${id}`);
  return section;
}
