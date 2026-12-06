import { expect, it, vi } from 'vitest';
import {
  loadMemoryFile,
  loadMemoryGitCommitDiff,
  loadMemorySnapshot,
  MEMORY_FILE_SLICE_BYTES,
  MEMORY_READ_MAX_BYTES,
  readMemoryFile,
} from '../src/memory';
import { MethodRefused } from '../src/client-errors';

it('preserves Memory observation separately from repair and accepts snapshots from older Hosts', async () => {
  const snapshot = { head: null, files: ['note.md'], provisional: false, standing: [] };
  const read = (value: unknown) =>
    loadMemorySnapshot({ call: vi.fn().mockResolvedValue({ snapshot: value }) }, 'dm-atlas');

  await expect(read(snapshot)).resolves.toEqual(snapshot);
  await expect(read({ ...snapshot, observing: true })).resolves.toEqual({
    ...snapshot,
    observing: true,
  });
  await expect(read({ ...snapshot, provisional: true })).resolves.toEqual({
    ...snapshot,
    provisional: true,
  });
});

it('asks for a bounded Memory file and restores the rendered body sent once', async () => {
  const call = vi.fn().mockResolvedValue({
    file: {
      path: 'notes/big.md',
      body: '# Start\n',
      head: 'a'.repeat(40),
      size: 2_000_000,
      truncated: true,
      markdown: { source: 'worktree', status: 'ready', revision: 'r', body: '' },
    },
  });
  const file = await loadMemoryFile({ call }, 'dm-atlas', 'notes/big.md');
  expect(call).toHaveBeenCalledWith('memoryFile', {
    channelId: 'dm-atlas',
    path: 'notes/big.md',
    maxBytes: MEMORY_READ_MAX_BYTES,
  });
  expect(file).toMatchObject({ truncated: true, size: 2_000_000 });
  expect(file?.markdown?.body).toBe('# Start\n');
  expect(MEMORY_READ_MAX_BYTES).toBeLessThan(600 * 1024);

  const older = {
    path: 'a.md',
    body: '# A\n',
    head: 'b'.repeat(40),
    markdown: { source: 'worktree', status: 'ready', revision: 'r', body: '# A\n' },
  };
  await expect(
    loadMemoryFile({ call: vi.fn().mockResolvedValue({ file: older }) }, 'dm', 'a.md'),
  ).resolves.toEqual(older);
});

it('reads one file of a cut-short Memory commit by path', async () => {
  const sha = 'c'.repeat(40);
  const call = vi.fn().mockResolvedValue({
    sha,
    subject: 'Import',
    files: [{ path: 'notes/a.md', status: 'A', truncated: true }],
    fileCount: 900,
    diff: '',
    truncated: true,
  });
  await expect(
    loadMemoryGitCommitDiff({ call }, 'dm', sha, { path: 'notes/a.md' }),
  ).resolves.toMatchObject({ fileCount: 900, truncated: true });
  expect(call).toHaveBeenCalledWith('memoryGitCommitDiff', {
    channelId: 'dm',
    sha,
    path: 'notes/a.md',
  });
  await expect(
    loadMemoryGitCommitDiff(
      { call: vi.fn().mockResolvedValue({ sha, files: [], diff: '', truncated: 'yes' }) },
      'dm',
      sha,
    ),
  ).rejects.toThrow('unreadable');
});

it('reads a whole Memory file in relay-sized slices and accepts an older whole answer', async () => {
  const size = 2 * MEMORY_FILE_SLICE_BYTES + 100;
  const file = Uint8Array.from({ length: size }, (_, index) => index % 256);
  const paths: string[] = [];
  const sliced = {
    api: vi.fn(async (path: string) => {
      paths.push(path);
      const query = new URL('http://host' + path).searchParams;
      const offset = Number(query.get('offset'));
      return { status: 200, body: file.slice(offset, offset + Number(query.get('length'))) };
    }),
  };
  expect(await readMemoryFile(sliced, 'atlas', 'notes/大 file.md', size)).toEqual(file);
  expect(paths).toHaveLength(3);
  expect(paths[0]).toBe(
    `/api/botharness/memory/file?slug=atlas&path=notes/%E5%A4%A7%20file.md&offset=0&length=${MEMORY_FILE_SLICE_BYTES}&size=${size}`,
  );
  const older = { api: vi.fn(async () => ({ status: 200, body: file })) };
  expect(await readMemoryFile(older, 'atlas', 'big.md', size)).toBe(file);
  expect(older.api).toHaveBeenCalledOnce();
  const changed = {
    api: vi.fn(async () => ({ status: 409, body: { error: { code: 'changed' } } })),
  };
  await expect(readMemoryFile(changed, 'atlas', 'big.md', size)).rejects.toThrow(
    'memory-file-changed',
  );
  const short = { api: vi.fn(async () => ({ status: 200, body: file.slice(0, 10) })) };
  await expect(readMemoryFile(short, 'atlas', 'big.md', size)).rejects.toThrow(
    'memory-file-download-failed',
  );
});

it('reads a Memory file whole from an older Host that refuses maxBytes', async () => {
  const file = { path: 'notes/a.md', body: '# A', head: 'a'.repeat(40) };
  const call = vi.fn(async (_method: string, args: Record<string, unknown>) => {
    if ('maxBytes' in args)
      throw new MethodRefused(
        'gateway/arguments-invalid',
        'args fields do not match the descriptor: unexpected "maxBytes"',
      );
    return { file };
  });
  await expect(loadMemoryFile({ call }, 'dm-atlas', 'notes/a.md')).resolves.toEqual(file);
  expect(call.mock.calls.map(([, args]) => args)).toEqual([
    { channelId: 'dm-atlas', path: 'notes/a.md', maxBytes: MEMORY_READ_MAX_BYTES },
    { channelId: 'dm-atlas', path: 'notes/a.md' },
  ]);
});
