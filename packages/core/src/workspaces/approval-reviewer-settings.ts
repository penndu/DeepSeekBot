import type { PrivateAudit } from '../team/audit.js';
import type { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { WireBotApprovalReviewerOverride } from '@botharness/host-protocol/approval-reviewer-wire';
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
  storage?: {
    database: OperationalDatabaseModulePort;
    audit: PrivateAudit;
    onLegacyWriteError?: () => void;
  },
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
  if (!storage) return legacy;
  const { database, audit, onLegacyWriteError } = storage;
  const upsertHost = `INSERT INTO workspace_approval_reviewer_host (singleton, model_json)
    VALUES (1, ?) ON CONFLICT(singleton) DO UPDATE SET model_json = excluded.model_json`;
  const row = (db: DatabaseSync) =>
    db.prepare('SELECT model_json FROM workspace_approval_reviewer_host WHERE singleton = 1').get();
  return {
    model() {
      const stored = database.read(row);
      const model =
        stored ??
        database.transaction(
          (db) => {
            const current = row(db);
            if (current) return current;
            const model_json = JSON.stringify(legacy.model());
            db.prepare(upsertHost).run(model_json);
            return { model_json };
          },
          ['approvals'],
        );
      const value: unknown = JSON.parse(String(model.model_json));
      if (typeof value === 'object' && value !== null && 'kind' in value) {
        if (value.kind === 'bot') return { kind: 'bot' };
        if (value.kind === 'model' && 'route' in value && isModelRoute(value.route))
          return { kind: 'model', route: value.route };
      }
      return { kind: 'invalid' };
    },
    setModel(route, humanId = OWNER_HUMAN_CONTEXT.humanId) {
      database.transaction(
        (db) => {
          db.prepare(upsertHost).run(
            JSON.stringify(route ? { kind: 'model', route } : { kind: 'bot' }),
          );
          audit.recordSetting(db, humanId, {
            id: 'approval-reviewer-model',
            name: 'Host approval reviewer model',
            ownerHumanIds: [],
            reason: JSON.stringify({ model: route ?? null }),
          });
        },
        ['approvals', 'private-audit'],
      );
      try {
        legacy.setModel(route);
      } catch {
        onLegacyWriteError?.();
      }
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
          auditBotReviewer(audit, db, humanId, slug, value);
        },
        ['approvals', 'private-audit'],
      );
    },
  };
}

function auditBotReviewer(
  audit: PrivateAudit,
  db: DatabaseSync,
  humanId: string,
  slug: string,
  value: WireBotApprovalReviewerOverride,
  now?: number,
): void {
  const bot = db.prepare('SELECT owner_human_id FROM persona_bots WHERE slug = ?').get(slug);
  const owner = bot?.['owner_human_id'];
  audit.recordSetting(
    db,
    humanId,
    {
      id: slug,
      name: 'Bot approval reviewer model',
      ownerHumanIds: typeof owner === 'string' ? [owner] : [],
      reason: JSON.stringify({ model: value }),
    },
    now,
  );
}

export function resetTransferredReviewerOverrides(
  db: DatabaseSync,
  audit: PrivateAudit,
  transferredBots: string,
  humanId: string,
  now: number,
): void {
  const removed = db
    .prepare(`DELETE FROM workspace_approval_reviewer_overrides
    WHERE slug IN (SELECT value FROM json_each(?)) RETURNING slug`)
    .all(transferredBots);
  for (const bot of removed) auditBotReviewer(audit, db, humanId, String(bot['slug']), null, now);
}
