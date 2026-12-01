import type { ExternalContact } from '@botharness/host-protocol/external-contacts';
import type { MessagingConnection } from '@botharness/host-protocol/messaging-connections';
import type { BotHarnessKey } from '../locale.js';
import type { TeamSectionId } from './sections.js';

export interface PairingPolicyState {
  readonly botSlug: string;
  readonly restricted: boolean;
  readonly revision: number;
  readonly defaultRoleId?: string | undefined;
}

export interface OverviewState {
  readonly connections: readonly MessagingConnection[];
  readonly policies: readonly PairingPolicyState[];
  readonly unread: readonly string[];
  readonly contacts: readonly ExternalContact[];
  readonly teamMode: boolean;
}

export type OverviewStepState = 'done' | 'todo' | 'unknown';

export type OverviewStepId = 'connectIm' | 'pairing' | 'contactRoles' | 'teamMode';

export interface OverviewStep {
  readonly id: OverviewStepId;
  readonly icon: string;
  readonly title: BotHarnessKey;
  readonly hint: BotHarnessKey;
  readonly target: TeamSectionId;
  readonly optional: boolean;
  readonly state: OverviewStepState;
}

export function connectedBots(state: Pick<OverviewState, 'connections'>): readonly string[] {
  return [...new Set(state.connections.map((row) => row.botSlug))];
}

export function pendingPairingBot(state: OverviewState): string | undefined {
  const settled = new Set([
    ...state.policies.filter((policy) => policy.revision > 0).map((policy) => policy.botSlug),
    ...state.unread,
  ]);
  return connectedBots(state).find((slug) => !settled.has(slug));
}

function pairingState(state: OverviewState): OverviewStepState {
  if (state.connections.length === 0 || pendingPairingBot(state) !== undefined) return 'todo';
  return state.unread.length > 0 ? 'unknown' : 'done';
}

function contactRolesState(state: OverviewState): OverviewStepState {
  const bots = new Set(connectedBots(state));
  if (
    state.policies.some(
      (policy) => bots.has(policy.botSlug) && policy.defaultRoleId !== undefined,
    ) ||
    state.contacts.some((contact) => contact.bots.some((bot) => bot.roleIds.length > 0))
  )
    return 'done';
  return state.unread.length > 0 ? 'unknown' : 'todo';
}

export function overviewSteps(state: OverviewState): readonly OverviewStep[] {
  return [
    {
      id: 'connectIm',
      icon: 'messages-square',
      title: 'team.overview.step.connectIm',
      hint: 'team.overview.step.connectIm.hint',
      target: 'imConnections',
      optional: false,
      state: state.connections.length > 0 ? 'done' : 'todo',
    },
    {
      id: 'pairing',
      icon: 'shield-check',
      title: 'team.overview.step.pairing',
      hint: 'team.overview.step.pairing.hint',
      target: 'imConnections',
      optional: false,
      state: pairingState(state),
    },
    {
      id: 'contactRoles',
      icon: 'globe',
      title: 'team.overview.step.contactRoles',
      hint: 'team.overview.step.contactRoles.hint',
      target: 'externalRoles',
      optional: false,
      state: contactRolesState(state),
    },
    {
      id: 'teamMode',
      icon: 'users',
      title: 'team.overview.step.teamMode',
      hint: 'team.overview.step.teamMode.hint',
      target: 'members',
      optional: true,
      state: state.teamMode ? 'done' : 'todo',
    },
  ];
}

export function openSteps(state: OverviewState): readonly OverviewStep[] {
  return overviewSteps(state).filter((step) => !step.optional && step.state !== 'done');
}

export function blockedContacts(contacts: readonly ExternalContact[]): number {
  return contacts.filter((contact) => contact.bots.some((bot) => bot.status === 'blocked')).length;
}
