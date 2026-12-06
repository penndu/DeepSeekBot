import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { OWNER_HUMAN_CONTEXT } from '../src/humans/context.js';
import { attachOperationalModule, mountOperationalDatabase } from '../src/database/owner.js';
import { BOT_HARNESS_SCHEMA_PLAN } from '../src/database/schema-plan.js';
import { createMemoryBridgeMethods } from '../src/features/memory/methods.js';
import { listCurrentFiles } from '../src/memory/accepted-git.js';
import {
  MEMORY_FOLDER_PAGE_DEFAULT,
  readMemoryFolderPage,
  type MemoryFolderEntry,
} from '../src/memory/folder-page.js';
import { MemoryPathError } from '../src/memory/jail.js';
import { createMemoryService } from '../src/memory/service.js';
import { ensureMemoryRepository } from '../src/memory/repository.js';
import { createSessionOwnership } from '../src/sessions/ownership.js';
import { createTempRoot, FIXED_NOW, trackTestOwner } from './helpers.js';
import { createTestRegistry } from './registry-fixture.js';

function touch(root: string, path: string, body = 'x') {
  mkdirSync(join(root, path, '..'), { recursive: true });
  writeFileSync(join(root, path), body);
}

export function largeMemory(root: string, files = 5000, flat = 2500) {
  for (let index = 0; index < files; index++)
    touch(
      root,
      `.botharness/task-${index % 40}/node_modules/pkg-${index % 300}/lib/file-${index}.js`,
    );
  for (let index = 0; index < flat; index++)
    touch(root, `.botharness/scratch/note-${String(index).padStart(5, '0')}.md`);
}

function walk(root: string, folder: string, limit?: number) {
  const pages = [];
  let cursor: string | undefined;
  do {
    const page = readMemoryFolderPage(root, {
      folder,
      ...(cursor === undefined ? {} : { cursor }),
      ...(limit === undefined ? {} : { limit }),
    });
    pages.push(page);
    cursor = page.nextCursor;
  } while (cursor !== undefined);
  return pages;
}

describe('Memory folder pages', () => {
  it('lists direct children folders first, by code point, with child counts', () => {
    const root = createTempRoot('memory-folder-');
    mkdirSync(join(root, '.git'));
    touch(root, 'b.md');
    touch(root, 'Z.md');
    touch(root, 'notes/a.md');
    touch(root, 'notes/deep/b.md');
    touch(root, '.botharness/bot.json');
    const page = readMemoryFolderPage(root, {});
    expect(page).toEqual({
      folder: '',
      total: 4,
      entries: [
        { kind: 'folder', name: '.botharness', path: '.botharness', count: 1 },
        { kind: 'folder', name: 'notes', path: 'notes', count: 2 },
        { kind: 'file', name: 'Z.md', path: 'Z.md' },
        { kind: 'file', name: 'b.md', path: 'b.md' },
      ],
    });
    expect(readMemoryFolderPage(root, { folder: 'notes/' }).entries).toEqual([
      { kind: 'folder', name: 'deep', path: 'notes/deep', count: 1 },
      { kind: 'file', name: 'a.md', path: 'notes/a.md' },
    ]);
  });

  it('pages every entry exactly once and agrees with the full file list', () => {
    const root = createTempRoot('memory-folder-pages-');
    largeMemory(root, 600, 1000);
    const pages = walk(root, '.botharness/scratch', 120);
    expect(pages).toHaveLength(Math.ceil(1000 / 120));
    const paths = pages.flatMap((page) => page.entries.map((entry) => entry.path));
    expect(paths).toEqual(
      listCurrentFiles(root).filter((path) => path.startsWith('.botharness/scratch/')),
    );
    expect(new Set(pages.map((page) => page.total))).toEqual(new Set([1000]));
    expect(pages.at(-1)).not.toHaveProperty('nextCursor');
  });

  it('continues after the cursor entry even when it was deleted between pages', () => {
    const root = createTempRoot('memory-folder-cursor-');
    for (const name of ['a', 'b', 'c', 'd']) touch(root, `${name}.md`);
    const first = readMemoryFolderPage(root, { limit: 2 });
    expect(first.entries.map((entry: MemoryFolderEntry) => entry.name)).toEqual(['a.md', 'b.md']);
    writeFileSync(join(root, 'b.md'), '');
    const second = readMemoryFolderPage(root, { limit: 2, cursor: first.nextCursor! });
    expect(second.entries.map((entry) => entry.name)).toEqual(['c.md', 'd.md']);
  });

  it('refuses escapes, the Git folder, missing folders and forged cursors', () => {
    const root = createTempRoot('memory-folder-refuse-');
    touch(root, 'a.md');
    mkdirSync(join(root, '.git'));
    for (const folder of ['../x', '.git', 'missing', 'a.md'])
      expect(() => readMemoryFolderPage(root, { folder })).toThrow(MemoryPathError);
    expect(() => readMemoryFolderPage(root, { cursor: 'not-a-cursor' })).toThrow(MemoryPathError);
  });

  it('keeps every page small and fast however large the Memory is', () => {
    const root = createTempRoot('memory-folder-budget-');
    largeMemory(root, 3000, 1500);
    const snapshotBytes = JSON.stringify(listCurrentFiles(root)).length;
    for (const folder of ['', '.botharness', '.botharness/scratch', '.botharness/task-1'])
      for (const page of walk(root, folder)) {
        expect(page.entries.length).toBeLessThanOrEqual(MEMORY_FOLDER_PAGE_DEFAULT);
        expect(JSON.stringify(page).length).toBeLessThan(16 * 1024);
      }
    expect(snapshotBytes).toBeGreaterThan(160 * 1024);
    const started = performance.now();
    readMemoryFolderPage(root, { folder: '.botharness/scratch' });
    expect(performance.now() - started).toBeLessThan(500);
  }, 60_000);
});

