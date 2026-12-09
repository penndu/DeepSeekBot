// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => ({
  ...(await import('./primitive-mocks.js')).shellPrimitives(),
}));

import { foldableMessage, messageFolds } from '../src/client/message-fold.js';
import { galleryImageKey, galleryStep } from '../src/client/message-image-gallery.js';
import { groupChannelMessages } from '../src/client/message-groups.js';
import type { ChannelMessage } from '../src/client/store.js';
import { parseChannelMessage } from '../src/client/bridge.js';
import { searchSnippet } from '../src/client/conversation-search.js';
import { toggledReactions } from '@botharness/host-client/conversation-reactions';
import { reactableMessage } from '../src/client/message-reactions-model.js';
import {
  followsLatest,
  forgetTimelineScrolls,
  rememberTimelineScroll,
  rememberedTimelineScroll,
  restoreTimelineScroll,
  timelineScrollAnchor,
  unreadAfterAnchor,
} from '../src/client/timeline-position.js';

const at = '2026-10-14T10:00:00.000Z';
const bot = (id: string, extra: Partial<ChannelMessage> = {}): ChannelMessage => ({
  id,
  at,
  author: { kind: 'bot', slug: 'ada' },
  body: id,
  ...extra,
});
const human = (id: string): ChannelMessage => ({ id, at, author: { kind: 'human' }, body: id });

describe('new-messages divider', () => {
  it('follows the read anchor only when someone else wrote after it', () => {
    expect(unreadAfterAnchor([bot('m1'), bot('m2')], 'm1', false)).toBe('m1');
    expect(unreadAfterAnchor([bot('m1'), human('m2')], 'm1', false)).toBeUndefined();
    expect(unreadAfterAnchor([bot('m1'), bot('m2')], 'm2', false)).toBeUndefined();
    expect(unreadAfterAnchor([bot('m1')], undefined, false)).toBeUndefined();
    expect(unreadAfterAnchor([bot('m1')], 'gone', true)).toBeUndefined();
  });

  it('treats a later unloaded page as unread and ignores live or failed output', () => {
    expect(unreadAfterAnchor([bot('m1')], 'm1', true)).toBe('m1');
    expect(
      unreadAfterAnchor(
        [bot('m1'), bot('d1', { streaming: true }), bot('f1', { failed: 'x' })],
        'm1',
        false,
      ),
    ).toBeUndefined();
  });

  it('starts a new display group after the anchor', () => {
    const messages = [bot('m1'), bot('m2'), bot('m3')];
    expect(groupChannelMessages(messages).map((group) => group.messages.length)).toEqual([3]);
    expect(groupChannelMessages(messages, 'm1').map((group) => group.key)).toEqual(['m1', 'm2']);
  });
});

describe('per-Channel scroll memory', () => {
  afterEach(() => forgetTimelineScrolls());

  function viewport(tops: Record<string, number>): HTMLElement {
    const element = document.createElement('div');
    element.getBoundingClientRect = () => ({ top: 100 }) as DOMRect;
    for (const [id, top] of Object.entries(tops)) {
      const row = document.createElement('div');
      row.dataset['messageId'] = id;
      row.getBoundingClientRect = () =>
        ({ top: top - element.scrollTop, bottom: top - element.scrollTop + 40 }) as DOMRect;
      element.append(row);
    }
    return element;
  }

  it('records the topmost visible message and puts it back at the same offset', () => {
    const before = viewport({ a: 20, b: 80, c: 130 });
    const saved = timelineScrollAnchor(before, false)!;
    expect(saved).toEqual({ messageId: 'b', offset: -20, atLatest: false });
    rememberTimelineScroll('ch', saved);
    const after = viewport({ z: 0, a: 300, b: 360, c: 410 });
    expect(restoreTimelineScroll(after, rememberedTimelineScroll('ch')!)).toBe(true);
    expect(after.scrollTop).toBe(360 - 100 + 20);
  });

  it('reports a remembered message that is not loaded', () => {
    expect(
      restoreTimelineScroll(viewport({ a: 0 }), { messageId: 'b', offset: 0, atLatest: false }),
    ).toBe(false);
  });

  it('keeps one position per Channel', () => {
    rememberTimelineScroll('one', { messageId: 'a', offset: 0, atLatest: false });
    rememberTimelineScroll('two', { messageId: 'b', offset: 4, atLatest: true });
    expect(rememberedTimelineScroll('one')?.messageId).toBe('a');
    expect(rememberedTimelineScroll('two')?.atLatest).toBe(true);
    expect(rememberedTimelineScroll('three')).toBeUndefined();
  });
});

describe('long message folding', () => {
  it('folds only bodies well past the fold height', () => {
    expect(messageFolds(300)).toBe(false);
    expect(messageFolds(480)).toBe(false);
    expect(messageFolds(481)).toBe(true);
  });

  it('never folds live output or interactive cards', () => {
    expect(foldableMessage(bot('m1'))).toBe(true);
    expect(foldableMessage(human('m1'))).toBe(true);
    expect(foldableMessage(bot('m1', { streaming: true }))).toBe(false);
    expect(foldableMessage(bot('m1', { pending: true }))).toBe(false);
    expect(foldableMessage(bot('m1', { grantRequest: true }))).toBe(false);
  });
});

