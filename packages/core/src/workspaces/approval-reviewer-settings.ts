import type { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { WireBotApprovalReviewerOverride } from '@botharness/host-protocol/wire';
import type { OperationalDatabaseModulePort } from '../database/owner.js';
import { OWNER_HUMAN_CONTEXT } from '../humans/context.js';
import { atomicWriteFile } from '../fs/atomic-write.js';
import { isModelRoute, type ModelRoute } from '../models/presets.js';

export const APPROVAL_REVIEWER_SETTINGS_FILE = 'approval-reviewer.json';

export type ApprovalReviewerModelSetting =
  | { kind: 'bot' }
  | { kind: 'model'; route: ModelRoute }
  | { kind: 'invalid' };

export interface ApprovalReviewerSettings {
  model(): ApprovalReviewerModelSetting;
  setModel(route: ModelRoute | undefined, humanId?: string): void;
  override?(slug: string): WireBotApprovalReviewerOverride;
  setOverride?(slug: string, value: WireBotApprovalReviewerOverride, humanId: string): void;
}

function routeOf(route: ModelRoute): ModelRoute {
  return {
    provider: route.provider,
    model: route.model,
    ...(route.reasoningEffort === undefined ? {} : { reasoningEffort: route.reasoningEffort }),
  };
}

export function createApprovalReviewerSettings(
  dir: string,
  database?: OperationalDatabaseModulePort,
): ApprovalReviewerSettings {
  const file = join(dir, APPROVAL_REVIEWER_SETTINGS_FILE);
  const legacy: ApprovalReviewerSettings = {
    model() {
      let parsed: unknown;
      try {
        parsed = JSON.parse(readFileSync(file, 'utf8'));
      } catch (error) {
        return (error as NodeJS.ErrnoException).code === 'ENOENT'
          ? { kind: 'bot' }
          : { kind: 'invalid' };
      }
      if (typeof parsed !== 'object' || parsed === null) return { kind: 'invalid' };
      const model = (parsed as { model?: unknown }).model;
      if (model === undefined || model === null) return { kind: 'bot' };
      return isModelRoute(model) ? { kind: 'model', route: routeOf(model) } : { kind: 'invalid' };
    },
    setModel(route) {
      mkdirSync(dir, { recursive: true });
      atomicWriteFile(
        file,
        JSON.stringify({ model: route === undefined ? null : routeOf(route) }, null, 2) + '\n',
      );
    },
  };
  if (database === undefined) return legacy;
  const audit = (slug: string | null, value: WireBotApprovalReviewerOverride, humanId: string) =>
    [new Date().toISOString(), humanId, slug, JSON.stringify(value)] as const;
  const insertAudit = `INSERT INTO workspace_approval_reviewer_audit
    (changed_at, human_id, slug, model_json) VALUES (?, ?, ?, ?)`;
  return {
    model() {
      const row = database.read((db) =>
        db
          .prepare(`SELECT model_json FROM workspace_approval_reviewer_audit
          WHERE slug IS NULL ORDER BY seq DESC LIMIT 1`)
          .get(),
      );
      if (row === undefined) return legacy.model();
      const value: unknown = JSON.parse(String(row['model_json']));
      if (value === null) return { kind: 'bot' };
      return isModelRoute(value) ? { kind: 'model', route: value } : { kind: 'invalid' };
    },
    setModel(route, humanId = OWNER_HUMAN_CONTEXT.humanId) {
      database.transaction(
        (db) => {
          db.prepare(insertAudit).run(...audit(null, route ?? null, humanId));
        },
        ['approvals'],
      );
    },
    override(slug) {
      const row = database.read((db) =>
        db
          .prepare('SELECT model_json FROM workspace_approval_reviewer_overrides WHERE slug = ?')
          .get(slug),
      );
      if (row === undefined) return null;
      const value: unknown = JSON.parse(String(row['model_json']));
      return value === 'bot' || isModelRoute(value) ? value : null;
    },
    setOverride(slug, value, humanId) {
      database.transaction(
        (db) => {
          if (value === null)
            db.prepare('DELETE FROM workspace_approval_reviewer_overrides WHERE slug = ?').run(
              slug,
            );
          else
            db.prepare(`INSERT INTO workspace_approval_reviewer_overrides (slug, model_json) VALUES (?, ?)
            ON CONFLICT(slug) DO UPDATE SET model_json = excluded.model_json`).run(
              slug,
              JSON.stringify(value),
            );
          db.prepare(insertAudit).run(...audit(slug, value, humanId));
        },
        ['approvals'],
      );
    },
  };
}

export function resetTransferredReviewerOverrides(
  db: DatabaseSync,
  transferredBots: string,
  humanId: string,
  now: number,
): void {
  db.prepare(`INSERT INTO workspace_approval_reviewer_audit (changed_at, human_id, slug, model_json)
    SELECT ?, ?, slug, 'null' FROM workspace_approval_reviewer_overrides
    WHERE slug IN (SELECT value FROM json_each(?))`).run(
    new Date(now).toISOString(),
    humanId,
    transferredBots,
  );
  db.prepare(`DELETE FROM workspace_approval_reviewer_overrides
    WHERE slug IN (SELECT value FROM json_each(?))`).run(transferredBots);
}
