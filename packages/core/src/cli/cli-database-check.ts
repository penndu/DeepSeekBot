import { checkProfileDatabase } from '../diagnostics/database-integrity.js';
import type { BotCreateCliIo } from './bot-create-cli.js';
import { diagnosticHome } from './cli-diagnostic-logs.js';
import { CliLiveError } from './cli-live-error.js';
import type { LiveValues } from './cli-live-input.js';

export const DATABASE_CHECK_COMMAND = {
  command: 'database-check',
  description: 'run a full SQLite integrity check on the local Profile database (read-only)',
} as const;

export function runDatabaseCheck(rest: string[], values: LiveValues, io: BotCreateCliIo) {
  const allowed = new Set(['home', 'compact']);
  if (
    rest.length > 0 ||
    Object.entries(values).some(([key, value]) => value !== undefined && !allowed.has(key))
  ) {
    throw new CliLiveError('usage', 'Use database-check [--home <DSH_HOME>] on the local machine.');
  }

  return checkProfileDatabase(diagnosticHome(values, io));
}
