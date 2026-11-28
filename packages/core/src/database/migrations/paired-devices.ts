import type { SchemaMigration } from '../schema.js';

export const DEVICE_FEED_READ_MIGRATION: SchemaMigration = {
  id: 'device-feed-read',
  module: 'paired-devices',
  description: 'Retain the paired client acknowledgement of its first Host Feed read',
  migrate(database) {
    database.exec('ALTER TABLE paired_devices ADD COLUMN feed_read_at TEXT');
  },
};

export const DEVICE_RELAY_CAPABILITY_MIGRATION: SchemaMigration = {
  id: 'device-relay-capability',
  module: 'devices',
  description: 'Remember Docker relay pairing routes and authenticated v3 support',
  migrate(database) {
    database.exec(`
      ALTER TABLE paired_devices ADD COLUMN relay_origin TEXT;
      ALTER TABLE paired_devices ADD COLUMN relay_v3 INTEGER NOT NULL DEFAULT 0;
    `);
  },
};
