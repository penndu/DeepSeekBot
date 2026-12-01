import type { Principal } from '@deepseek-ai/dsh-typert-protocol';
import type {
  RemoteAccessBinding,
  RemoteAccessCondition,
  RemoteAccessPolicy,
} from '@deepseek-ai/dsh-api-remote-access';
import { humanContext, type HumanContext } from '../../humans/context.js';
import type { MemberPrincipal, TeamService } from '../../team/service.js';
import {
  MEMBER_CHANNEL_METHODS,
  MEMBER_APPROVAL_METHODS,
  MEMBER_METHODS,
} from '../../team/member-methods.js';
const channelMethods = new Set<string>([...MEMBER_CHANNEL_METHODS, ...MEMBER_APPROVAL_METHODS]);

export function memberDenial(
  team: TeamService,
  principal: Principal,
  method: string,
  args: Readonly<Record<string, unknown>> | undefined,
): string | undefined {
  if (principal.kind !== 'botharness-member') return undefined;
  const member = team.member(principal.humanId);
  if (member?.mustChangePassword && !['teamMode', 'memberPasswordChange'].includes(method))
    return 'password-change-required';
  return channelDenial(team, humanContext(principal.humanId), method, args);
}

export function channelDenial(
  team: TeamService,
  human: HumanContext,
  method: string,
  args: Readonly<Record<string, unknown>> | undefined,
): string | undefined {
  if (!channelMethods.has(method) || args === undefined) return undefined;
  const id = args['channelId'];
  if (typeof id === 'string' && team.channelAccess.canRead(human, id)) return undefined;
  return typeof id === 'string' &&
    MEMBER_APPROVAL_METHODS.some((name) => name === method) &&
    typeof args['messageId'] === 'string' &&
    team.approvals.ownsRequest(human, id, args['messageId'])
    ? undefined
    : 'channel-not-found';
}

export function memberPolicy(team: TeamService): RemoteAccessPolicy<MemberPrincipal> {
  return {
    bindings(principal): readonly RemoteAccessBinding[] {
      if (!team.resolve(principal)) return [];
      const condition: RemoteAccessCondition<'global'> = (request) => {
        const reason = memberDenial(
          team,
          principal,
          request.action.slice('botharness/'.length),
          request.args,
        );
        if (reason !== undefined) return { kind: 'deny', reason };
        return { kind: 'allow' };
      };
      return [
        {
          resource: { kind: 'global' },
          role: {
            name: 'botharness-member',
            resource: 'global',
            actions: [...MEMBER_METHODS].map((method) => `botharness/${method}` as const),
          },
          condition,
        },
      ];
    },
  };
}
