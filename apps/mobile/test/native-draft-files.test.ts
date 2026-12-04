import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PickedFile } from '../src/host/pick-files';

const disk = vi.hoisted(() => ({ container: 'first', files: new Map<string, string>() }));

vi.mock('expo-file-system', () => {
  const join = (parent: { uri: string } | string, name?: string) =>
    (typeof parent === 'string' ? parent : parent.uri) + (name ?? '');
  class Directory {
    readonly uri: string;
    constructor(parent: { uri: string } | string, name?: string) {
      this.uri = join(parent, name).replace(/\/?$/u, '/');
    }
    get exists() {
      return [...disk.files.keys()].some((uri) => uri.startsWith(this.uri));
    }
    create() {}
    list() {
      return [...disk.files.keys()]
        .filter((uri) => uri.startsWith(this.uri) && !uri.slice(this.uri.length).includes('/'))
        .map((uri) => new File(uri));
    }
  }
  class File {
    readonly uri: string;
    constructor(parent: { uri: string } | string, name?: string) {
      this.uri = join(parent, name);
    }
    get name() {
      return this.uri.slice(this.uri.lastIndexOf('/') + 1);
    }
    get exists() {
      return disk.files.has(this.uri);
    }
    async text() {
      return disk.files.get(this.uri) ?? '';
    }
    writeSync(value: string) {
      disk.files.set(this.uri, value);
    }
    async copy(target: File) {
      const value = disk.files.get(this.uri);
      if (value === undefined) throw new Error('missing');
      disk.files.set(target.uri, value);
    }
    delete() {
      disk.files.delete(this.uri);
    }
  }
  const container = () => `file:///containers/${disk.container}/`;
  return {
    Directory,
    File,
    Paths: {
      get document() {
        return new Directory(container() + 'Documents');
      },
      get cache() {
        return new Directory(container() + 'Library/Caches');
      },
    },
  };
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

async function launch() {
  vi.resetModules();
  const drafts = await import('../src/host/native-source-drafts');
  const { hostDraftKey } = await import('../src/host/source-drafts');
  await drafts.sourceDrafts.ready;
  await settle();
  return { ...drafts, key: hostDraftKey('computer_a', 'channel', 'group') };
}

function relaunchInMovedContainer(next: string) {
  const from = `file:///containers/${disk.container}/`;
  const to = `file:///containers/${next}/`;
  disk.files = new Map(
    [...disk.files].map(([uri, value]) => [
      uri.startsWith(from) ? to + uri.slice(from.length) : uri,
      value,
    ]),
  );
  disk.container = next;
}

const picked = (uri: string): PickedFile => ({
  id: 'pick-1',
  kind: 'image',
  uri,
  name: 'photo 1.jpg',
  read: async () => new Blob(),
});

const draftCopies = () =>
  [...disk.files.keys()].filter((uri) => uri.includes('/Documents/deepseekbot-draft-files/'));

beforeEach(() => {
  disk.container = 'first';
  disk.files = new Map();
});

describe('image-only drafts across app relaunches', () => {
  it('restores the image after the app container moves', async () => {
    const photo = 'file:///containers/first/Library/Caches/ImagePicker/photo.jpg';
    disk.files.set(photo, 'IMAGE');
    const first = await launch();
    first.composerDrafts.set(first.key, {
      mentions: [],
      skills: [],
      files: [picked(photo)],
      reply: undefined,
    });
    await settle();

    relaunchInMovedContainer('second');
    const second = await launch();
    const files = second.composerDrafts.get(second.key).files;
    expect(files).toHaveLength(1);
    expect(files[0]).toMatchObject({ kind: 'image', name: 'photo 1.jpg' });
    expect(files[0]!.uri.startsWith('file:///containers/second/Documents/')).toBe(true);
    expect(disk.files.get(files[0]!.uri)).toBe('IMAGE');
  });

  it('survives the picker cache being cleared', async () => {
    const photo = 'file:///containers/first/Library/Caches/ImagePicker/photo.jpg';
    disk.files.set(photo, 'IMAGE');
    const first = await launch();
    first.composerDrafts.set(first.key, {
      mentions: [],
      skills: [],
      files: [picked(photo)],
      reply: undefined,
    });
    await settle();
    disk.files.delete(photo);

    const second = await launch();
    expect(second.composerDrafts.get(second.key).files).toHaveLength(1);
  });

  it('keeps the copy for this session and removes it on the next launch once sent or cleared', async () => {
    const photo = 'file:///containers/first/Library/Caches/ImagePicker/photo.jpg';
    const other = 'file:///containers/first/Library/Caches/ImagePicker/other.jpg';
    disk.files.set(photo, 'IMAGE');
    disk.files.set(other, 'OTHER');
    const first = await launch();
    const otherKey = JSON.stringify(['computer', 'computer_a', 'channel', 'other']);
    first.composerDrafts.set(first.key, {
      mentions: [],
      skills: [],
      files: [picked(photo)],
      reply: undefined,
    });
    first.composerDrafts.set(otherKey, {
      mentions: [],
      skills: [],
      files: [picked(other)],
      reply: undefined,
    });
    await settle();
    expect(draftCopies()).toHaveLength(2);

    first.composerDrafts.set(first.key, { mentions: [], skills: [], files: [], reply: undefined });
    expect(draftCopies()).toHaveLength(2);

    await launch();
    const left = draftCopies();
    expect(left).toHaveLength(1);
    expect(disk.files.get(left[0]!)).toBe('OTHER');
  });
});
