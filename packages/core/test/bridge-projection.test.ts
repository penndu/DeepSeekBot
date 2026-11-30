import { expect, it } from 'vitest';
import { parseMessage } from '../src/channels/sqlite-store.message-payload.js';
import { projectBridgeMessage } from '../src/messaging/channel-target.js';
import type { ExternalSource } from '../src/messaging/inbound.js';

type Event = ExternalSource['event'];

function source(
  platform: Event['channel'],
  event: Partial<Event> = {},
  rest: Partial<ExternalSource> = {},
): ExternalSource {
  return {
    id: 'source-1',
    body: 'Synthetic QA',
    at: '2026-10-06T15:00:00Z',
    platform,
    accountName: 'QA Bot',
    conversationName: 'QA',
    grantId: 'grant',
    grantRevision: 2,
    event: {
      version: 1,
      channel: platform,
      botId: 'account',
      fingerprint: 'a'.repeat(64),
      eventId: 'event-1',
      messageId: 'message-1',
      actor: { kind: 'user', id: 'sender-1', name: ' Alex ' },
      conversation: { kind: 'group', id: 'conversation' },
      mentions: [],
      mentionedAccount: true,
      at: '2026-10-06T15:00:00Z',
      reply: { conversationId: 'conversation', messageId: 'message-1', actorId: 'sender-1' },
      replay: { kind: 'provider-redelivery', resumeCursor: false, gapPossible: true },
      ...event,
    },
    ...rest,
  };
}

const item = (id: string, mediaType?: string, sizeBytes?: number, messageId = 'message-1') => ({
  id,
  messageId,
  resourceKey: `key-${id}`,
  name: `${id}.bin`,
  ...(mediaType === undefined ? {} : { mediaType }),
  ...(sizeBytes === undefined ? {} : { sizeBytes }),
});
const parent = {
  conversationId: 'conversation',
  messageId: 'message-1',
  actorId: 'sender-1',
  parentId: 'message-0',
};
const dm = { kind: 'dm', id: 'conversation' } as const;
const unnamed = { kind: 'user', id: 'sender-1' } as const;

const cases: Record<string, { source: ExternalSource; channelId?: string }> = {
  'plain message with mentions and thread': {
    source: source('discord', {
      mentions: [{ id: 'native-bot', key: '<@native-bot>', name: 'QA Bot' }],
      reply: { ...parent, threadId: 'thread' },
    }),
  },
  'slack image and unsupported file': {
    source: source('slack', {
      attachments: [item('image', 'image/png', 12), item('pdf', 'application/pdf')],
      contentParts: [
        { kind: 'text', text: 'before' },
        { kind: 'attachment', id: 'image' },
      ],
    }),
  },
  'slack unsupported file only': {
    source: source('slack', { attachments: [item('pdf', 'application/pdf')] }),
  },
  'qq voice': {
    source: source('qq', {
      attachments: [item('voice', 'audio/unknown', 34)],
      voice: { transcript: 'platform', itemId: 'voice', durationMs: 1200 },
    }),
  },
  'qq voice without attachment or duration': {
    source: source('qq', { voice: { transcript: 'unavailable' } }),
  },
  'qq file and audio without voice': {
    source: source('qq', {
      attachments: [item('file', 'application/octet-stream', 56), item('audio', 'audio/unknown')],
    }),
  },
  'feishu video with poster': {
    source: source('feishu', {
      attachments: [item('video', 'video/unknown', 78, 'message-0'), item('poster', 'image/jpeg')],
      video: { itemId: 'video', durationMs: 900, posterAttachmentId: 'poster' },
      reply: parent,
    }),
  },
  'feishu video without duration or poster': {
    source: source('feishu', {
      attachments: [item('video', 'video/unknown', undefined, 'message-0')],
      video: { itemId: 'video' },
      reply: parent,
    }),
  },
  'feishu voice': {
    source: source('feishu', {
      attachments: [item('voice', 'audio/unknown', 90, 'message-0')],
      voice: { transcript: 'platform', itemId: 'voice', durationMs: 700 },
      reply: parent,
    }),
  },
  'feishu file from parent': {
    source: source('feishu', {
      attachments: [item('file', undefined, undefined, 'message-0')],
      reply: parent,
    }),
  },
  'feishu file not from parent': {
    source: source('feishu', { attachments: [item('file')] }),
  },
  'weixin DM without body': {
    source: source(
      'weixin',
      { conversation: dm, actor: unnamed, attachments: [item('one', 'image/png'), item('two')] },
      { body: ' ' },
    ),
  },
  'weixin DM without body or attachments': {
    source: source('weixin', { conversation: dm, actor: unnamed }, { body: ' ' }),
  },
  'weixin DM with body': {
    source: source('weixin', { conversation: dm, attachments: [item('one', 'image/png')] }),
  },
  'DM mirror with attachments': {
    source: source(
      'feishu',
      { conversation: dm, attachments: [item('one', 'image/png'), item('two')] },
      { dmMirrorChannelId: 'dm-qa' },
    ),
    channelId: 'dm-qa',
  },
  'DM mirror of qq voice without body': {
    source: source(
      'qq',
      { conversation: dm, voice: { transcript: 'platform' } },
      { body: '', dmMirrorChannelId: 'dm-qa' },
    ),
    channelId: 'dm-qa',
  },
  'DM mirror source read in another Channel': {
    source: source(
      'feishu',
      { conversation: dm, attachments: [item('one', 'image/png')] },
      { dmMirrorChannelId: 'dm-qa' },
    ),
    channelId: 'group-qa',
  },
};

