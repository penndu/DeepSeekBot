// @vitest-environment jsdom
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import type { BridgeActions } from '../src/client/actions.js';
import { BotMain } from '../src/client/bot-main.js';
import { parseChannelRecord } from '../src/client/features/channels/bridge.js';
import { parseChannelMessage } from '../src/client/features/channels/message-readers.js';
import { flatRosterChannelIds } from '../src/client/roster-order.js';
import { store } from '../src/client/store.js';
import { inertSubmissionActions } from './inert-submissions.js';
import { sidebarRegistry } from './bot-main-helpers.js';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => {
  const stub = () => null;
  return {
    ...(await import('./primitive-mocks.js')).shellPrimitives(),
    IconCloseFill14: stub,
    FileTypeIcon: stub,
    fileSizeText: (size: number) => `${size} B`,
    ImageLightbox: stub,
    MarkdownText: stub,
    StateDot: stub,
    relativeTime: () => ({ unit: 'now', n: 0 }),
  };
});

const record = {
  id: `private-access-notices-${'a'.repeat(32)}`,
  type: 'dm',
  name: 'Private access notices',
  members: [],
  humanParticipants: ['alice'],
  readOnly: true,
  createdAt: '2026-11-15T00:00:00.000Z',
  updatedAt: '2026-11-15T00:00:00.000Z',
};

it.each([false, true])(
  'keeps the notice Channel read-only (structured notice: %s)',
  (structured) => {
    const channel = parseChannelRecord(record);
    if (channel === undefined) throw new Error('missing-channel');
    expect(channel.humanParticipants).toEqual(['alice']);
    expect(flatRosterChannelIds([channel], new Set())).toEqual([channel.id]);
    expect(
      parseChannelRecord({ ...record, id: 'dm-other', humanParticipants: ['alice'] })
        ?.humanParticipants,
    ).toBeUndefined();
    const notice = parseChannelMessage({
      id: 'notice-1',
      at: '2026-11-15T00:01:00.000Z',
      author: { kind: 'system' },
      privateAccessNotice: true,
      ...(structured
        ? {
            privateAccessNoticeDetails: {
              viewerName: 'Carol',
              objectKind: 'bot',
              objectName: 'Diary',
            },
          }
        : {}),
      body: 'Carol opened your bot “Diary” through an audited private view.',
    });
    expect(notice?.privateAccessNotice).toBe(true);
    const previous = store.getSnapshot();
    try {
      store.setRoster([], [channel]);
      store.select({ kind: 'channel', channelId: channel.id });
      store.setConversation({ status: 'ready', channel, messages: [notice!], sending: false });
      const markup = renderToStaticMarkup(
        createElement(BotMain, {
          actions: { ...inertSubmissionActions } as BridgeActions,
          channelSidebar: sidebarRegistry(),
        }),
      );
      expect(markup).toContain('私有内容查看通知');
      expect(markup).not.toContain('Private access notices');
      expect(markup).toContain('查看通知 · 仅供查看');
      expect(markup).toContain('data-private-access-notice=""');
      expect(markup).toContain(
        structured
          ? 'Carol 查看了你的 Bot「Diary」，已写入查看记录。'
          : 'Carol opened your bot “Diary”',
      );
      expect(markup).not.toContain('<textarea');
    } finally {
      store.setRoster(previous.bots, previous.channels);
      store.select(previous.selection);
      store.setConversation(previous.conversation);
    }
  },
);
