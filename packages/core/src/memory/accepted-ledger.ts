import { syncGitSteps, type GitSteps } from './git-steps.js';
import { existsSync } from 'node:fs';
import type { PersonaBotRegistry } from '../bots/registry.js';
import type { OperationalDatabaseModulePort } from '../database/owner.js';
import { DEFAULT_STANDING_LIMITS, standingUsage } from './soul.js';
import { readMemoryFolderPage } from './folder-page.js';
import { MemoryAcceptError } from './accepted-types.js';
import type { MemoryAcceptedCommit, MemoryAcceptance } from './accepted-types.js';
import {
  branchOfSteps,
  headSteps,
  outputSteps,
  validateCommitSteps,
  head,
  listCurrentFiles,
  run,
} from './accepted-git.js';
import { clipPatch, MEMORY_ANSWER_BYTES_DEFAULT, runCapped } from './answer-budget.js';
import { resolveMemoryPath, toMemoryRelativePath } from './jail.js';

export interface AcceptedRow {
  bot_slug: string;
  sha: string;
  parent_sha: string | null;
  actor_kind: MemoryAcceptedCommit['actorKind'];
  actor_id: string;
  cause_kind: MemoryAcceptedCommit['causeKind'];
  cause_id: string;
  validation_result: string;
  accepted_at: string;
}

export function rowToCommit(row: AcceptedRow): MemoryAcceptedCommit {
  return {
    botSlug: row.bot_slug,
    sha: row.sha,
    parentSha: row.parent_sha,
    actorKind: row.actor_kind,
    actorId: row.actor_id,
    causeKind: row.cause_kind,
    causeId: row.cause_id,
    validationResult: row.validation_result,
    acceptedAt: row.accepted_at,
  };
}

