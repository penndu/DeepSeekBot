// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SHIFT_SETTLE_MS } from '../src/ui/chat/follow-latest';
import {
  CONTENT,
  END,
  LAYOUT,
  event,
  flushFrames,
  layout,
  message,
  mount,
  resetFrames,
} from './follow-latest-gestures-fixtures';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

beforeEach(() => {
  vi.useFakeTimers();
  resetFrames();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function settled() {
  const view = mount([message('latest', 'bot')]);
  act(() => {
    view.current.listProps.onLayout(layout(LAYOUT));
    view.current.listProps.onContentSizeChange(0, CONTENT);
    view.current.jumpToLatest();
    view.current.listProps.onScroll(event(0));
  });
  flushFrames();
  view.scrollToOffset.mockClear();
  return view;
}

it('returns to the newest message after an inset moves a followed list without a drag', () => {
  const view = settled();
  act(() => view.current.listProps.onScroll(event(88)));
  expect(view.scrollToOffset).not.toHaveBeenCalled();
  act(() => {
    vi.advanceTimersByTime(SHIFT_SETTLE_MS);
  });
  expect(view.scrollToOffset).toHaveBeenCalledExactlyOnceWith({ offset: END, animated: false });
  view.unmount();
});

it('waits for the last step of a moving scroll and ignores one that reaches the end', () => {
  const view = settled();
  act(() => {
    view.current.listProps.onScroll(event(88));
    vi.advanceTimersByTime(SHIFT_SETTLE_MS / 2);
    view.current.listProps.onScroll(event(40));
    vi.advanceTimersByTime(SHIFT_SETTLE_MS / 2);
    view.current.listProps.onScroll(event(0));
    vi.advanceTimersByTime(SHIFT_SETTLE_MS * 2);
  });
  expect(view.scrollToOffset).not.toHaveBeenCalled();
  view.unmount();
});

it('leaves a list the Human dragged where it is', () => {
  const view = settled();
  act(() => {
    view.current.listProps.onScrollBeginDrag();
    view.current.listProps.onScroll(event(88));
    vi.advanceTimersByTime(SHIFT_SETTLE_MS * 2);
  });
  expect(view.scrollToOffset).not.toHaveBeenCalled();
  view.unmount();
});

it('scrolls again when the inset moves a list that has not settled yet', () => {
  const view = mount([message('latest', 'bot')]);
  act(() => {
    view.current.listProps.onLayout(layout(LAYOUT));
    view.current.listProps.onContentSizeChange(0, CONTENT);
  });
  flushFrames();
  act(() => view.current.listProps.onScroll(event(88)));
  flushFrames();
  expect(view.current.ready).toBe(false);
  view.scrollToOffset.mockClear();
  act(() => {
    vi.advanceTimersByTime(SHIFT_SETTLE_MS);
  });
  flushFrames();
  expect(view.scrollToOffset).toHaveBeenCalledWith({ offset: END, animated: false });
  act(() => view.current.listProps.onScroll(event(0)));
  flushFrames();
  expect(view.current.ready).toBe(true);
  view.unmount();
});
