const PLATFORMS = ['qq', 'weixin', 'feishu', 'discord', 'slack'] as const;

export type ImConnectPlatform = (typeof PLATFORMS)[number];

export function imConnectPlatform(tool: string, input: string): ImConnectPlatform | undefined {
  if (tool !== 'im_connect') return undefined;
  try {
    const args: unknown = JSON.parse(input);
    if (typeof args !== 'object' || args === null || !('platform' in args)) return undefined;
    return PLATFORMS.find((platform) => platform === args.platform);
  } catch {
    return undefined;
  }
}
