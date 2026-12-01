import { errorText } from '@botharness/host-client/bot-settings';
import type { HostCall } from '@botharness/host-client/host-answer';

import { useMemberEngines, type MemberEngines } from '../../host/member-permissions';
import { t as copy, useStrings } from '../strings';

export const ENGINE_MEMBER_UNISOLATED = 'engine-member-unisolated';

export function memberEngineRefusal(
  error: unknown,
  engines: MemberEngines | undefined,
): string | undefined {
  if (!(error instanceof Error) || !('code' in error)) return undefined;
  if (error.code !== ENGINE_MEMBER_UNISOLATED) return undefined;
  return engines === 'owner' ? copy.memberEngines.blockedOwner : copy.memberEngines.blocked;
}

export function modelErrorText(error: unknown, engines: MemberEngines | undefined): string {
  return memberEngineRefusal(error, engines) ?? errorText(error);
}

export function useMemberEngineNote(client: HostCall | undefined): string | undefined {
  const t = useStrings();
  const engines = useMemberEngines(client);
  if (engines === 'blocked') return t.memberEngines.blocked;
  return engines === 'allowed' ? t.memberEngines.unisolated : undefined;
}
