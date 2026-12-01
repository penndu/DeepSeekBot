import type { SchemaMigration } from '../schema.js';

export const APPROVAL_REVIEWER_MODELS_MIGRATION: SchemaMigration = {
  id: 'approval-reviewer-models',
  module: 'workspaces',
  description: 'Persist the Host reviewer setting and Bot reviewer overrides',
  migrate(database) {
    database.exec(`
      CREATE TABLE workspace_approval_reviewer_overrides (
        slug TEXT PRIMARY KEY REFERENCES persona_bots(slug) ON DELETE CASCADE,
        model_json TEXT NOT NULL CHECK (json_valid(model_json))
      ) STRICT;
      CREATE TABLE workspace_approval_reviewer_host (
        singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
        model_json TEXT NOT NULL CHECK (json_valid(model_json))
      ) STRICT;
    `);
  },
};
