import {
  exportProfileBackup as exportBackup,
  restoreProfileBackup as restoreBackup,
} from '../../portability/package.js';
import { createProfileBackupHttp as createBackupHttp } from '../../portability/http.js';
import { runProfileRestoreCli as runRestoreCli } from '../../portability/cli.js';
import {
  profileWorkspaceDependencies,
  suspendRestoredExecution,
} from '../../runtime/profile-restore.js';

export const exportProfileBackup = exportBackup.bind(undefined, profileWorkspaceDependencies);
export const restoreProfileBackup = restoreBackup.bind(undefined, suspendRestoredExecution);
export const createProfileBackupHttp = createBackupHttp.bind(undefined, exportProfileBackup);
export const runProfileRestoreCli = runRestoreCli.bind(undefined, restoreProfileBackup);
