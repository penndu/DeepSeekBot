import type { SchemaMigration } from '../schema.js';

export const APPROVAL_REVIEWER_MODELS_MIGRATION: SchemaMigration = {
  id: 'approval-reviewer-models',
  module: 'workspaces',
  description: 'Persist Bot reviewer overrides and audit reviewer model changes',
  migrate(database) {
    database.exec(`
      CREATE TABLE workspace_approval_reviewer_overrides (
        slug TEXT PRIMARY KEY REFERENCES persona_bots(slug) ON DELETE CASCADE,
        model_json TEXT NOT NULL CHECK (json_valid(model_json))
      ) STRICT;
      CREATE TABLE workspace_approval_reviewer_audit (
        seq INTEGER PRIMARY KEY,
        changed_at TEXT NOT NULL,
        human_id TEXT NOT NULL,
        slug TEXT,
        model_json TEXT NOT NULL CHECK (json_valid(model_json))
      ) STRICT;
      CREATE INDEX workspace_approval_reviewer_host ON workspace_approval_reviewer_audit(seq) WHERE slug IS NULL;
    `);
  },
};
