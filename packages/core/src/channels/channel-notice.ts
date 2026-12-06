import type { ChannelMessage } from './channel.js';

export const CHANNEL_NOTICE_FIELDS = [
  'botDmAction',
  'botCreateAction',
  'botChannelPost',
  'memoryCommit',
  'modelSwitch',
  'managementGrant',
  'toolAutoApproval',
  'toolAutoApprovalPause',
] as const;

type ChannelNoticeShape = Partial<
  Record<keyof Pick<ChannelMessage, (typeof CHANNEL_NOTICE_FIELDS)[number]>, unknown>
>;

export function isChannelNotice(message: ChannelNoticeShape): boolean {
  return CHANNEL_NOTICE_FIELDS.some((field) => message[field] !== undefined);
}

export function latestTurnMessageId(
  messages: readonly (ChannelNoticeShape & { id: string })[],
): string | undefined {
  return messages.findLast((message) => !isChannelNotice(message))?.id;
}

export function notChannelNoticeSql(payloadColumn: string): string {
  return CHANNEL_NOTICE_FIELDS.map(
    (field) => `json_type(${payloadColumn}, '$.${field}') IS NULL`,
  ).join(' AND ');
}

export function channelPreviewMessage<
  T extends { deliveries?: unknown; humanReceipts?: unknown; reactions?: unknown },
>(message: T): Omit<T, 'deliveries' | 'humanReceipts' | 'reactions'> {
  const {
    deliveries: _deliveries,
    humanReceipts: _receipts,
    reactions: _reactions,
    ...preview
  } = message;
  return preview;
}

export const CHANNEL_LIST_PREVIEW_CHARS = 140;

export function channelListPreviewMessage<
  T extends { id: string; at: string; author?: unknown; body: string; voiceCallRecord?: unknown },
>(message: T): Pick<T, 'id' | 'at' | 'author' | 'body' | 'voiceCallRecord'> {
  const body = message.body.replace(/\s+/gu, ' ').trim();
  return {
    id: message.id,
    at: message.at,
    ...(message.author === undefined ? {} : { author: message.author }),
    body:
      body.length <= CHANNEL_LIST_PREVIEW_CHARS
        ? body
        : `${body.slice(0, CHANNEL_LIST_PREVIEW_CHARS - 1)}…`,
    ...(message.voiceCallRecord === undefined ? {} : { voiceCallRecord: message.voiceCallRecord }),
  } as Pick<T, 'id' | 'at' | 'author' | 'body' | 'voiceCallRecord'>;
}
