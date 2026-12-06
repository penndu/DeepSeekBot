import { afterEach, expect, it } from 'vitest';
import { actors, cleanup } from './team-mode-fixtures.js';

afterEach(cleanup);

it('accepts the Memory read budget fields at the typed Host gateway', async () => {
  const f = await actors();
  const sha = 'a'.repeat(40);
  const calls: [string, Record<string, unknown>][] = [
    ['memoryFile', { channelId: 'dm-none', path: 'MEMORY.md', maxBytes: 4096 }],
    ['memoryDiff', { channelId: 'dm-none', sha, path: 'MEMORY.md', maxBytes: 4096 }],
    ['memoryGitCommitDiff', { channelId: 'dm-none', sha, path: 'MEMORY.md', maxBytes: 4096 }],
    [
      'memoryWorkingDiff',
      { channelId: 'dm-none', path: 'MEMORY.md', kind: 'current', maxBytes: 4096 },
    ],
  ];
  for (const [method, args] of calls) {
    const failure = await f.invoke(method, args).then(
      () => undefined,
      (error: { code?: string }) => error.code,
    );
    expect(failure, method).not.toBe('gateway/arguments-invalid');
  }
  await expect(
    f.invoke('memoryFile', { channelId: 'dm-none', path: 'MEMORY.md', budget: 1 }),
  ).rejects.toMatchObject({ code: 'gateway/arguments-invalid' });
});
