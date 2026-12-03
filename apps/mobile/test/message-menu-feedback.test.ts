import { describe, expect, it, vi } from 'vitest';
import { messageMenuActions, runAction } from '../src/ui/chat/message-sheet';
import type { ConversationMessage } from '@botharness/host-client/conversation';

const message: ConversationMessage = {
  id: 'm1',
  at: '2026-10-26',
  author: 'bot',
  body: 'Hello',
  attachments: [],
  delivery: 'committed',
};
describe('message feedback and selection menu', () => {
  it('offers feedback and selection for saved messages, including attachments without text', () => {
    expect(messageMenuActions(message, undefined, true).map((a) => a.key)).toEqual([
      'copy',
      'share',
      'feedback',
      'select',
    ]);
    expect(messageMenuActions({ ...message, body: '' }, undefined, true).map((a) => a.key)).toEqual(
      ['feedback', 'select'],
    );
    expect(
      messageMenuActions({ ...message, delivery: 'pending' }, undefined, true).map((a) => a.key),
    ).not.toContain('feedback');
  });
  it('dispatches feedback separately from copying and sharing', () => {
    const handlers = {
      onCopy: vi.fn(),
      onShareText: vi.fn(),
      onOpen: vi.fn(),
      onFeedback: vi.fn(),
      onSelect: vi.fn(),
    };
    runAction({ key: 'feedback', label: 'Feedback' }, message, handlers);
    runAction({ key: 'select', label: 'Select' }, message, handlers);
    expect(handlers.onFeedback).toHaveBeenCalledOnce();
    expect(handlers.onSelect).toHaveBeenCalledOnce();
    expect(handlers.onShareText).not.toHaveBeenCalled();
  });
});

describe('message reply menu', () => {
  it('offers Reply first when a reply can be composed, and never for an activity row', () => {
    expect(
      messageMenuActions(message, undefined, true, false, false, true).map((a) => a.key),
    ).toEqual(['reply', 'copy', 'share', 'feedback', 'select']);
    expect(messageMenuActions(message, undefined, true).map((a) => a.key)).not.toContain('reply');
    expect(
      messageMenuActions(
        message,
        { label: 'Open', onOpen: () => {} },
        false,
        false,
        false,
        true,
      ).map((a) => a.key),
    ).not.toContain('reply');
  });
  it('starts a reply from the Reply action', () => {
    const handlers = { onCopy: vi.fn(), onShareText: vi.fn(), onOpen: vi.fn(), onReply: vi.fn() };
    runAction({ key: 'reply', label: 'Reply' }, message, handlers);
    expect(handlers.onReply).toHaveBeenCalledOnce();
    expect(handlers.onCopy).not.toHaveBeenCalled();
    expect(handlers.onShareText).not.toHaveBeenCalled();
  });
});
