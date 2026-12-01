import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

import { memoryOwnership } from '../src/bots/deletion.js';
import {
  prepareMemoryCopy,
  rollbackMemoryCopy,
  type MemoryCopyJournal,
  type RelocationProof,
} from '../src/workspaces/space-memory-copy.js';
import { createTempRoot } from './helpers.js';

function fixture() {
  const root = createTempRoot();
  const source = join(root, 'source');
  const target = join(root, 'target');
  mkdirSync(join(source, '.git'), { recursive: true });
  writeFileSync(join(source, 'note.md'), 'source Memory');
  return { root, source, target, proof: memoryOwnership(source) };
}

it('copies Memory into an existing empty staging directory', () => {
  const { root, source, target, proof } = fixture();
  const journal: MemoryCopyJournal = {
    save({ copy }) {
      if (copy?.phase === 'copying') expect(readdirSync(copy.stage)).toEqual([]);
    },
    remove() {},
  };

  prepareMemoryCopy(journal, source, target, proof);

  expect(readFileSync(join(target, 'note.md'), 'utf8')).toBe('source Memory');
  expect(readFileSync(join(source, 'note.md'), 'utf8')).toBe('source Memory');
  expect(readdirSync(root).sort()).toEqual(['source', 'target']);
});

it('refuses to overwrite an existing staging file and lets rollback clean the stage', () => {
  const { root, source, target, proof } = fixture();
  const copies: RelocationProof[] = [];
  const journal: MemoryCopyJournal = {
    save(saved) {
      copies.push(saved);
      if (saved.copy?.phase === 'copying')
        writeFileSync(join(saved.copy.stage, 'note.md'), 'existing staging file');
    },
    remove() {},
  };

  expect(() => prepareMemoryCopy(journal, source, target, proof)).toThrow();

  const saved = copies[0];
  if (saved?.copy?.phase !== 'copying') throw new Error('Expected a journaled staging directory');
  expect(readFileSync(join(saved.copy.stage, 'note.md'), 'utf8')).toBe('existing staging file');
  expect(existsSync(target)).toBe(false);

  rollbackMemoryCopy(journal, source, target, saved);

  expect(readFileSync(join(source, 'note.md'), 'utf8')).toBe('source Memory');
  expect(readdirSync(root)).toEqual(['source']);
});

it.skipIf(process.platform === 'win32')(
  'copies nested directories, modes and a relative symlink',
  () => {
    const { source, target, proof } = fixture();
    mkdirSync(join(source, 'nested', 'deeper'), { recursive: true });
    writeFileSync(join(source, 'nested', 'deeper', 'detail.md'), 'nested Memory');
    chmodSync(source, 0o751);
    chmodSync(join(source, 'nested', 'deeper', 'detail.md'), 0o640);
    symlinkSync('nested/deeper/detail.md', join(source, 'note-link'));
    const journal: MemoryCopyJournal = { save() {}, remove() {} };

    prepareMemoryCopy(journal, source, target, proof);

    expect(readFileSync(join(target, 'nested', 'deeper', 'detail.md'), 'utf8')).toBe(
      'nested Memory',
    );
    expect(readlinkSync(join(target, 'note-link'))).toBe('nested/deeper/detail.md');
    for (const path of ['', 'nested', join('nested', 'deeper', 'detail.md')])
      expect(lstatSync(join(target, path)).mode).toBe(lstatSync(join(source, path)).mode);
  },
);
