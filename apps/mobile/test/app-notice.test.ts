import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { createAppNotices } from '../src/ui/primitives/app-notice';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it('shows the newest notice and clears it after its own time', () => {
  const notices = createAppNotices(1000);
  const seen: (string | undefined)[] = [];
  notices.subscribe(() => seen.push(notices.getSnapshot()?.message));
  notices.show('Copied');
  vi.advanceTimersByTime(600);
  notices.show('Switched');
  vi.advanceTimersByTime(600);
  expect(notices.getSnapshot()?.message).toBe('Switched');
  vi.advanceTimersByTime(400);
  expect(seen).toEqual(['Copied', 'Switched', undefined]);
});
