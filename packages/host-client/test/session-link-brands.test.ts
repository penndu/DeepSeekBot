import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { watchSessionLinkBrands } from '../src/session-model';

const kimi = { kind: 'dsh', provider: 'moonshot', model: 'kimi-k2' } as const;
const tick = () => vi.advanceTimersByTimeAsync(60_000);

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('keeps icons through one failed read and publishes only changes', async () => {
  const read = vi
    .fn()
    .mockResolvedValueOnce([{ sessionId: 's', linkModel: kimi }])
    .mockRejectedValueOnce(new Error('timeout'))
    .mockResolvedValue([{ sessionId: 's', linkModel: kimi }]);
  const publish = vi.fn();
  const stop = watchSessionLinkBrands(['ada'], read, publish);
  await vi.advanceTimersByTimeAsync(0);
  expect(publish.mock.calls.map(([brands]) => [...brands.keys()])).toEqual([['s']]);
  await tick();
  await tick();
  expect(read).toHaveBeenCalledTimes(3);
  expect(publish).toHaveBeenCalledOnce();
  stop();
  await tick();
  expect(read).toHaveBeenCalledTimes(3);
});

it('stops asking an owner that refuses or a Host without link models', async () => {
  const read = vi.fn(async (slug: string) => {
    if (slug === 'private') throw new Error('bot-session-private');
    return [{ sessionId: 'old' }];
  });
  const publish = vi.fn();
  watchSessionLinkBrands(['private', 'old'], read, publish);
  for (let round = 0; round < 6; round += 1) await tick();
  expect(read).toHaveBeenCalledTimes(6);
  expect(publish).not.toHaveBeenCalled();
});

it('does not read while hidden', async () => {
  let hidden = true;
  const read = vi.fn(async () => []);
  const stop = watchSessionLinkBrands(['ada'], read, vi.fn(), () => hidden);
  await tick();
  expect(read).not.toHaveBeenCalled();
  hidden = false;
  await tick();
  expect(read).toHaveBeenCalledOnce();
  stop();
});
