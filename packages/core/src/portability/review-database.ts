import { createHash } from 'node:crypto';
import { lstatSync } from 'node:fs';
import { DatabaseSync, type SQLOutputValue } from 'node:sqlite';

function logicalRevision(database: DatabaseSync): string {
  const hash = createHash('sha256');
  const append = (value: SQLOutputValue) => {
    const blob = value instanceof Uint8Array;
    const bytes = blob ? value : Buffer.from(String(value));
    hash.update(`${blob ? 'blob' : typeof value}:${bytes.byteLength}:`).update(bytes);
  };
  database.exec('BEGIN');
  try {
    const schema = database.prepare(
      'SELECT type, name, sql, rootpage FROM sqlite_schema ORDER BY type, name',
    );
    for (const { type, name, sql, rootpage } of schema.iterate()) {
      if (typeof type !== 'string' || typeof name !== 'string')
        throw new Error('Invalid SQLite schema row');
      append(type);
      append(name);
      append(sql ?? null);
      if (type !== 'table' || Number(rootpage) === 0) continue;
      const rows = database.prepare(`SELECT * FROM "${name.replaceAll('"', '""')}"`);
      rows.setReadBigInts(true);
      for (const row of rows.iterate()) {
        hash.update('row:');
        for (const value of Object.values(row)) append(value);
      }
    }
  } finally {
    database.exec('ROLLBACK');
  }
  return hash.digest('hex');
}

export function watchBackupDatabase(path: string) {
  const database = new DatabaseSync(path, { readOnly: true });
  try {
    const version = database.prepare('PRAGMA data_version');
    const initialVersion = version.get()?.data_version;
    const initialRevision = logicalRevision(database);
    const identity = lstatSync(path);
    return {
      unchanged: () => {
        const current = lstatSync(path, { throwIfNoEntry: false });
        return (
          current?.ino === identity.ino &&
          current.dev === identity.dev &&
          (version.get()?.data_version === initialVersion ||
            logicalRevision(database) === initialRevision)
        );
      },
      close: () => database.close(),
    };
  } catch (error) {
    database.close();
    throw error;
  }
}
