import { describe, expect, it, vi } from 'vitest';

import { swipeOpen } from '../src/ui/design/tokens';
import { swipeEntryListeners, swipeEntryOptions } from '../src/ui/shell/swipe-entry';
import { swipeOpenProgress, swipeOpenTravel, swipeOpens } from '../src/ui/shell/swipe-open-model';

describe('a swipe that opens a page', () => {
  it('opens after a long enough left drag or a leftward flick, never on a right drag', () => {
    expect(swipeOpenProgress(0)).toBe(0);
    expect(swipeOpenProgress(40)).toBe(0);
    expect(swipeOpenProgress(-swipeOpen.commit / 2)).toBe(0.5);
    expect(swipeOpenProgress(-swipeOpen.commit * 2)).toBe(1);
    expect(swipeOpens(-swipeOpen.commit, 0)).toBe(true);
    expect(swipeOpens(-swipeOpen.commit / 2, 0)).toBe(false);
    expect(swipeOpens(-30, -swipeOpen.flick - 1)).toBe(true);
    expect(swipeOpens(-swipeOpen.commit, swipeOpen.flick + 1)).toBe(false);
    expect(swipeOpens(swipeOpen.commit, -swipeOpen.flick - 1)).toBe(false);
  });

  it('follows the finger from the right edge, never past the screen', () => {
    expect(swipeOpenTravel(40, 390)).toBe(0);
    expect(swipeOpenTravel(-120, 390)).toBe(120);
    expect(swipeOpenTravel(-500, 390)).toBe(390);
  });

  it('pushes a swiped-in screen without a second animation, then pops it with its own', () => {
    expect(swipeEntryOptions({ params: { entry: 'swipe' } })).toEqual({ animation: 'none' });
    expect(swipeEntryOptions({ params: { slug: 'b' } })).toEqual({});
    expect(swipeEntryOptions({})).toEqual({});
    const setOptions = vi.fn();
    swipeEntryListeners('slide_from_right')({
      navigation: { setOptions },
      route: { params: { entry: 'swipe' } },
    }).transitionEnd();
    expect(setOptions).toHaveBeenCalledWith({ animation: 'slide_from_right' });
    setOptions.mockClear();
    swipeEntryListeners('default')({ navigation: { setOptions }, route: {} }).transitionEnd();
    expect(setOptions).not.toHaveBeenCalled();
  });
});
