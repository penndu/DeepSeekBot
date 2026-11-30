import type { SchemaMigration } from '../schema.js';

export const CHANNELS_FOREIGN_KEY_INDEXES_MIGRATION: SchemaMigration = {
  id: 'channels-foreign-key-indexes',
  module: 'channels',
  description: 'Index channels foreign-key columns',
  migrate(database) {
    database.exec(`
      CREATE INDEX IF NOT EXISTS channel_output_origins_session_id ON channel_output_origins(session_id);
      CREATE INDEX IF NOT EXISTS channel_records_owner_human_id ON channel_records(owner_human_id);
      CREATE INDEX IF NOT EXISTS genui_private_views_channel_id ON genui_private_views(channel_id);
      CREATE INDEX IF NOT EXISTS genui_private_views_message_id ON genui_private_views(message_id);
    `);
  },
};

export const CONNECTORS_FOREIGN_KEY_INDEXES_MIGRATION: SchemaMigration = {
  id: 'connectors-foreign-key-indexes',
  module: 'connectors',
  description: 'Index connectors foreign-key columns',
  migrate(database) {
    database.exec(`
      CREATE INDEX IF NOT EXISTS connector_grants_account_id ON connector_grants(account_id);
    `);
  },
};

export const HUMANS_FOREIGN_KEY_INDEXES_MIGRATION: SchemaMigration = {
  id: 'humans-foreign-key-indexes',
  module: 'humans',
  description: 'Index humans foreign-key columns',
  migrate(database) {
    database.exec(`
      CREATE INDEX IF NOT EXISTS human_attention_decisions_source_event_id ON human_attention_decisions(source_event_id);
    `);
  },
};

export const MEMORY_FOREIGN_KEY_INDEXES_MIGRATION: SchemaMigration = {
  id: 'memory-foreign-key-indexes',
  module: 'memory',
  description: 'Index memory foreign-key columns',
  migrate(database) {
    database.exec(`
      CREATE INDEX IF NOT EXISTS memory_accepted_heads_head_sha ON memory_accepted_heads(head_sha);
    `);
  },
};

export const MESSAGING_FOREIGN_KEY_INDEXES_MIGRATION: SchemaMigration = {
  id: 'messaging-foreign-key-indexes',
  module: 'messaging',
  description: 'Index messaging foreign-key columns',
  migrate(database) {
    database.exec(`
      CREATE INDEX IF NOT EXISTS messaging_outbox_grant_id ON messaging_outbox(grant_id);
      CREATE INDEX IF NOT EXISTS messaging_source_paths_channel_id ON messaging_source_paths(channel_id);
      CREATE INDEX IF NOT EXISTS messaging_source_paths_grant_id ON messaging_source_paths(grant_id);
    `);
  },
};

export const SESSIONS_FOREIGN_KEY_INDEXES_MIGRATION: SchemaMigration = {
  id: 'sessions-foreign-key-indexes',
  module: 'sessions',
  description: 'Index sessions foreign-key columns',
  migrate(database) {
    database.exec(`
      CREATE INDEX IF NOT EXISTS assignments_grant_id ON assignments(grant_id);
      CREATE INDEX IF NOT EXISTS assignments_source_event_id ON assignments(source_event_id);
      CREATE INDEX IF NOT EXISTS request_assignments_session_id ON request_assignments(session_id);
    `);
  },
};

export const TEAM_FOREIGN_KEY_INDEXES_MIGRATION: SchemaMigration = {
  id: 'team-foreign-key-indexes',
  module: 'team',
  description: 'Index team foreign-key columns',
  migrate(database) {
    database.exec(`
      CREATE INDEX IF NOT EXISTS channel_admins_human_id ON channel_admins(human_id);
      CREATE INDEX IF NOT EXISTS team_settings_owner_human_id ON team_settings(owner_human_id);
    `);
  },
};
