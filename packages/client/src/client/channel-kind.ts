import { isPrivateAccessNoticeChannel as isNoticeRecord } from '@botharness/host-protocol/wire';
import type { BotHarnessTranslate } from './locale.js';
import type { BotSummary, ChannelSummary } from './store.js';

export function isHumanDmChannel(channel: ChannelSummary | undefined): boolean {
  return channel?.type === 'dm' && channel.humanParticipants?.length === 2;
}

export function isPrivateAccessNoticeChannel(channel: ChannelSummary | undefined): boolean {
  return channel?.type === 'dm' && channel.botSlug === undefined && isNoticeRecord(channel);
}

export function isRosterHumanChannel(channel: ChannelSummary | undefined): boolean {
  return isHumanDmChannel(channel) || isPrivateAccessNoticeChannel(channel);
}

export function channelDisplayName(channel: ChannelSummary, t: BotHarnessTranslate): string {
  return isPrivateAccessNoticeChannel(channel) ? t('privateAccess.channelName') : channel.name;
}

export function isHumanReadOnlyDmChannel(channel: ChannelSummary | undefined): boolean {
  return channel?.type === 'dm' && channel.botSlug === undefined && !isHumanDmChannel(channel);
}

export function hasChannelBots(channel: ChannelSummary | undefined): boolean {
  return (
    channel !== undefined &&
    (channel.botSlug !== undefined || channel.remoteBot !== undefined || channel.members.length > 0)
  );
}

export function isBotDmChannel(channel: ChannelSummary | undefined): boolean {
  return (
    channel?.type === 'dm' &&
    channel.botSlug === undefined &&
    !isHumanDmChannel(channel) &&
    (channel.remoteBot === undefined ? channel.members.length === 2 : channel.members.length === 1)
  );
}

export function botDmTitle(channel: ChannelSummary, bots: readonly BotSummary[]): string {
  const names = channel.members.map(
    (slug) => bots.find((bot) => bot.slug === slug)?.displayName ?? slug,
  );
  if (channel.remoteBot !== undefined) names.push(channel.remoteBot.displayName);
  return names.join(' ↔ ');
}
