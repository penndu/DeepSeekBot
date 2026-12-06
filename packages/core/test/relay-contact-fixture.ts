import { createBridgeMethods } from '../src/bridge/methods.js';
import { attachOperationalModule } from '../src/database/owner.js';
import { OWNER_HUMAN_CONTEXT as owner } from '../src/humans/context.js';
import { observeContact } from '../src/messaging/contact-identity.js';
import { fixture } from './messaging-default-traffic-fixtures.js';
import type { ListSurfaceFixture } from './relay-list-fixtures.js';

export async function contactCommunity(count: number) {
  const fx = await fixture('discord', [], '123456789012345678');
  const { core } = fx;
  if (!core.registry.get('ada')) core.registry.create({ slug: 'ada', displayName: 'Ada' });
  const database = attachOperationalModule(core.operationalDatabase, 'external-contact-pages');
  const binding = crypto.randomUUID();
  database.transaction((db) => {
    db.prepare(`INSERT INTO messaging_bindings
      (id, bot_slug, provider_id, platform, account_ref, fingerprint, created_at, display_name, contact_workspace_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      binding,
      'ada',
      'dsh-im/discord',
      'discord',
      'discord-1',
      'd'.repeat(64),
      '2026-01-01T00:00:00.000Z',
      'discord-1',
      '123456789012345678',
    );
    for (let index = 0; index < count; index++)
      observeContact(db, binding, 'ada', {
        actor: {
          kind: 'user',
          id: String(900_000_000_000_000_000n + BigInt(index)),
          name: index % 3 === 0 ? `张三 Zhang ${index}` : `Member ${index}`,
        },
        at: new Date(Date.UTC(2026, 10, 1) + index * 60_000).toISOString(),
      });
  });
  return createBridgeMethods(owner, core);
}

export async function contactFixture(size: string): Promise<ListSurfaceFixture> {
  const methods = await contactCommunity(Number(size));
  return {
    answer: (method, args) =>
      method === 'externalContacts'
        ? methods.externalContacts(
            process.env.PROBE_LEGACY_HOST ? {} : ((args['query'] ?? {}) as Record<string, unknown>),
          )
        : { ok: true, value: {} },
  };
}
