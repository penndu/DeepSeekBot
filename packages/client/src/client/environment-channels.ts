import type { ChannelSummary } from './store.js';
import type { RemoteHost, RemoteConversationTarget } from './remote-hosts.js';
import type { RosterChannel, RosterView } from '@botharness/host-client/client';
import {
  DEFAULT_BOT_MODE_SORT,
  PINNED_SORT_SCOPE_ID,
} from '@botharness/host-client/shared/bot-mode-settings';
import { parseChannelRecord } from './bridge.js';
import { isHumanDmChannel } from './channel-kind.js';

export function remoteHumanDmChannels(roster: RosterView | undefined): ChannelSummary[] {
  return (roster?.activityChannels ?? [])
    .filter((channel) => channel.deletedAt === undefined)
    .map(parseChannelRecord)
    .filter(
      (channel): channel is ChannelSummary => channel !== undefined && isHumanDmChannel(channel),
    );
}

export function remoteChannelRows(remote: RemoteHost): (RemoteConversationTarget & {
  key: string;
  unread: number;
  preview?: string;
  previewAt?: string;
})[] {
  const roster = remote.snapshot.roster;
  if (roster === undefined) return [];
  const hostId = remote.host.hostId;
  const unread = remote.inbox.status === 'ready' ? (remote.inbox.unread ?? {}) : {};
  const hidden = new Set(roster.arrangement?.hidden ?? []);
  const projected = new Set(roster.channels.map((channel) => channel.id));
  const channels: Pick<RosterChannel, 'id' | 'name' | 'preview' | 'previewAt'>[] = [
    ...roster.channels,
    ...remoteHumanDmChannels(roster)
      .filter((channel) => !projected.has(channel.id))
      .map((channel) => ({
        id: channel.id,
        name: channel.name,
        ...(channel.latestMessage === undefined
          ? {}
          : { preview: channel.latestMessage.body, previewAt: channel.latestMessage.at }),
      })),
  ];
  return [
    ...roster.bots
      .filter((bot) => !hidden.has(bot.dmChannelId ?? ''))
      .map((bot) => ({
        key: `bot:${bot.slug}`,
        hostId,
        title: bot.displayName,
        botSlug: bot.slug,
        unread: bot.dmChannelId === undefined ? 0 : (unread[bot.dmChannelId] ?? 0),
        ...(bot.preview === undefined ? {} : { preview: bot.preview }),
        ...(bot.previewAt === undefined ? {} : { previewAt: bot.previewAt }),
      })),
    ...channels
      .filter((channel) => !hidden.has(channel.id))
      .map((channel) => ({
        key: `channel:${channel.id}`,
        hostId,
        title: channel.name,
        channelId: channel.id,
        unread: unread[channel.id] ?? 0,
        ...(channel.preview === undefined ? {} : { preview: channel.preview }),
        ...(channel.previewAt === undefined ? {} : { previewAt: channel.previewAt }),
      })),
  ].sort(
    (a, b) => (b.previewAt ?? '').localeCompare(a.previewAt ?? '') || a.key.localeCompare(b.key),
  );
}

export type EnvironmentChannel =
  | { kind: 'local'; key: string; at: string; channel: ChannelSummary }
  | {
      kind: 'remote';
      key: string;
      at: string;
      remote: RemoteHost;
      row: ReturnType<typeof remoteChannelRows>[number];
    };

export function splitRemoteChannelPins(
  roster: RosterView | undefined,
  rows: ReturnType<typeof remoteChannelRows>,
) {
  const pins = roster?.arrangement?.pins;
  if (roster === undefined || pins === undefined || pins.length === 0) {
    return { pinned: [], unpinned: rows };
  }

  const byId = new Map(rows.flatMap((row) => (row.channelId ? [[row.channelId, row]] : [])));
  const bySlug = new Map(rows.flatMap((row) => (row.botSlug ? [[row.botSlug, row]] : [])));
  for (const bot of roster.bots) {
    const row = bySlug.get(bot.slug);
    if (row !== undefined && bot.dmChannelId !== undefined) byId.set(bot.dmChannelId, row);
  }
  const saved = new Set(pins.flatMap((id) => byId.get(id) ?? bySlug.get(id) ?? []));
  const mode =
    roster.sorting?.sortModes[PINNED_SORT_SCOPE_ID] ??
    roster.sorting?.sortMode ??
    DEFAULT_BOT_MODE_SORT;
  return {
    pinned: mode === 'manual' ? [...saved] : rows.filter((row) => saved.has(row)),
    unpinned: rows.filter((row) => !saved.has(row)),
  };
}

export function mixedEnvironmentChannels(
  local: { pinned: readonly ChannelSummary[]; unpinned: readonly ChannelSummary[] },
  hosts: readonly RemoteHost[],
  query: string,
) {
  const needle = query.trim().toLocaleLowerCase();
  const localEntry = (channel: ChannelSummary): EnvironmentChannel => ({
    kind: 'local',
    key: JSON.stringify(['local', channel.id]),
    at: channel.latestMessage?.at ?? '',
    channel,
  });
  const pinned = local.pinned.map(localEntry);
  const unpinned = local.unpinned.map(localEntry);
  for (const remote of [...hosts].sort((a, b) => a.host.hostId.localeCompare(b.host.hostId))) {
    const rows = remoteChannelRows(remote).filter(
      (row) => !needle || row.title.toLocaleLowerCase().includes(needle),
    );
    const remoteEntry = (row: (typeof rows)[number]): EnvironmentChannel => ({
      kind: 'remote',
      key: JSON.stringify([row.hostId, row.key]),
      at: row.previewAt ?? '',
      remote,
      row,
    });
    const groups = splitRemoteChannelPins(remote.snapshot.roster, rows);
    pinned.push(...groups.pinned.map(remoteEntry));
    unpinned.push(...groups.unpinned.map(remoteEntry));
  }
  unpinned.sort((a, b) => b.at.localeCompare(a.at) || a.key.localeCompare(b.key));
  return { pinned, unpinned };
}
