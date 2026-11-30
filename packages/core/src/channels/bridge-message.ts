import type { ExternalSource } from '../messaging/inbound.js';
import type { MessagingAttachment } from '../messaging/provider.js';
import type { ChannelMessage } from './channel.js';

export function bridgeAttachmentKind(
  source: ExternalSource,
  attachment: MessagingAttachment,
): 'image' | 'audio' | 'file' | 'video' | undefined {
  if (attachment.mediaType?.startsWith('image/')) return 'image';
  if (source.platform === 'qq') {
    if (source.event.voice && attachment.mediaType === 'audio/unknown') return 'audio';
    if (attachment.mediaType === 'application/octet-stream') return 'file';
  }
  if (source.platform === 'feishu' && source.event.reply.parentId === attachment.messageId) {
    if (attachment.mediaType === undefined) return 'file';
    if (source.event.video?.itemId === attachment.id && attachment.mediaType === 'video/unknown')
      return 'video';
    if (source.event.voice?.itemId === attachment.id && attachment.mediaType === 'audio/unknown')
      return 'audio';
  }
  return undefined;
}

export function projectBridgeMessage(
  source: ExternalSource,
  body: string,
  channelId?: string,
): ChannelMessage {
  const mirror = channelId !== undefined && source.dmMirrorChannelId === channelId;
  const senderName = source.event.actor.name?.trim() || undefined;
  const weixinDm = source.platform === 'weixin' && source.event.conversation.kind === 'dm';
  return {
    id: source.id,
    at: source.at,
    body: mirror
      ? [body, ...(source.event.attachments ?? []).map((item) => item.name)]
          .filter(Boolean)
          .join('\n')
      : weixinDm && !body.trim()
        ? source.event.attachments?.map((item) => item.name).join('\n') || body
        : body,
    format: 'text',
    ...(!mirror &&
    ((source.platform === 'qq' && source.event.voice) ||
      source.event.attachments?.some((item) => bridgeAttachmentKind(source, item) !== undefined))
      ? {
          bridgeMedia: {
            ...(source.platform === 'feishu' && source.event.video
              ? {
                  video: {
                    attachmentId: source.event.video.itemId!,
                    ...(source.event.video.durationMs === undefined
                      ? {}
                      : { durationMs: source.event.video.durationMs }),
                    ...(source.event.video.posterAttachmentId === undefined
                      ? {}
                      : { posterAttachmentId: source.event.video.posterAttachmentId }),
                  },
                }
              : {}),
            items: (source.event.attachments ?? []).flatMap((item) => {
              const kind = bridgeAttachmentKind(source, item);
              return kind === undefined
                ? []
                : [
                    {
                      id: item.id,
                      kind,
                      name: item.name,
                      ...(item.sizeBytes === undefined ? {} : { sizeBytes: item.sizeBytes }),
                    },
                  ];
            }),
            ...(source.event.contentParts ? { parts: source.event.contentParts } : {}),
            ...((source.platform === 'qq' || source.platform === 'feishu') && source.event.voice
              ? {
                  voice: {
                    transcript: source.event.voice.transcript,
                    ...(source.event.voice.durationMs === undefined
                      ? {}
                      : { durationMs: source.event.voice.durationMs }),
                  },
                }
              : {}),
          },
        }
      : {}),
    author: {
      kind: 'bridged',
      source: senderName ?? (weixinDm ? 'WeChat' : source.event.actor.id),
    },
    bridgeOrigin: {
      sourceEventId: source.id,
      platform: source.platform,
      ...(source.platform === 'qq'
        ? { accountRef: source.event.botId, accountName: source.accountName }
        : {}),
      conversationId: source.event.conversation.id,
      conversationName: source.conversationName,
      messageId: source.event.messageId,
      senderId: source.event.actor.id,
      ...(senderName ? { senderName } : {}),
      ...(source.event.mentions.length
        ? { mentions: source.event.mentions.map((mention) => ({ ...mention })) }
        : {}),
      ...(source.event.reply.threadId ? { threadId: source.event.reply.threadId } : {}),
    },
  };
}
