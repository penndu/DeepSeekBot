import { defineTool, type ToolRunContext } from '@deepseek-ai/dsh-tools';
import type { BotHarnessCore } from '../../plugin-types.js';
import { isMessagingPlatform } from '../../messaging/platforms/index.js';
import type { ChannelToolApproval } from '../../workspaces/tool-approval.js';
import {
  IM_CONFIGURATION,
  IM_SETTINGS,
  imConnectedGuidance,
  imPlatformInfo,
} from './im-catalog.js';

const description =
  'For an explicit request to connect an external messaging account, open the Owner’s setup card for a platform from connector_catalog. The Owner can reuse a connected account or authorize a new one. Never ask for secrets in chat or implement a protocol.';

const parameters = {
  platform: {
    type: 'string',
    required: true,
    description:
      'Platform id from connector_catalog: qq, weixin, feishu (including Lark), discord or slack.',
  },
} as const;

export const imConnectDirectTool = { name: 'im_connect', description, inputSchema: parameters };

export interface ImConnectRuntime {
  runtime: Pick<BotHarnessCore['runtime'], 'toolApprovalOrigin'>;
  channels: Pick<BotHarnessCore['channels'], 'get'>;
  registry: Pick<BotHarnessCore['registry'], 'get'>;
  team: Pick<BotHarnessCore['team'], 'ownerContext'>;
  externalMessaging: Pick<BotHarnessCore['externalMessaging'], 'apps' | 'setups' | 'snapshot'> &
    Partial<Pick<BotHarnessCore['externalMessaging'], 'appInventory'>>;
}

export function imConnectTool({
  core,
  live,
  botSlug,
  approval,
}: {
  core: ImConnectRuntime;
  live(call: ToolRunContext): boolean;
  botSlug: string;
  approval(): Pick<ChannelToolApproval, 'track' | 'ask' | 'executionGuard'> | undefined;
}) {
  return defineTool({
    name: 'im_connect',
    description,
    parameters,
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute({ platform }, call) {
      if (!isMessagingPlatform(platform))
        return JSON.stringify({
          status: 'invalid-platform',
          next: 'Search connector_catalog for a supported messaging platform.',
        });
      const info = imPlatformInfo(platform);
      const result = (status: string, next: string) => JSON.stringify({ status, ...info, next });
      const retry = `Open ${info.settings} to check the account. If setup still fails, collect a diagnostics bundle and include it in an issue report.`;
      const { agent, callId, signal } = call;
      if (!agent || !live(call)) return result('conversation-ended', retry);

      const query = { sessionId: agent.session.id, callId };
      const origin = core.runtime.toolApprovalOrigin?.(query);
      const ownerId = core.team.ownerContext().humanId;
      const channel = origin && core.channels.get(origin.channelId);
      const botOwner = core.registry.get(botSlug)?.ownerHumanId ?? ownerId;
      if (
        !origin ||
        channel?.type !== 'dm' ||
        channel.humanParticipants !== undefined ||
        channel.botSlug !== botSlug ||
        (channel.dmHumanId ?? botOwner) !== ownerId ||
        botOwner !== ownerId
      )
        return result(
          'owner-dm-required',
          `Ask the Host Owner to open a private chat with their Bot, or use ${info.settings}.`,
        );

      const broker = approval();
      if (!broker) return result('setup-unavailable', retry);
      const args = { platform };
      const untrack = broker.track(
        { ...call, arguments: args },
        'each-use',
        false,
        undefined,
        undefined,
        {
          origin,
          requireExplicitApproval: true,
          async beforeApprove(human) {
            if (human.caller === 'bot' || human.humanId !== core.team.ownerContext().humanId)
              return false;
            return (await core.externalMessaging.apps()).some(
              (account) =>
                account.platform === platform &&
                account.connected &&
                !account.unsupported &&
                !account.bindingMismatch &&
                account.boundBotSlug === botSlug,
            );
          },
        },
      );
      if (!untrack) return result('setup-unavailable', retry);
      try {
        const decision = await broker.ask({ agent, toolName: 'im_connect', callId, signal });
        if (
          decision !== 'allowed-once' ||
          !broker.executionGuard(agent, callId)?.('im_connect', args)
        )
          return result(
            decision === 'rejected' ? 'declined' : 'setup-incomplete',
            `The Owner can continue in ${info.settings}. ${IM_CONFIGURATION}`,
          );
        const accounts = (await core.externalMessaging.apps()).filter(
          (app) =>
            app.platform === platform &&
            app.connected &&
            !app.unsupported &&
            !app.bindingMismatch &&
            app.boundBotSlug === botSlug,
        );
        if (accounts.length === 0)
          return result(
            'account-not-bound',
            `Bind the authorized account to this Bot in ${IM_SETTINGS}. ${retry}`,
          );
        const bindingIds = new Set(accounts.map((app) => app.bindingId));
        const { grants } = await core.externalMessaging.snapshot(botSlug, 'saved');
        const groups = grants
          .filter(
            (grant) =>
              bindingIds.has(grant.bindingId) &&
              !grant.revokedAt &&
              grant.receiveScope?.kind === 'group' &&
              grant.receiveTargetChannelId !== undefined,
          )
          .slice(0, 20)
          .map((grant) => grant.targetName);
        return JSON.stringify({
          status: 'connected',
          ...info,
          ...imConnectedGuidance(platform),
          accountCount: accounts.length,
          groups,
        });
      } finally {
        untrack();
      }
    },
  });
}
