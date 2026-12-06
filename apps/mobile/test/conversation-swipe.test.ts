import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => import('./react-native-shim'));
vi.mock('expo-symbols', () => ({ SymbolView: () => null }));
vi.mock('react-native-svg', () => ({ default: () => null, Path: () => null, Circle: () => null }));

import {
  conversationSettingsHref,
  conversationSwipeActions,
} from '../src/ui/chat/conversation-swipe';
import type { Conversation } from '../src/ui/chat/conversations';
import { swipeRow } from '../src/ui/design/tokens';
import { settleSwipe, swipeActivation, swipeOffset } from '../src/ui/primitives/swipe-row-model';

const dm = (unread: number) =>
  ({
    kind: 'bot',
    key: 'bot:ada',
    unread,
    bot: { slug: 'ada', dmChannelId: 'dm-ada', latestMessageId: 'm1' },
  }) as unknown as Conversation;
const group = (person?: true) =>
  ({
    kind: 'channel',
    key: 'c',
    unread: 0,
    person,
    channel: { id: 'c1' },
  }) as unknown as Conversation;

function actions(row: Conversation, pinned: boolean, onSettings: (() => void) | undefined) {
  const onAction = vi.fn();
  return {
    onAction,
    list: conversationSwipeActions(row, { pinned, hostMuted: false, onAction, onSettings }),
  };
}

describe('Chats row swipe actions', () => {
  it('offers pin, read while unread, then settings', () => {
    const settings = vi.fn();
    const { list, onAction } = actions(dm(2), false, settings);
    expect(list.map((action) => action.key)).toEqual(['pin', 'read', 'settings']);
    list[1]!.run();
    expect(onAction).toHaveBeenCalledWith('read');
    list[2]!.run();
    expect(settings).toHaveBeenCalledOnce();
    expect(actions(dm(0), true, settings).list.map((action) => action.key)).toEqual([
      'unpin',
      'settings',
    ]);
  });

  it('leaves settings out when a row has no page for them', () => {
    expect(conversationSettingsHref(group(true), 'h1')).toBeUndefined();
    expect(actions(group(true), false, undefined).list.map((action) => action.key)).toEqual([
      'pin',
    ]);
    expect(conversationSettingsHref(group(), 'h1')).toEqual({
      pathname: '/group/[id]',
      params: { id: 'c1', hostId: 'h1' },
    });
    expect(conversationSettingsHref(dm(0), 'h1')).toEqual({
      pathname: '/bot/[slug]',
      params: { slug: 'ada', hostId: 'h1', channelId: 'dm-ada' },
    });
  });
});

describe('a swipe row without a full swipe', () => {
  it('opens on a long drag or a fast flick and never runs an action', () => {
    expect(settleSwipe(-380, 0, 240, 400, false)).toBe('open');
    expect(settleSwipe(-380, -swipeRow.flick - 1, 240, 400, false)).toBe('open');
    expect(settleSwipe(-40, -swipeRow.flick - 1, 240, 400, false)).toBe('open');
    expect(settleSwipe(-40, 0, 240, 400, false)).toBe('closed');
    expect(settleSwipe(-380, 0, 240, 400)).toBe('full');
  });

  it('resists past its actions', () => {
    expect(swipeOffset(-200, 240, 400, false)).toBe(-200);
    expect(swipeOffset(-340, 240, 400, false)).toBe(-240 - 100 * swipeRow.resistance);
    expect(swipeOffset(-340, 240, 400, true)).toBe(-340);
    expect(swipeOffset(50, 240, 400, false)).toBe(0);
  });
});

describe('which drags a swipe row claims', () => {
  it('claims both directions on an open row so a right drag always closes it', () => {
    expect(swipeActivation(true, true)).toEqual([-swipeRow.start, swipeRow.start]);
    expect(swipeActivation(true, false)).toEqual([-swipeRow.start, swipeRow.start]);
  });

  it('leaves a right drag on a closed row to the parent pager only when asked', () => {
    expect(swipeActivation(false, true)).toBe(-swipeRow.start);
    expect(swipeActivation(false, false)).toEqual([-swipeRow.start, swipeRow.start]);
  });
});
