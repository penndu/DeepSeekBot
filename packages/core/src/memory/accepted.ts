import { asyncGitSteps, MemoryGitTimeoutError, type GitSteps } from './git-steps.js';
import type { PersonaBotRegistry } from '../bots/registry.js';
import type { OperationalDatabaseModulePort } from '../database/owner.js';
import type { SessionOwnership } from '../sessions/ownership.js';
import { createMemoryRecovery } from './recovery.js';
import { MemoryAcceptError } from './accepted-types.js';
import type { MemoryChangeScan, MemoryAcceptance } from './accepted-types.js';
import { repository, branchOf, run } from './accepted-git.js';
import { createMemoryObservation } from './accepted-observation.js';
import { createAcceptedRepository } from './accepted-repository.js';
import { createAcceptedLedger } from './accepted-ledger.js';
import { createAcceptedTurn } from './accepted-turn.js';
import { createMemoryReads } from './accepted-reads.js';
import { createAcceptedHumanEdits } from './accepted-human.js';
import { createAcceptedReviews } from './accepted-review.js';
import { createAcceptedRepair } from './accepted-repair.js';
import { createAcceptedVersions } from './accepted-versions.js';
export { MemoryAcceptError } from './accepted-types.js';
export type {
  MemoryAcceptErrorCode,
  MemoryAcceptedCommit,
  MemoryRepairEvent,
  MemoryAcceptedSnapshot,
  MemoryAcceptedFolder,
  MemoryChangeDelta,
  MemoryChangeScan,
  MemoryGitCommit,
  MemoryVersionName,
  MemoryVersion,
  MemoryGitGraph,
  MemoryGitCommitDiff,
  MemoryWorkingKind,
  MemoryWorkingChange,
  MemoryWorkingDiff,
  MemoryAcceptedFile,
  MemoryDiffRead,
  MemoryAcceptance,
  MemoryCommitFile,
  MemoryCommitSummary,
  MemoryPendingCommits,
} from './accepted-types.js';

export function createMemoryAcceptance(options: {
  registry: PersonaBotRegistry;
  ownership: SessionOwnership;
  database: OperationalDatabaseModulePort;
  now?: () => Date;
  warn?: (message: string) => void;
}): MemoryAcceptance {
  const { registry, ownership, database } = options;
  const now = options.now ?? (() => new Date());
  const warn = options.warn;
  const operations = new Map<string, 'scan' | 'exclusive'>();
  const isObserving = (botSlug: string): boolean => operations.has(botSlug);
  const assertIdle = (botSlug: string): void => {
    if (isObserving(botSlug))
      throw new MemoryAcceptError('memory-conflict', 'Memory observation is in progress');
  };
  const assertWorktreeReadable = (botSlug: string): void => {
    if (operations.get(botSlug) !== 'scan') assertIdle(botSlug);
  };
  const runAsync = async <T>(
    botSlug: string,
    steps: GitSteps<T>,
    mode: 'scan' | 'exclusive' = 'exclusive',
  ): Promise<T> => {
    assertIdle(botSlug);
    operations.set(botSlug, mode);
    try {
      return await asyncGitSteps(steps);
    } catch (error) {
      if (error instanceof MemoryGitTimeoutError) {
        warn?.(
          `memory-git-timeout phase=execute bot=${botSlug} command=git duration_ms=${error.elapsedMs} timeout_ms=${error.timeoutMs}`,
        );
      }
      throw error;
    } finally {
      operations.delete(botSlug);
    }
  };
  const recovery = createMemoryRecovery({
    database,
    now,
    ...(options.warn ? { warn: options.warn } : {}),
  });
  const inFlight = new Map<
    string,
    { sessionId: string; branch: string; preservePending?: boolean; observation?: MemoryChangeScan }
  >();
  const {
    repositoryIdentity,
    saveObservation,
    refreshObservationSteps,
    scanChangesSteps,
    scanChanges,
    methods: observation,
  } = createMemoryObservation({
    database,
    now,
    registry,
    recovery,
    options,
    get bootstrapSteps() {
      return bootstrapSteps;
    },
    get pendingRepair() {
      return pendingRepair;
    },
    assertIdle,
    runAsync,
  });
  const { pendingRepair, readRepository, graphRepository } = createAcceptedRepository({
    database,
    registry,
  });
  const {
    acceptedHead,
    accept,
    bootstrap,
    bootstrapSteps,
    methods: ledger,
  } = createAcceptedLedger({ database, now, assertIdle, isObserving, readRepository, registry });
  const {
    requireOwned,
    pendingCommits,
    prepareTurn,
    reconcileTurn,
    methods: turn,
  } = createAcceptedTurn({
    ownership,
    database,
    now,
    registry,
    assertIdle,
    pendingRepair,
    inFlight,
    scanChangesSteps,
    repositoryIdentity,
    warn,
    acceptedHead,
    accept,
    refreshObservationSteps,
    runAsync,
  });
  const reads = createMemoryReads({
    assertIdle,
    assertWorktreeReadable,
    graphRepository,
    readRepository,
    pendingRepair,
    database,
  });
  const humanEdits = createAcceptedHumanEdits({
    assertIdle,
    requireOwned,
    inFlight,
    registry,
    pendingRepair,
    recovery,
    saveObservation,
    options,
    database,
    accept,
    acceptedHead,
    bootstrap,
  });
  const reviews = createAcceptedReviews({
    assertIdle,
    inFlight,
    registry,
    pendingRepair,
    database,
  });
  const repair = createAcceptedRepair({
    assertIdle,
    pendingRepair,
    registry,
    inFlight,
    recovery,
    database,
    acceptedHead,
    now,
  });
  const versions = createAcceptedVersions({ assertIdle, graphRepository, registry });

  return {
    prepareTurnAsync: turn.prepareTurnAsync,
    reconcileTurnAsync: turn.reconcileTurnAsync,
    abortTurnAsync: turn.abortTurnAsync,
    pendingCommitsAsync: turn.pendingCommitsAsync,
    scanChangesAsync: observation.scanChangesAsync,
    prepareTurn,
    scanChanges,
    pendingCommits,
    advanceCommitCursor: turn.advanceCommitCursor,
    preparedObservation: turn.preparedObservation,
    reconcileTurn,
    abortTurn: turn.abortTurn,
    assertWorktreeReadable,
    snapshot: ledger.snapshot,
    folder: ledger.folder,
    markdownImageFile: reads.markdownImageFile,
    imageFile: reads.imageFile,
    readAccepted: reads.readAccepted,

    gitGraph: reads.gitGraph,
    gitCommitDiff: reads.gitCommitDiff,
    workingChanges: reads.workingChanges,
    workingDiff: reads.workingDiff,
    recoveryHistory: repair.recoveryHistory,
    restoreHuman: humanEdits.restoreHuman,
    sourceReferences: ledger.sourceReferences,
    history: ledger.history,
    diff: ledger.diff,
    repairHuman: repair.repairHuman,
    saveHuman: humanEdits.saveHuman,
    restoreCommitHuman: humanEdits.restoreCommitHuman,
    reviewHumanSave: reviews.reviewHumanSave,
    reviewHumanRestore: reviews.reviewHumanRestore,
    versions: versions.versions,
    nameVersionHuman: versions.nameVersionHuman,
    removeVersionNameHuman: versions.removeVersionNameHuman,
  };
}
