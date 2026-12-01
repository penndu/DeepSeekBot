import type { MessagingApp } from '../../messaging/outbound-types.js';
import { messagingPlatformIds, type MessagingPlatformId } from '../../messaging/platforms/index.js';

export const IM_SETTINGS = 'Settings › IM Bots';
export const IM_CONFIGURATION =
  'Connecting external messaging uses the existing account setup flow. Do not write code, inspect protocols, or ask for credentials in chat.';

const platforms: Record<
  MessagingPlatformId,
  {
    name: string;
    aliases: RegExp;
    groups: boolean;
    authorize: string;
    receive: string;
    setupReceive?: string;
  }
> = {
  qq: {
    name: 'QQ',
    aliases: /\bqq\b|扣扣|qq群/iu,
    groups: true,
    authorize:
      'Scan the QR code with QQ to create a bot, or enter an existing Tencent App ID and App Secret in Manual setup.',
    receive:
      'Add the QQ bot to the intended group and @mention it. Select the received conversation in External identities to manage or sync it.',
  },
  weixin: {
    name: 'WeChat',
    aliases: /\bwechat\b|\bweixin\b|微信/iu,
    groups: false,
    authorize:
      'Scan the QR code with WeChat, then enter the verification code in the form if prompted. Start a new scan if the code expires.',
    receive: 'Send it a WeChat direct message.',
    setupReceive: 'Bind the account to your Bot and send it a WeChat direct message.',
  },
  feishu: {
    name: 'Feishu / Lark',
    aliases: /\bfeishu\b|\blark\b|飞书/iu,
    groups: true,
    authorize:
      'Choose Feishu or Lark and enter the App ID and App Secret from its developer console in the form.',
    receive:
      'Add the app to the intended chat and @mention it. Manage or sync the received chat in External identities.',
    setupReceive:
      'Bind the app to your Bot, add it to the intended chat, and @mention it. Manage or sync the received chat in External identities.',
  },
  discord: {
    name: 'Discord',
    aliases: /\bdiscord\b/iu,
    groups: true,
    authorize:
      'Enter the Bot Token from the Discord Developer Portal and invite the Discord bot to your server.',
    receive:
      'Invite the Discord bot to your server if needed, then @mention it in the intended channel. Manage the channel in External identities.',
    setupReceive:
      'Bind the app to your Bot, then @mention it in the intended Discord channel. Manage the channel in External identities.',
  },
  slack: {
    name: 'Slack',
    aliases: /\bslack\b/iu,
    groups: true,
    authorize:
      'In the Slack app console, enable Socket Mode and install the app. Enter the Bot Token and App-level Token in Settings.',
    receive:
      'Add the app to the intended Slack channel and @mention it. Manage the channel in External identities.',
    setupReceive:
      'Bind the app to your Bot, add it to the intended Slack channel, and @mention it. Manage the channel in External identities.',
  },
};

export function imPlatformInfo(platform: MessagingPlatformId) {
  const { name, authorize, receive, setupReceive } = platforms[platform];
  return {
    id: platform,
    name,
    settings: `${IM_SETTINGS} › ${name}`,
    steps: [
      `Open ${IM_SETTINGS} › ${name}, or use the setup card when available.`,
      authorize,
      setupReceive ?? receive,
    ],
  };
}

export function imConnectedGuidance(platform: MessagingPlatformId) {
  const next = platforms[platform].receive;
  return { steps: [next], next };
}

export function matchingImPlatforms(query: string | undefined) {
  const term = query?.trim() ?? '';
  const matches = messagingPlatformIds.filter((platform) => platforms[platform].aliases.test(term));
  if (matches.length > 0) return matches;
  if (/接(?:入)?(?:一)?(?:个)?群|\bconnect (?:(?:a|my|the) )?group\b/iu.test(term))
    return messagingPlatformIds.filter((platform) => platforms[platform].groups);
  return term === '' ||
    /\bim\b|messaging|即时通讯|即时通信|聊天平台|外部聊天|接入机器人/iu.test(term)
    ? messagingPlatformIds
    : [];
}

export function imCatalogFor({
  query,
  apps,
  reconnectOnly = [],
  setups,
  botSlug,
}: {
  query?: string | undefined;
  apps: readonly MessagingApp[];
  reconnectOnly?: readonly { providerId: string }[];
  setups: readonly { platform: MessagingPlatformId }[];
  botSlug: string;
}) {
  return matchingImPlatforms(query).map((platform) => {
    const saved = apps.filter(
      (app) => app.platform === platform && !app.unsupported && !app.bindingMismatch,
    );
    const connected = saved.filter((app) => app.connected);
    const bound = connected.some((app) => app.boundBotSlug === botSlug);
    const reusable = saved.filter((app) => !app.reuseUnsupported);
    const state = bound
      ? 'bound-here'
      : reusable.some((app) => app.connected && app.boundBotSlug === undefined)
        ? 'available'
        : reusable.some((app) => app.connected)
          ? 'bound-elsewhere'
          : reusable.length > 0 ||
              reconnectOnly.some(({ providerId }) => providerId === `dsh-im/${platform}`)
            ? 'disconnected'
            : apps.some((app) => app.platform === platform)
              ? 'unavailable'
              : 'none';
    const setup = setups.some((item) => item.platform === platform);
    const native = platform === 'qq' || platform === 'discord' || platform === 'slack';
    const entry = {
      kind: 'im',
      ...imPlatformInfo(platform),
      connected: connected.length > 0,
      state,
      authorization: setup ? 'in-card' : native ? 'desktop-card' : 'settings',
    };
    if (state === 'bound-here') {
      const { steps, next } = imConnectedGuidance(platform);
      return { ...entry, steps, next: `Already connected to this Bot. ${next}` };
    }
    const open = `For an explicit setup request, call im_connect with platform ${platform}.`;
    const next = {
      available: `${open} Suggest that the Owner reuse a connected account on the card.`,
      'bound-elsewhere': `${open} The Owner can confirm moving a connected account from its current Bot.`,
      disconnected: `${open} Suggest that the Owner try reconnecting before authorizing again.`,
      unavailable: `${open} Reuse is unavailable for the saved account. Continue with the existing setup flow.`,
      none:
        setup || native
          ? `${open} The Owner authorizes on the desktop card or in Settings if the provider is unavailable there.`
          : `${open} The card takes the Owner to the native Settings authorization flow.`,
    }[state];
    return { ...entry, next };
  });
}
