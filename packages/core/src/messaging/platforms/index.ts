import { discordProfile } from './discord.js';
import { feishuProfile } from './feishu.js';
import { qqProfile } from './qq.js';
import { slackProfile } from './slack.js';
import type { DshImPlatformProfile, MessagingPlatformId } from './types.js';
import { weixinProfile } from './weixin.js';

export { isMessagingPlatform } from '../../kernel/messaging-platform-ids.js';
export {
  messagingPlatformIds,
  type DshImPlatformProfile,
  type MessagingPlatformId,
} from './types.js';

const profiles: { [Id in MessagingPlatformId]: DshImPlatformProfile<Id> } = {
  feishu: feishuProfile,
  slack: slackProfile,
  discord: discordProfile,
  weixin: weixinProfile,
  qq: qqProfile,
};

export function messagingPlatform(id: MessagingPlatformId): DshImPlatformProfile {
  return profiles[id];
}
