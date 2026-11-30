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
  readonly contacts: readonly ExternalContact[];
  readonly requests: number;
  readonly teamMode: boolean;
  readonly members: number;
}

export type OverviewStepId = 'connectIm' | 'pairing' | 'contactRoles' | 'teamMode';

export interface OverviewStep {
  readonly id: OverviewStepId;
  readonly icon: string;
  readonly title: BotHarnessKey;
  readonly hint: BotHarnessKey;
  readonly target: TeamSectionId;
  readonly optional: boolean;
  readonly done: boolean;
}

export function connectedBots(state: Pick<OverviewState, 'connections'>): readonly string[] {
  return [...new Set(state.connections.map((row) => row.botSlug))];
}

export function pendingPairingBot(state: OverviewState): string | undefined {
  const decided = new Set(
    state.policies.filter((policy) => policy.revision > 0).map((policy) => policy.botSlug),
  );
  return connectedBots(state).find((slug) => !decided.has(slug));
}

export function overviewSteps(state: OverviewState): readonly OverviewStep[] {
  const bots = new Set(connectedBots(state));
  const policies = state.policies.filter((policy) => bots.has(policy.botSlug));
  return [
    {
      id: 'connectIm',
      icon: 'messages-square',
      title: 'team.overview.step.connectIm',
      hint: 'team.overview.step.connectIm.hint',
      target: 'imConnections',
      optional: false,
      done: state.connections.length > 0,
    },
    {
      id: 'pairing',
      icon: 'shield-check',
      title: 'team.overview.step.pairing',
      hint: 'team.overview.step.pairing.hint',
      target: 'imConnections',
      optional: false,
      done: bots.size > 0 && pendingPairingBot(state) === undefined,
    },
    {
      id: 'contactRoles',
      icon: 'globe',
      title: 'team.overview.step.contactRoles',
      hint: 'team.overview.step.contactRoles.hint',
      target: 'externalRoles',
      optional: false,
      done:
        policies.some((policy) => policy.defaultRoleId !== undefined) ||
        state.contacts.some((contact) => contact.bots.some((bot) => bot.roleIds.length > 0)),
    },
    {
      id: 'teamMode',
      icon: 'users',
      title: 'team.overview.step.teamMode',
      hint: 'team.overview.step.teamMode.hint',
      target: 'members',
      optional: true,
      done: state.teamMode,
    },
  ];
}

export function openSteps(state: OverviewState): readonly OverviewStep[] {
  return overviewSteps(state).filter((step) => !step.optional && !step.done);
}

export function hasTeamData(state: OverviewState): boolean {
  return (
    state.requests > 0 || (state.teamMode && state.members > 1) || openSteps(state).length === 0
  );
}

export function blockedContacts(contacts: readonly ExternalContact[]): number {
  return contacts.filter((contact) => contact.bots.some((bot) => bot.status === 'blocked')).length;
}