describe('image gallery', () => {
  it('steps without wrapping around', () => {
    expect(galleryStep(3, 0, -1)).toBeUndefined();
    expect(galleryStep(3, 0, 1)).toBe(1);
    expect(galleryStep(3, 2, 1)).toBeUndefined();
    expect(galleryStep(1, 0, 1)).toBeUndefined();
  });

  it('keys an image by its message and file', () => {
    expect(galleryImageKey('m1', { fileId: 'file:1' })).toBe('m1:file:1');
    expect(galleryImageKey('m1', { hash: 'abc' })).toBe('m1:abc');
  });
});

describe('reactions', () => {
  const me = { kind: 'human' as const, id: 'local-human' };
  const ada = { kind: 'bot' as const, id: 'ada' };

  it('adds, joins and removes the local Human without touching others', () => {
    expect(toggledReactions(undefined, '👍', true, me.id)).toEqual([{ emoji: '👍', actors: [me] }]);
    const shared = toggledReactions([{ emoji: '👍', actors: [ada] }], '👍', true, me.id);
    expect(shared).toEqual([{ emoji: '👍', actors: [ada, me] }]);
    expect(toggledReactions(shared, '👍', true, me.id)).toEqual(shared);
    expect(toggledReactions(shared, '👍', false, me.id)).toEqual([{ emoji: '👍', actors: [ada] }]);
    expect(toggledReactions([{ emoji: '👍', actors: [me] }], '👍', false, me.id)).toEqual([]);
    expect(toggledReactions([], '🎉', false, me.id)).toEqual([]);
  });

  it('offers reactions only on settled, committed, non-notice messages', () => {
    expect(reactableMessage(bot('m1', { channelRevision: 1 }))).toBe(true);
    expect(reactableMessage(bot('m1'))).toBe(false);
    expect(reactableMessage(bot('m1', { channelRevision: 1, streaming: true }))).toBe(false);
    expect(
      reactableMessage(
        bot('m1', {
          channelRevision: 1,
          memoryCommit: {} as NonNullable<ChannelMessage['memoryCommit']>,
        }),
      ),
    ).toBe(false);
    expect(
      reactableMessage({ ...bot('m1', { channelRevision: 1 }), author: { kind: 'system' } }),
    ).toBe(false);
  });

  it('keeps valid reactions from the Host and refuses a malformed message', () => {
    const base = { id: 'm1', at, author: { kind: 'bot', slug: 'ada' }, body: 'x' };
    expect(
      parseChannelMessage({ ...base, reactions: [{ emoji: '👍', actors: [ada] }] })?.reactions,
    ).toEqual([{ emoji: '👍', actors: [ada] }]);
    expect(parseChannelMessage({ ...base, reactions: [] })).not.toHaveProperty('reactions');
    expect(
      parseChannelMessage({ ...base, reactions: [{ emoji: '👍', actors: [{ kind: 'x' }] }] }),
    ).toBeUndefined();
  });
});

describe('conversation search', () => {
  it('centres the snippet on the first case-insensitive match', () => {
    expect(searchSnippet('Ship the\n launch list', 'LAUNCH')).toEqual({
      before: 'Ship the ',
      match: 'launch',
      after: ' list',
    });
    const long = `${'a'.repeat(60)} needle ${'b'.repeat(120)}`;
    const snippet = searchSnippet(long, 'needle');
    expect(snippet.before.startsWith('…')).toBe(true);
    expect(snippet.match).toBe('needle');
    expect(snippet.after.endsWith('…')).toBe(true);
    expect(searchSnippet('nothing here', 'zzz')).toEqual({
      before: 'nothing here',
      match: '',
      after: '',
    });
  });
});

describe('followsLatest', () => {
  const viewport = (scrollTop: number) => ({ scrollTop, scrollHeight: 2000, clientHeight: 500 });

  it('follows when the reader moves down into the bottom zone', () => {
    expect(followsLatest(viewport(1450), 1300, false)).toBe(true);
    expect(followsLatest(viewport(1500), 1500, false)).toBe(true);
  });

  it('stops following as soon as the reader moves up, even inside the bottom zone', () => {
    expect(followsLatest(viewport(1460), 1500, false)).toBe(false);
    expect(followsLatest(viewport(1499), 1500, false)).toBe(false);
  });

  it('keeps following when shrinking content clamps the bottom position up', () => {
    expect(followsLatest(viewport(1500), 1700, false)).toBe(true);
  });

  it('does not follow away from the bottom or while newer pages are unloaded', () => {
    expect(followsLatest(viewport(1300), 1200, false)).toBe(false);
    expect(followsLatest(viewport(1500), 1400, true)).toBe(false);
  });
});
