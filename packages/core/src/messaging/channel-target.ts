import { type HumanContext } from '../humans/context.js';
import type { DatabaseSync } from 'node:sqlite';
import {
  dmChannelId,
  isChannelRecord,
  type ChannelMessage,
  type ChannelRecord,
} from '../channels/channel.js';
import { projectBridgeMessage } from '../channels/bridge-message.js';
import type { ExternalSource } from './inbound.js';
import { MessagingError } from './provider.js';

export function humanBridgeChannel(
  human: HumanContext,
  db: DatabaseSync,
  channelId: string,
): ChannelRecord {
  const row = db
    .prepare('SELECT record_json FROM channel_records WHERE channel_id = ?')
    .get(channelId) as { record_json: string } | undefined;
  const record: unknown = row && JSON.parse(row.record_json);
  if (
    !isChannelRecord(record, channelId) ||
    (record.type === 'dm' &&
      (!record.botSlug ||
        record.members.length !== 1 ||
        record.id !== dmChannelId(record.botSlug))) ||
    record.deletedAt ||
    (record.type !== 'dm' &&
      !db
        .prepare(
          'SELECT 1 FROM channel_human_members WHERE channel_id = ? AND human_id = ? AND left_at IS NULL',
        )
        .get(channelId, human.humanId))
  )
    throw new MessagingError('channel-unavailable');
  return record;
}

export function bridgeChannel(
  human: HumanContext,
  db: DatabaseSync,
  channelId: string,
  botSlug: string,
  requireHuman = false,
): ChannelRecord {
  const row = db
    .prepare('SELECT record_json FROM channel_records WHERE channel_id = ?')
    .get(channelId) as { record_json: string } | undefined;
  const record: unknown = row && JSON.parse(row.record_json);
  if (
    !isChannelRecord(record, channelId) ||
    (record.type === 'dm' &&
      (!record.botSlug ||
        record.members.length !== 1 ||
        record.id !== dmChannelId(record.botSlug))) ||
    record.deletedAt ||
    !record.members.includes(botSlug) ||
    (requireHuman &&
      record.type !== 'dm' &&
      !db
        .prepare(
          'SELECT 1 FROM channel_human_members WHERE channel_id = ? AND human_id = ? AND left_at IS NULL',
        )
        .get(channelId, human.humanId))
  )
    throw new MessagingError('channel-unavailable');
  return record;
}

export function placeBridgeSource(
  human: HumanContext,
  db: DatabaseSync,
  source: ExternalSource,
  botSlug: string | undefined,
): { channelId: string; message: ChannelMessage; revision: number } | undefined {
  if (!source.localChannelId) return;
  if (botSlug === undefined) humanBridgeChannel(human, db, source.localChannelId);
  else bridgeChannel(human, db, source.localChannelId, botSlug);
  const prior = db
    .prepare(
      'SELECT channel_id FROM channel_placements WHERE source_event_id = ? AND channel_id = ?',
    )
    .get(source.id, source.localChannelId) as { channel_id: string } | undefined;
  if (prior) {
    if (prior.channel_id !== source.localChannelId) throw new MessagingError('source-conflict');
    return;
  }
  const next = db
    .prepare(
      'SELECT COALESCE(MAX(revision), 0) + 1 AS revision FROM channel_placements WHERE channel_id = ?',
    )
    .get(source.localChannelId) as { revision: number };
  db.prepare(
    'INSERT INTO channel_placements (channel_id, revision, source_event_id, message_id) VALUES (?, ?, ?, ?)',
  ).run(source.localChannelId, next.revision, source.id, source.id);
  db.prepare(
    'UPDATE source_events SET channel_id = ?, message_id = ? WHERE source_event_id = ? AND channel_id IS NULL',
  ).run(source.localChannelId, source.id, source.id);
  return {
    channelId: source.localChannelId,
    message: {
      ...projectBridgeMessage(source, source.body, source.localChannelId),
      channelRevision: next.revision,
    },
    revision: next.revision,
  };
}
