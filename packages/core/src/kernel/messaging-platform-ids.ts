export const messagingPlatformIds = ['feishu', 'slack', 'discord', 'weixin', 'qq'] as const;
export type MessagingPlatformId = (typeof messagingPlatformIds)[number];

export function isMessagingPlatform(value: unknown): value is MessagingPlatformId {
  return typeof value === 'string' && (messagingPlatformIds as readonly string[]).includes(value);
}
