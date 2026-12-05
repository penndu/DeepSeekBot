import { createHash } from 'node:crypto';
import type { DatabaseSync, SQLOutputValue } from 'node:sqlite';
import { watchOperationalRevision, type OperationalDatabaseOwner } from '../database/owner.js';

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

export function watchBackupDatabase(owner: OperationalDatabaseOwner) {
  return watchOperationalRevision(owner, logicalRevision);
}
