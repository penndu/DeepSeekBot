import { afterEach, expect, it } from 'vitest';
import { PRIVATE_ACCESS_NOTICE_CHANNEL_PREFIX } from '@botharness/host-protocol/wire';
import { humanContext } from '../src/humans/context.js';
import { actors, cleanup } from './team-mode-fixtures.js';

afterEach(cleanup);

it('publishes a Channel created inside a notice transaction once the notice commits', async () => {
  const f = await actors({ liveRosterChanges: true });
  const alice = humanContext(f.alice.member.humanId);
  const abort = new AbortController();
  const roster = f.live.followRoster(alice, abort.signal)[Symbol.asyncIterator]();
  try {
    await roster.next();
    const id = `${PRIVATE_ACCESS_NOTICE_CHANNEL_PREFIX}${'a'.repeat(32)}`;
    const appended = f.channels.appendSystemNotices?.((db) => {
      const channel = f.channels.getOrCreateHumanDm?.(alice, id, [alice.humanId], db);
      if (!channel) throw new Error('missing-channel');
      return [
        {
          channelId: channel.id,
          message: {
            id: 'notice-1',
            at: new Date().toISOString(),
            author: { kind: 'system' },
            privateAccessNotice: true,
            body: 'Owner opened your bot “Alice Bot” through an audited private view.',
          },
        },
      ];
    });
    expect(appended).toBe(true);
    const next = await Promise.race([
      roster.next(),
      new Promise((resolve) => setTimeout(() => resolve('timeout'), 500)),
    ]);
    expect(next).toEqual({ value: { type: 'changed' }, done: false });
  } finally {
    abort.abort();
    await roster.return?.();
  }
});