const golden: Record<string, string> = {
  'plain message with mentions and thread':
    '{"id":"source-1","at":"2026-10-06T15:00:00Z","body":"Synthetic QA","format":"text","author":{"kind":"bridged","source":"Alex"},"bridgeOrigin":{"sourceEventId":"source-1","platform":"discord","conversationId":"conversation","conversationName":"QA","messageId":"message-1","senderId":"sender-1","senderName":"Alex","mentions":[{"id":"native-bot","key":"<@native-bot>","name":"QA Bot"}],"threadId":"thread"}}',
  'slack image and unsupported file':
    '{"id":"source-1","at":"2026-10-06T15:00:00Z","body":"Synthetic QA","format":"text","bridgeMedia":{"items":[{"id":"image","kind":"image","name":"image.bin","sizeBytes":12}],"parts":[{"kind":"text","text":"before"},{"kind":"attachment","id":"image"}]},"author":{"kind":"bridged","source":"Alex"},"bridgeOrigin":{"sourceEventId":"source-1","platform":"slack","conversationId":"conversation","conversationName":"QA","messageId":"message-1","senderId":"sender-1","senderName":"Alex"}}',
  'slack unsupported file only':
    '{"id":"source-1","at":"2026-10-06T15:00:00Z","body":"Synthetic QA","format":"text","author":{"kind":"bridged","source":"Alex"},"bridgeOrigin":{"sourceEventId":"source-1","platform":"slack","conversationId":"conversation","conversationName":"QA","messageId":"message-1","senderId":"sender-1","senderName":"Alex"}}',
  'qq voice':
    '{"id":"source-1","at":"2026-10-06T15:00:00Z","body":"Synthetic QA","format":"text","bridgeMedia":{"items":[{"id":"voice","kind":"audio","name":"voice.bin","sizeBytes":34}],"voice":{"transcript":"platform","durationMs":1200}},"author":{"kind":"bridged","source":"Alex"},"bridgeOrigin":{"sourceEventId":"source-1","platform":"qq","accountRef":"account","accountName":"QA Bot","conversationId":"conversation","conversationName":"QA","messageId":"message-1","senderId":"sender-1","senderName":"Alex"}}',
  'qq voice without attachment or duration':
    '{"id":"source-1","at":"2026-10-06T15:00:00Z","body":"Synthetic QA","format":"text","bridgeMedia":{"items":[],"voice":{"transcript":"unavailable"}},"author":{"kind":"bridged","source":"Alex"},"bridgeOrigin":{"sourceEventId":"source-1","platform":"qq","accountRef":"account","accountName":"QA Bot","conversationId":"conversation","conversationName":"QA","messageId":"message-1","senderId":"sender-1","senderName":"Alex"}}',
  'qq file and audio without voice':
    '{"id":"source-1","at":"2026-10-06T15:00:00Z","body":"Synthetic QA","format":"text","bridgeMedia":{"items":[{"id":"file","kind":"file","name":"file.bin","sizeBytes":56}]},"author":{"kind":"bridged","source":"Alex"},"bridgeOrigin":{"sourceEventId":"source-1","platform":"qq","accountRef":"account","accountName":"QA Bot","conversationId":"conversation","conversationName":"QA","messageId":"message-1","senderId":"sender-1","senderName":"Alex"}}',
  'feishu video with poster':
    '{"id":"source-1","at":"2026-10-06T15:00:00Z","body":"Synthetic QA","format":"text","bridgeMedia":{"video":{"attachmentId":"video","durationMs":900,"posterAttachmentId":"poster"},"items":[{"id":"video","kind":"video","name":"video.bin","sizeBytes":78},{"id":"poster","kind":"image","name":"poster.bin"}]},"author":{"kind":"bridged","source":"Alex"},"bridgeOrigin":{"sourceEventId":"source-1","platform":"feishu","conversationId":"conversation","conversationName":"QA","messageId":"message-1","senderId":"sender-1","senderName":"Alex"}}',
  'feishu video without duration or poster':
    '{"id":"source-1","at":"2026-10-06T15:00:00Z","body":"Synthetic QA","format":"text","bridgeMedia":{"video":{"attachmentId":"video"},"items":[{"id":"video","kind":"video","name":"video.bin"}]},"author":{"kind":"bridged","source":"Alex"},"bridgeOrigin":{"sourceEventId":"source-1","platform":"feishu","conversationId":"conversation","conversationName":"QA","messageId":"message-1","senderId":"sender-1","senderName":"Alex"}}',
  'feishu voice':
    '{"id":"source-1","at":"2026-10-06T15:00:00Z","body":"Synthetic QA","format":"text","bridgeMedia":{"items":[{"id":"voice","kind":"audio","name":"voice.bin","sizeBytes":90}],"voice":{"transcript":"platform","durationMs":700}},"author":{"kind":"bridged","source":"Alex"},"bridgeOrigin":{"sourceEventId":"source-1","platform":"feishu","conversationId":"conversation","conversationName":"QA","messageId":"message-1","senderId":"sender-1","senderName":"Alex"}}',
  'feishu file from parent':
    '{"id":"source-1","at":"2026-10-06T15:00:00Z","body":"Synthetic QA","format":"text","bridgeMedia":{"items":[{"id":"file","kind":"file","name":"file.bin"}]},"author":{"kind":"bridged","source":"Alex"},"bridgeOrigin":{"sourceEventId":"source-1","platform":"feishu","conversationId":"conversation","conversationName":"QA","messageId":"message-1","senderId":"sender-1","senderName":"Alex"}}',
  'feishu file not from parent':
    '{"id":"source-1","at":"2026-10-06T15:00:00Z","body":"Synthetic QA","format":"text","author":{"kind":"bridged","source":"Alex"},"bridgeOrigin":{"sourceEventId":"source-1","platform":"feishu","conversationId":"conversation","conversationName":"QA","messageId":"message-1","senderId":"sender-1","senderName":"Alex"}}',
  'weixin DM without body':
    '{"id":"source-1","at":"2026-10-06T15:00:00Z","body":"one.bin\\ntwo.bin","format":"text","bridgeMedia":{"items":[{"id":"one","kind":"image","name":"one.bin"}]},"author":{"kind":"bridged","source":"WeChat"},"bridgeOrigin":{"sourceEventId":"source-1","platform":"weixin","conversationId":"conversation","conversationName":"QA","messageId":"message-1","senderId":"sender-1"}}',
  'weixin DM without body or attachments':
    '{"id":"source-1","at":"2026-10-06T15:00:00Z","body":" ","format":"text","author":{"kind":"bridged","source":"WeChat"},"bridgeOrigin":{"sourceEventId":"source-1","platform":"weixin","conversationId":"conversation","conversationName":"QA","messageId":"message-1","senderId":"sender-1"}}',
  'weixin DM with body':
    '{"id":"source-1","at":"2026-10-06T15:00:00Z","body":"Synthetic QA","format":"text","bridgeMedia":{"items":[{"id":"one","kind":"image","name":"one.bin"}]},"author":{"kind":"bridged","source":"Alex"},"bridgeOrigin":{"sourceEventId":"source-1","platform":"weixin","conversationId":"conversation","conversationName":"QA","messageId":"message-1","senderId":"sender-1","senderName":"Alex"}}',
  'DM mirror with attachments':
    '{"id":"source-1","at":"2026-10-06T15:00:00Z","body":"Synthetic QA\\none.bin\\ntwo.bin","format":"text","author":{"kind":"bridged","source":"Alex"},"bridgeOrigin":{"sourceEventId":"source-1","platform":"feishu","conversationId":"conversation","conversationName":"QA","messageId":"message-1","senderId":"sender-1","senderName":"Alex"}}',
  'DM mirror of qq voice without body':
    '{"id":"source-1","at":"2026-10-06T15:00:00Z","body":"","format":"text","author":{"kind":"bridged","source":"Alex"},"bridgeOrigin":{"sourceEventId":"source-1","platform":"qq","accountRef":"account","accountName":"QA Bot","conversationId":"conversation","conversationName":"QA","messageId":"message-1","senderId":"sender-1","senderName":"Alex"}}',
  'DM mirror source read in another Channel':
    '{"id":"source-1","at":"2026-10-06T15:00:00Z","body":"Synthetic QA","format":"text","bridgeMedia":{"items":[{"id":"one","kind":"image","name":"one.bin"}]},"author":{"kind":"bridged","source":"Alex"},"bridgeOrigin":{"sourceEventId":"source-1","platform":"feishu","conversationId":"conversation","conversationName":"QA","messageId":"message-1","senderId":"sender-1","senderName":"Alex"}}',
};

it('covers every projection case', () => {
  expect(Object.keys(golden)).toEqual(Object.keys(cases));
});

it.each(Object.entries(cases))('projects %s byte for byte', (name, { source, channelId }) => {
  const retained = JSON.stringify(source);
  expect(JSON.stringify(projectBridgeMessage(source, source.body, channelId))).toBe(golden[name]);
  expect(JSON.stringify(source)).toBe(retained);
  const row = JSON.stringify({ external: source });
  expect(JSON.stringify(parseMessage(row, source.body, undefined, channelId))).toBe(golden[name]);
  expect(JSON.parse(golden[name]!)).toEqual(parseMessage(row, source.body, source.id, channelId));
});
