import type { DatabaseSync } from 'node:sqlite';
import type { ChannelMessage } from './channel.js';

export const GROUP_REPLY_WAKE_LIMIT = 16;
export const blockedGroupWakeBotIds = Symbol('blockedGroupWakeBotIds');

export function getBlockedGroupWakeBotIds(message: ChannelMessage): readonly string[] | undefined {
  const tagged: ChannelMessage & { [blockedGroupWakeBotIds]?: readonly string[] } = message;
  return tagged[blockedGroupWakeBotIds];
}

export const GROUP_REPLY_WAKE_COUNT_SQL = `
  SELECT COUNT(*) AS used FROM (
    SELECT 1
    FROM source_events e
    JOIN inbox_admissions a ON a.source_event_id = e.source_event_id
    WHERE e.source_kind = 'bot-message'
      AND e.channel_id = ?
      AND json_extract(e.payload_json, '$.botCausation.rootSourceEventId') IS NOT NULL
      AND json_extract(e.payload_json, '$.botCausation.rootSourceEventId') = ?
      AND (a.reason = 'group-mention' OR (a.reason = 'group-ordinary' AND a.wake_count IS NOT NULL))
    LIMIT ?
  )
`;

export function groupReplyWakesRemaining(
  db: DatabaseSync,
  channelId: string,
  rootSourceEventId: string,
): number {
  const row = db
    .prepare(GROUP_REPLY_WAKE_COUNT_SQL)
    .get(channelId, rootSourceEventId, GROUP_REPLY_WAKE_LIMIT);
  const used = row?.used;
  if (typeof used !== 'number') throw new Error('Invalid Group reply wake count');
  return GROUP_REPLY_WAKE_LIMIT - used;
}
