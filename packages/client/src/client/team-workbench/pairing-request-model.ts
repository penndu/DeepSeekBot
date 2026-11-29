import type { HostExternalRole } from '@botharness/host-protocol/external-roles';
import type { readPairingRequests } from '@botharness/host-client/messaging';
import { externalPlatformLabel } from '../bridge-source-label.js';
import type { BotHarnessTranslate } from '../locale.js';
import { coversBot, refusalCode, STALE_EXTERNAL_ROLE } from './external-role-model.js';
import type { BotEntry } from './external-roles-section.js';

export type PendingPairingRequest = Awaited<
  ReturnType<typeof readPairingRequests>
>['requests'][number];

export interface PersonFocus {
  readonly actorId: string;
  readonly botSlug: string;
}

export const STALE_PAIRING = 'pairing-stale';

const STALE_CODES: ReadonlySet<string> = new Set([STALE_PAIRING, STALE_EXTERNAL_ROLE]);

export function isStaleRefusal(error: unknown): boolean {
  const code = refusalCode(error);
  return code !== undefined && STALE_CODES.has(code);
}

const REFUSAL_TEXT = {
  [STALE_PAIRING]: 'team.requests.error.stale',
  [STALE_EXTERNAL_ROLE]: 'team.requests.error.stale',
  'pairing-capacity': 'team.requests.error.capacity',
  'permission-required': 'team.requests.error.permission',
} as const;

export function requestErrorText(t: BotHarnessTranslate, error: unknown): string {
  const code = refusalCode(error);
  return t(
    code !== undefined && Object.hasOwn(REFUSAL_TEXT, code)
      ? REFUSAL_TEXT[code as keyof typeof REFUSAL_TEXT]
      : 'team.error.generic',
  );
}

export function requesterName(request: PendingPairingRequest): string {
  return request.actorName ?? request.actorId;
}

export function rolesForBot(
  roles: readonly HostExternalRole[],
  slug: string,
): readonly HostExternalRole[] {
  return roles.filter((role) => coversBot(role.botScope, slug));
}

export function otherBotsInScope(
  role: HostExternalRole,
  bots: readonly BotEntry[],
  request: Pick<PendingPairingRequest, 'botSlug' | 'crossApp'>,
): readonly BotEntry[] {
  if (!request.crossApp) return [];
  return bots.filter((bot) => bot.slug !== request.botSlug && coversBot(role.botScope, bot.slug));
}

export function appOnlyText(
  t: BotHarnessTranslate,
  request: Pick<PendingPairingRequest, 'platform' | 'accountName'>,
): string {
  return t('team.requests.reach.app', {
    platform: externalPlatformLabel(request.platform, t),
    app: request.accountName,
  });
}

export function matchesPerson(
  focus: PersonFocus,
  actorId: string,
  botSlugs: readonly string[],
): boolean {
  return focus.actorId === actorId && botSlugs.includes(focus.botSlug);
}

export function formatMoment(t: BotHarnessTranslate, at: string): string {
  const time = Date.parse(at);
  if (!Number.isFinite(time)) return at;
  return new Intl.DateTimeFormat(t('time.intlLocale'), {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(time);
}
