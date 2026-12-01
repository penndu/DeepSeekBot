import { afterEach, expect, it, vi } from 'vitest';
import { attachOperationalModule, mountOperationalDatabase } from '../src/database/owner.js';
import { BOT_HARNESS_SCHEMA_PLAN } from '../src/database/schema-plan.js';
import {
  registerTobAdmission,
  senderAdmission,
  sourceAdmission,
} from '../src/messaging/permissions/index.js';
import type { MessagingInboundEvent } from '../src/messaging/provider.js';
import { createTempRoot } from './helpers.js';

const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const close of cleanup.splice(0)) close();
});

const event = {
  version: 1,
  channel: 'tob',
  botId: 'connection',
  fingerprint: 'a'.repeat(64),
  eventId: '1',
  messageId: 'm1',
  actor: { kind: 'user', id: 'user_original' },
  conversation: { kind: 'group', id: 'ch' },
  mentions: [],
  mentionedAccount: true,
  at: '2026-12-01T00:00:00.000Z',
  reply: { messageId: 'm1', conversationId: 'ch', actorId: 'user_original' },
  replay: { kind: 'provider-redelivery', resumeCursor: false, gapPossible: true },
} as Omit<MessagingInboundEvent, 'text'>;

function database() {
  const owner = mountOperationalDatabase({
    dshHome: createTempRoot('tob-admission-'),
    schemaPlan: BOT_HARNESS_SCHEMA_PLAN,
  });
  cleanup.push(() => owner.close());
  const port = attachOperationalModule(owner, 'messaging');
  port.transaction((db) =>
    db
      .prepare(
        "INSERT INTO source_events (source_event_id, source_kind, bot_slug, body, created_at, payload_json) VALUES ('tob', 'bridge-message', 'ada', 'x', ?, ?)",
      )
      .run(event.at, JSON.stringify({ external: { event } })),
  );
  return () =>
    port.read((db) => ({
      sender: senderAdmission(db, 'ada', event),
      source: sourceAdmission(db, 'ada', 'tob'),
    }));
}

it('refuses every Tob admission until one is registered, then accepts only that one', () => {
  const verdicts = database();
  expect(verdicts()).toEqual({ sender: 'refused', source: 'refused' });

  const admission = vi.fn((_db, _bot, _event, context: boolean) => context);
  registerTobAdmission(admission);
  registerTobAdmission(admission);
  expect(verdicts()).toEqual({ sender: 'context', source: 'context' });
  expect(admission.mock.calls.map((call) => call[3])).toEqual([false, true, false, true]);
  admission.mockReturnValue(true);
  expect(verdicts()).toEqual({ sender: 'wake', source: 'wake' });
  admission.mockReturnValue(false);
  expect(verdicts()).toEqual({ sender: 'refused', source: 'refused' });

  expect(() => registerTobAdmission(() => true)).toThrow('already registered');
  expect(verdicts()).toEqual({ sender: 'refused', source: 'refused' });
});
