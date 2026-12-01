import { describe, expect, it } from 'vitest';
import { MethodRefused } from '../src/client-errors';
import { newFolderRefusal } from '../src/new-folder';
import {
  privateFolderClash,
  privateFolderRefused,
  readPrivateFolders,
} from '../src/private-folders';

const host = (value: unknown) => ({ call: async () => value });

describe('readPrivateFolders', () => {
  it('reads folders, conflicts and the isolation state', async () => {
    const value = {
      folders: [
        { path: '/a', realPath: '/a' },
        {
          path: '/b',
          realPath: '/c',
          conflict: { code: 'private-folder-system', message: 'x', details: { path: '/usr' } },
        },
      ],
      isolation: 'not-isolated',
    };
    expect(await readPrivateFolders(host(value))).toEqual(value);
  });

  it.each([
    undefined,
    { folders: [] },
    { folders: [{ path: '/a' }], isolation: 'not-isolated' },
    { folders: [{ path: '/a', realPath: '/a', conflict: {} }], isolation: 'not-isolated' },
  ])('rejects the malformed answer %j', async (value) => {
    await expect(readPrivateFolders(host(value))).rejects.toThrow('privateFoldersList');
  });
});

describe('privateFolderClash', () => {
  it('takes the path and Bot from the refusal details', () => {
    const error = new MethodRefused('private-folder-granted', 'Host text', {
      path: '/work',
      botSlug: 'ada',
    });
    expect(privateFolderClash(error)).toEqual({
      code: 'private-folder-granted',
      path: '/work',
      botSlug: 'ada',
    });
  });

  it('keeps the code when a refusal carries no details', () => {
    expect(privateFolderClash(new MethodRefused('private-folder-node', 'Host text'))).toEqual({
      code: 'private-folder-node',
    });
  });

  it('ignores other failures', () => {
    expect(privateFolderClash(new MethodRefused('private-folder-owner-required', 'x'))).toBe(
      undefined,
    );
    expect(privateFolderClash(new Error('offline'))).toBeUndefined();
    expect(privateFolderClash(undefined)).toBeUndefined();
  });
});

describe('a Workspace refused because it overlaps a private folder', () => {
  it.each(['private-folder-owner-required', 'private-folder-approval-required'])(
    'recognizes %s in grants and new folders',
    (code) => {
      const error = new MethodRefused(code, 'Host text');
      expect(privateFolderRefused(error)).toBe(true);
      expect(newFolderRefusal(error)).toBe('private-folder');
    },
  );

  it('leaves other refusals alone', () => {
    expect(privateFolderRefused(new MethodRefused('permission-required', 'x'))).toBe(false);
    expect(privateFolderRefused('offline')).toBe(false);
  });
});