export function createAcceptedLedger({
  database,
  now,
  assertIdle,
  isObserving,
  readRepository,
  registry,
}: {
  database: OperationalDatabaseModulePort;
  now: () => Date;
  assertIdle: (botSlug: string) => void;
  isObserving: (botSlug: string) => boolean;
  readRepository: (botSlug: string) => { root: string; repairing: boolean };
  registry: PersonaBotRegistry;
}) {
  const acceptedHead = (botSlug: string, branch: string): string | null =>
    database.read((db) => {
      const row = db
        .prepare(
          'SELECT head_sha FROM memory_accepted_heads WHERE bot_slug = ? AND branch_name = ?',
        )
        .get(botSlug, branch) as { head_sha: string } | undefined;
      return row?.head_sha ?? null;
    });

  const accept = (
    botSlug: string,
    branch: string,
    commits: Array<{
      sha: string;
      parentSha: string | null;
      actorKind: MemoryAcceptedCommit['actorKind'];
      actorId: string;
      causeKind: MemoryAcceptedCommit['causeKind'];
      causeId: string;
      validationResult: string;
    }>,
    expectedHead: string | null,
  ): MemoryAcceptedCommit[] => {
    if (commits.length === 0) return [];
    const at = now().toISOString();
    return database.transaction(
      (db) => {
        const current = db
          .prepare(
            'SELECT head_sha FROM memory_accepted_heads WHERE bot_slug = ? AND branch_name = ?',
          )
          .get(botSlug, branch) as { head_sha: string } | undefined;
        if ((current?.head_sha ?? null) !== expectedHead) {
          throw new MemoryAcceptError(
            'memory-conflict',
            'Accepted Memory head changed during validation',
          );
        }
        const result: MemoryAcceptedCommit[] = [];
        let previous = expectedHead;
        for (const commit of commits) {
          const inserted = db
            .prepare(`INSERT OR IGNORE INTO memory_accepted_commits (
          bot_slug, sha, parent_sha, actor_kind, actor_id, cause_kind, cause_id,
          validation_result, accepted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
            .run(
              botSlug,
              commit.sha,
              commit.parentSha,
              commit.actorKind,
              commit.actorId,
              commit.causeKind,
              commit.causeId,
              commit.validationResult,
              at,
            );
          if (inserted.changes > 0) {
            result.push({
              botSlug,
              sha: commit.sha,
              parentSha: commit.parentSha,
              actorKind: commit.actorKind,
              actorId: commit.actorId,
              causeKind: commit.causeKind,
              causeId: commit.causeId,
              validationResult: commit.validationResult,
              acceptedAt: at,
            });
          }
          previous = commit.sha;
        }
        db.prepare(`INSERT INTO memory_accepted_heads (bot_slug, branch_name, head_sha, updated_at)
        VALUES (?, ?, ?, ?) ON CONFLICT(bot_slug, branch_name) DO UPDATE SET
          head_sha = excluded.head_sha, updated_at = excluded.updated_at`).run(
          botSlug,
          branch,
          previous,
          at,
        );
        return result;
      },
      ['memory-accepted'],
    );
  };

  function* bootstrapSteps(
    botSlug: string,
    root: string,
    observed?: { branch: string; head: string },
  ): GitSteps<void> {
    const branch = observed?.branch ?? (yield* branchOfSteps(root));
    const sha = observed?.head ?? (yield* headSteps(root));
    if (branch !== 'main' || acceptedHead(botSlug, branch) !== null) return;
    if (
      (yield* outputSteps(root, ['rev-list', '--parents', '-n', '1', sha])).split(' ').length !==
        1 ||
      (yield* outputSteps(root, ['show', '-s', '--format=%s', sha])) !==
        'Initialize memory repository'
    )
      return;
    accept(
      botSlug,
      branch,
      [
        {
          sha,
          parentSha: null,
          actorKind: 'system',
          actorId: 'botharness-bootstrap',
          causeKind: 'repository-init',
          causeId: `bootstrap:${sha}`,
          validationResult: yield* validateCommitSteps(root, sha),
        },
      ],
      null,
    );
  }

  const bootstrap = (
    botSlug: string,
    root: string,
    observed?: { branch: string; head: string },
  ) => {
    assertIdle(botSlug);
    syncGitSteps(bootstrapSteps(botSlug, root, observed));
  };

  const methods: Pick<
    MemoryAcceptance,
    'snapshot' | 'folder' | 'sourceReferences' | 'history' | 'diff'
  > = {
    snapshot(botSlug) {
      const { root, repairing } = readRepository(botSlug);
      const observing = isObserving(botSlug);
      if (!observing) bootstrap(botSlug, root);
      return {
        head: head(root),
        files: listCurrentFiles(root),
        provisional: repairing,
        ...(observing ? { observing: true } : {}),
        standing: standingUsage(
          root,
          registry.get(botSlug)?.standingLimits ?? DEFAULT_STANDING_LIMITS,
        ),
      };
    },
    folder(botSlug, input) {
      const { root, repairing } = readRepository(botSlug);
      const observing = isObserving(botSlug);
      if (!observing) bootstrap(botSlug, root);
      const page = readMemoryFolderPage(root, input);
      return {
        head: head(root),
        provisional: repairing,
        ...(observing ? { observing: true } : {}),
        ...page,
        ...(page.folder === ''
          ? {
              standing: standingUsage(
                root,
                registry.get(botSlug)?.standingLimits ?? DEFAULT_STANDING_LIMITS,
              ),
            }
          : {}),
      };
    },
    sourceReferences(sourceEventIds) {
      if (!sourceEventIds.length) return [];
      if (sourceEventIds.length > 100) throw new Error('Too many source references');
      return database.read((db) =>
        db
          .prepare(`SELECT bot_slug, sha, cause_id FROM memory_accepted_commits
            WHERE cause_kind = 'source-event' AND cause_id IN (${sourceEventIds.map(() => '?').join(',')})
            ORDER BY bot_slug, sha`)
          .all(...sourceEventIds)
          .map((row) => {
            const botSlug = String(row.bot_slug);
            const memoryDir = registry.memoryDirFor(botSlug);
            return {
              sourceEventId: String(row.cause_id),
              botSlug,
              sha: String(row.sha),
              ...(memoryDir ? { memoryDir } : {}),
              available: memoryDir !== undefined && existsSync(memoryDir),
            };
          }),
      );
    },
    history(botSlug, limit = 20) {
      assertIdle(botSlug);
      const { root } = readRepository(botSlug);
      bootstrap(botSlug, root);
      const bounded = Math.max(1, Math.min(limit, 100));
      const rows = database.read(
        (db) =>
          db
            .prepare(`SELECT * FROM memory_accepted_commits WHERE bot_slug = ?
          ORDER BY rowid DESC LIMIT ?`)
            .all(botSlug, bounded) as unknown as AcceptedRow[],
      );
      return rows.map(rowToCommit);
    },
    diff(botSlug, sha, read = {}) {
      assertIdle(botSlug);
      const { root } = readRepository(botSlug);
      const exists = database.read(
        (db) =>
          db
            .prepare(
              'SELECT 1 AS found FROM memory_accepted_commits WHERE bot_slug = ? AND sha = ?',
            )
            .get(botSlug, sha) as { found: number } | undefined,
      );
      if (exists === undefined) {
        throw new MemoryAcceptError('memory-unknown-commit', 'Memory Commit is not accepted');
      }
      const only = read.path === undefined ? undefined : toMemoryRelativePath(read.path);
      if (only !== undefined) resolveMemoryPath(root, only);
      const maxBytes = read.maxBytes ?? MEMORY_ANSWER_BYTES_DEFAULT;
      const patch = runCapped(
        root,
        ['show', '--format=', '--no-ext-diff', sha, ...(only === undefined ? [] : ['--', only])],
        maxBytes,
      );
      const clipped = clipPatch(patch.bytes.toString('utf8'), maxBytes, patch.truncated);
      return {
        sha,
        diff: clipped.diff,
        ...(clipped.truncated ? { truncated: true as const } : {}),
      };
    },
  };

  return { acceptedHead, accept, bootstrap, bootstrapSteps, methods };
}
