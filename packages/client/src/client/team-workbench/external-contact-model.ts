import type {
  ExternalContact,
  ExternalContactBot,
  ExternalContactStatusFilter,
} from '@botharness/host-protocol/external-contacts';
import { externalPlatformLabel } from '../bridge-source-label.js';
import type { BotHarnessTranslate } from '../locale.js';
import { refusalCode } from './external-role-model.js';

export type ContactBotStatus = ExternalContactBot['status'];

export const CONTACT_FILTERS: readonly ExternalContactStatusFilter[] = [
  'all',
  'paired',
  'blocked',
  'requested',
];

export const CONTACT_BOT_STATUS = {
  paired: { label: 'team.externalContacts.status.paired', tone: 'success' },
  blocked: { label: 'team.externalContacts.status.blocked', tone: 'danger' },
  requested: { label: 'team.externalContacts.status.requested', tone: 'info' },
  unpaired: { label: 'team.externalContacts.status.unpaired', tone: 'neutral' },
} as const satisfies Record<ContactBotStatus, { label: string; tone: string }>;

const STATUS_RANK: readonly ContactBotStatus[] = ['blocked', 'requested', 'paired', 'unpaired'];

export function leadingStatus(contact: ExternalContact): ContactBotStatus | undefined {
  return STATUS_RANK.find((status) => contact.bots.some((bot) => bot.status === status));
}

export function contactName(contact: ExternalContact): string {
  return contact.name ?? contact.actorId;
}

export function platformName(t: BotHarnessTranslate, contact: ExternalContact): string {
  return externalPlatformLabel(contact.platform, t);
}

export function blocksCrossApp(contact: ExternalContact): boolean {
  return (
    contact.platform === 'discord' || (contact.platform === 'slack' && contact.workspaceId !== null)
  );
}

export function reachText(t: BotHarnessTranslate, contact: ExternalContact): string {
  return t(
    blocksCrossApp(contact)
      ? 'team.externalContacts.reach.crossApp'
      : 'team.externalContacts.reach.app',
    { platform: platformName(t, contact) },
  );
}

const REFUSAL_TEXT = {
  'permission-required': 'team.externalContacts.error.permission',
  'sender-block-owner': 'team.externalContacts.error.owner',
  'contact-not-found': 'team.externalContacts.error.notFound',
} as const;

export function contactErrorText(t: BotHarnessTranslate, error: unknown): string {
  const code = refusalCode(error);
  return t(
    code !== undefined && Object.hasOwn(REFUSAL_TEXT, code)
      ? REFUSAL_TEXT[code as keyof typeof REFUSAL_TEXT]
      : 'team.error.generic',
  );
}
