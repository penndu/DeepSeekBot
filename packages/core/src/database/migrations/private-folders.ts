import type { SchemaMigration } from '../schema.js';

export const PRIVATE_FOLDERS_MIGRATION: SchemaMigration = {
  id: 'host-private-folders',
  module: 'workspaces',
  description: 'Record Host Owner private folders',
  migrate(database) {
    database.exec(`CREATE TABLE workspace_private_folders (
      real_path TEXT PRIMARY KEY,
      display_path TEXT NOT NULL
    ) STRICT`);
  },
};
