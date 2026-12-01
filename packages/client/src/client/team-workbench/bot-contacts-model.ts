import type { readMessagingSnapshot } from '@botharness/host-client/messaging';
import type { ExternalContact } from '@botharness/host-protocol/external-contacts';
import type { BotHarnessKey } from '../locale.js';
import type { TeamModeView } from '../team-bridge.js';
import { MANAGE_MEMBERS, canManage } from '../team-roles-bridge.js';
import { canManageBotContacts } from './sections.js';

type Snapshot = Awaited<ReturnType<typeof readMessagingSnapshot>>;

export type ContactPairing = NonNullable<Snapshot['pairings']>[number];

export const EXCEPTION_CAPABILITIES = [
  'approve',
  'reject',
  'review-pairing',
  'save-rules',
] as const;

export type ExceptionCapability = (typeof EXCEPTION_CAPABILITIES)[number];

export type ExceptionChoice = 'allow' | 'unset' | 'deny';

export type ExceptionChoices = Readonly<Record<ExceptionCapability, ExceptionChoice>>;

export const EXCEPTION_LABEL = {
  approve: 'pairing.approveCapability',
  reject: 'pairing.rejectCapability',
  'review-pairing': 'pairing.reviewCapability',
  'save-rules': 'pairing.rulesCapability',
} as const satisfies Record<ExceptionCapability, BotHarnessKey>;

export const EXCEPTION_CHOICES: readonly ExceptionChoice[] = ['allow', 'unset', 'deny'];

export type BotContactsTabId = 'external' | 'internal';

export interface BotContactsAccess {
  readonly manage: boolean;
  readonly owner: boolean;
  readonly seesAllMembers: boolean;
}

export function botContactsAccess(view: TeamModeView, ownerHumanId: string): BotContactsAccess {
  return {
    manage: canManageBotContacts(view.viewer, ownerHumanId),
    owner: view.viewer.owner,
    seesAllMembers: canManage(view.viewer, MANAGE_MEMBERS),
  };
}

export function contactPairings(
  snapshot: Pick<Snapshot, 'identities' | 'pairings'>,
  contact: Pick<ExternalContact, 'platform' | 'workspaceId' | 'actorId'>,
): readonly ContactPairing[] {
  const apps = new Set(
    (snapshot.identities ?? [])
      .filter(
        (identity) =>
          identity.platform === contact.platform &&
          (contact.workspaceId === null || identity.contactWorkspaceId === contact.workspaceId),
      )
      .map((identity) => identity.id),
  );
  return (snapshot.pairings ?? []).filter(
    (pairing) =>
      pairing.status === 'approved' &&
      pairing.purpose === 'conversation' &&
      pairing.actorId === contact.actorId &&
      apps.has(pairing.bindingId),
  );
}

export function exceptionChoices(pairing: Pick<ContactPairing, 'permissionExceptions'>) {
  const allow: readonly string[] = pairing.permissionExceptions?.allow ?? [];
  const deny: readonly string[] = pairing.permissionExceptions?.deny ?? [];
  return Object.fromEntries(
    EXCEPTION_CAPABILITIES.map((capability) => [
      capability,
      deny.includes(capability) ? 'deny' : allow.includes(capability) ? 'allow' : 'unset',
    ]),
  ) as ExceptionChoices;
}

export function exceptionLists(choices: ExceptionChoices): {
  allow: ExceptionCapability[];
  deny: ExceptionCapability[];
} {
  return {
    allow: EXCEPTION_CAPABILITIES.filter((capability) => choices[capability] === 'allow'),
    deny: EXCEPTION_CAPABILITIES.filter((capability) => choices[capability] === 'deny'),
  };
}

export function changedChoices(
  from: ExceptionChoices,
  to: ExceptionChoices,
): Partial<ExceptionChoices> {
  return Object.fromEntries(
    EXCEPTION_CAPABILITIES.filter((capability) => from[capability] !== to[capability]).map(
      (capability) => [capability, to[capability]],
    ),
  );
}

export function sameChoices(left: ExceptionChoices, right: ExceptionChoices): boolean {
  return EXCEPTION_CAPABILITIES.every((capability) => left[capability] === right[capability]);
}
