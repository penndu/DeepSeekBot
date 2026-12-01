import { closeSync, openSync, readSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { type OperationalDatabaseFaultStage } from '../../src/database/owner.js';
import { defineSchemaPlan, type SchemaPlan } from '../../src/database/schema.js';

export function planWithRecords(): SchemaPlan {
  return defineSchemaPlan([
    {
      id: 'test-step-1',
      module: 'test-records',
      description: 'create a representative owning-module table',
      migrate(database) {
        database.exec(`
          CREATE TABLE test_records (
            id INTEGER PRIMARY KEY,
            value TEXT NOT NULL
          ) STRICT;
        `);
      },
    },
  ]);
}

export function databasePath(dshHome: string): string {
  return join(dshHome, 'botharness', 'botharness.db');
}

export function alterIndexPage(path: string, index: string, alter: (page: Buffer) => void): void {
  const database = new DatabaseSync(path, { readOnly: true });
  try {
    const root = database.prepare('SELECT rootpage FROM sqlite_schema WHERE name = ?').get(index);
    const size = database.prepare('PRAGMA page_size').get();
    if (typeof root?.rootpage !== 'number' || typeof size?.page_size !== 'number')
      throw new Error('Missing index root page or page size');
    const offset = (root.rootpage - 1) * size.page_size;
    const page = Buffer.alloc(size.page_size);
    database.close();
    const file = openSync(path, 'r+');
    try {
      if (readSync(file, page, 0, page.length, offset) !== page.length)
        throw new Error('Could not read index root page');
      alter(page);
      writeSync(file, page, 0, page.length, offset);
    } finally {
      closeSync(file);
    }
  } finally {
    if (database.isOpen) database.close();
  }
}

export function damageIndexEntries(path: string, index: string, keys: readonly string[]): void {
  alterIndexPage(path, index, (page) => {
    for (const key of keys) {
      const offset = page.indexOf(key);
      if (offset === -1) throw new Error(`Missing index key ${key}`);
      page[offset] = 'z'.charCodeAt(0);
    }
  });
}

export function faultAt(
  stage: OperationalDatabaseFaultStage,
): (context: { stage: OperationalDatabaseFaultStage }) => void {
  return (context) => {
    if (context.stage === stage) throw new Error(`fault:${stage}`);
  };
}
