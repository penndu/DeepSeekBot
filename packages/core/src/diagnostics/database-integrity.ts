import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  OPERATIONAL_DATABASE_FILENAME,
  OperationalDatabaseError,
  validateOperationalSnapshot,
} from '../database/owner.js';

export function checkProfileDatabase(dshHome: string) {
  const path = join(dshHome, 'botharness', OPERATIONAL_DATABASE_FILENAME);
  if (!existsSync(path)) {
    throw new OperationalDatabaseError(
      'database-not-found',
      'The Profile has no Operational Database.',
    );
  }

  const startedAt = performance.now();
  let generation: number;
  try {
    generation = validateOperationalSnapshot(path);
  } catch (error) {
    if (error instanceof OperationalDatabaseError) throw error;
    throw new OperationalDatabaseError(
      'open-failed',
      'Could not read the Operational Database for validation.',
      { cause: error },
    );
  }
  if (generation === 0) {
    throw new OperationalDatabaseError(
      'integrity-failed',
      'The database has no Operational Database schema.',
    );
  }
  return {
    ok: true,
    check: 'integrity_check',
    generation,
    durationMs: performance.now() - startedAt,
  };
}
