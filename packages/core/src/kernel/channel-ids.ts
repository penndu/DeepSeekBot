import { createHash } from 'node:crypto';

export function dmChannelId(botSlug: string): string {
  return `dm-${botSlug}`;
}

export function botDmChannelId(firstBotSlug: string, secondBotSlug: string): string {
  const pair = [firstBotSlug, secondBotSlug].sort();
  return `dm-bots-${createHash('sha256').update(JSON.stringify(pair)).digest('hex').slice(0, 32)}`;
}
