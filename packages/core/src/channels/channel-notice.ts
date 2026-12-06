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

const LIST_ROW_FIELDS = [
  'author',
  'attachments',
  'voiceCallRecord',
  'turnStop',
  'memberDeparture',
  'approval',
  'toolApprovalDecision',
  'contentPurge',
] as const;

const LIST_ROW_REQUEST_INPUT_TOOLS: ReadonlySet<unknown> = new Set([
  'bot_create',
  'deepseekbot create',
  'connector_request',
]);

function listRowToolRequest(value: unknown): unknown {
  if (typeof value !== 'object' || value === null) return value;
  const request = value as Record<string, unknown>;
  if (request['masked'] === true) return request;
  const kept: Record<string, unknown> = {};
  for (const key of [
    'sessionId',
    'callId',
    'toolName',
    'role',
    'cwd',
    'connectorAction',
    'connectorRequest',
    'connectorRequestOrigin',
  ])
    if (request[key] !== undefined) kept[key] = request[key];
  kept['input'] = LIST_ROW_REQUEST_INPUT_TOOLS.has(request['toolName']) ? request['input'] : '';
  return kept;
}

export function channelListPreviewMessage<T extends { id: string; at: string; body: string }>(
  message: T,
): Pick<T, 'id' | 'at' | 'body'> & Partial<T> {
  const source = message as T & Record<string, unknown>;
  const body = message.body.replace(/\s+/gu, ' ').trim();
  const preview: Record<string, unknown> = {
    id: message.id,
    at: message.at,
    body:
      body.length <= CHANNEL_LIST_PREVIEW_CHARS
        ? body
        : `${body.slice(0, CHANNEL_LIST_PREVIEW_CHARS - 1)}…`,
  };
  for (const field of LIST_ROW_FIELDS)
    if (source[field] !== undefined) preview[field] = source[field];
  if (source['toolApprovalRequest'] !== undefined)
    preview['toolApprovalRequest'] = listRowToolRequest(source['toolApprovalRequest']);
  if (source['toolApprovalDecision'] !== undefined && source['replyTo'] !== undefined)
    preview['replyTo'] = source['replyTo'];
  return preview as Pick<T, 'id' | 'at' | 'body'> & Partial<T>;
}
