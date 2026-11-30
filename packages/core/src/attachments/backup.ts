import type { DatabaseSync } from 'node:sqlite';
import { retainedManagedFiles } from './managed-files.js';
import { attachmentIdentity, isChannelAttachmentRef } from './ref.js';

export function collectAttachmentReferences(db: DatabaseSync, required: Set<string>): Set<string> {
  const rebound = new Map<string, string>();
  for (const row of db
    .prepare(
      'SELECT original_json, target_json FROM attachment_file_bindings WHERE target_json IS NOT NULL',
    )
    .all()) {
    const original: unknown = JSON.parse(String(row.original_json));
    const target: unknown = JSON.parse(String(row.target_json));
    if (isChannelAttachmentRef(original) && isChannelAttachmentRef(target))
      rebound.set(attachmentIdentity(original), attachmentIdentity(target));
  }
  const visit = (value: unknown): void => {
    if (isChannelAttachmentRef(value))
      required.add(rebound.get(attachmentIdentity(value)) ?? attachmentIdentity(value));
    else if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === 'object') Object.values(value).forEach(visit);
  };
  for (const row of db.prepare('SELECT payload_json FROM source_events').all())
    visit(JSON.parse(String(row.payload_json)));
  for (const row of db.prepare('SELECT body FROM messaging_outbox').all())
    visit(JSON.parse(String(row.body)));
  for (const row of db
    .prepare('SELECT target_json FROM attachment_file_bindings WHERE target_json IS NOT NULL')
    .all())
    visit(JSON.parse(String(row.target_json)));
  return retainedManagedFiles(db);
}