describe('memoryFolder bridge method', () => {
  function fixture() {
    const home = createTempRoot('memory-folder-bridge-');
    const database = trackTestOwner(
      mountOperationalDatabase({ dshHome: home, schemaPlan: BOT_HARNESS_SCHEMA_PLAN }),
    );
    const registry = createTestRegistry({
      database,
      rootDir: join(home, 'bots'),
      initializeMemory(memoryDir) {
        const result = ensureMemoryRepository({ memoryDir });
        return result.ok ? { ok: true } : { ok: false, message: result.message };
      },
    });
    expect(registry.create({ slug: 'atlas', displayName: 'Atlas' }).ok).toBe(true);
    const ownership = createSessionOwnership(
      attachOperationalModule(database, 'session-ownership'),
    );
    const memory = createMemoryService({ registry, ownership, database, now: FIXED_NOW });
    const root = registry.memoryDirFor('atlas')!;
    const bridge = createMemoryBridgeMethods(OWNER_HUMAN_CONTEXT, { registry, memory }, () => ({
      botSlug: 'atlas',
    }));
    return { root, bridge };
  }

  it('answers one page with head, standing files on the root, and a cursor', () => {
    const { root, bridge } = fixture();
    touch(root, 'SOUL.md', 'I am Atlas.');
    for (let index = 0; index < 5; index++) touch(root, `notes/n${index}.md`);
    const rootPage = bridge.memoryFolder({ channelId: 'dm-atlas' });
    expect(rootPage).toMatchObject({
      ok: true,
      value: {
        page: {
          folder: '',
          head: expect.stringMatching(/^[0-9a-f]{40}$/u),
          provisional: false,
          standing: expect.arrayContaining([
            expect.objectContaining({ role: 'soul', path: 'SOUL.md' }),
          ]),
          entries: expect.arrayContaining([
            { kind: 'folder', name: 'notes', path: 'notes', count: 5 },
            { kind: 'file', name: 'SOUL.md', path: 'SOUL.md' },
          ]),
        },
      },
    });
    const first = bridge.memoryFolder({ channelId: 'dm-atlas', folder: 'notes', limit: 2 });
    if (!first.ok) throw new Error('first page failed');
    expect(first.value.page).not.toHaveProperty('standing');
    expect(first.value.page.entries.map((entry) => entry.name)).toEqual(['n0.md', 'n1.md']);
    const next = bridge.memoryFolder({
      channelId: 'dm-atlas',
      folder: 'notes',
      limit: 2,
      cursor: first.value.page.nextCursor,
    });
    expect(next).toMatchObject({
      ok: true,
      value: { page: { entries: [{ name: 'n2.md' }, { name: 'n3.md' }], total: 5 } },
    });
  });

  it('refuses bad input with coded errors instead of throwing', () => {
    const { bridge } = fixture();
    expect(bridge.memoryFolder({ channelId: 'dm-atlas', limit: 0 })).toMatchObject({
      ok: false,
      error: { code: 'invalid-input' },
    });
    expect(bridge.memoryFolder({ channelId: 'dm-atlas', folder: '../etc' })).toMatchObject({
      ok: false,
      error: { code: 'invalid-input' },
    });
    expect(bridge.memoryFolder({ channelId: 'dm-atlas', folder: 'missing' })).toMatchObject({
      ok: false,
      error: { code: 'invalid-input', message: expect.stringContaining('does not exist') },
    });
  });
});
