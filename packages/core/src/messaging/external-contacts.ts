import type { DatabaseSync } from 'node:sqlite';
import type {
  ExternalContact,
  ExternalContactBlockChange,
  ExternalContactBot,
  ExternalContactList,
  ExternalContactListQuery,
} from '@botharness/host-protocol/external-contacts';
import { contactId, hasGlobalContactIds, personBlocked } from './contact-identity.js';
import { readMessagingIdentity } from './identity.js';
import {
  approvedConversationPairing,
  externalContactRoles,
  ownerActor,
  senderBlocked,
  externalContactAccess,
} from './permissions/index.js';
import { MessagingError } from './provider.js';
import { decodePageCursor, encodePageCursor, takeWithinBytes } from '../kernel/answer-budget.js';

type Observation = {
  binding_id: string;
  bot_slug: string;
  actor_id: string;
  name: string | null;
  seen: string;
  pending: number;
};

type KnownContact = {
  contact: ExternalContact;
  observations: Observation[];
  seen: string;
  names: Set<string>;
};

function knownContacts(db: DatabaseSync, slugs: string[], now: string) {
  const rows = db
    .prepare(`
    WITH selected AS (SELECT value AS slug FROM json_each(?)),
    contacts AS (
      SELECT binding_id, bot_slug, actor_id, name, last_seen_at AS seen, 0 AS pending
      FROM messaging_contact_observations WHERE bot_slug IN (SELECT slug FROM selected)
      UNION ALL
      SELECT binding_id, bot_slug, actor_id, json_extract(body, '$.actorName'),
             COALESCE(json_extract(body, '$.updatedAt'), json_extract(body, '$.createdAt'), ''),
             status = 'pending' AND json_extract(body, '$.expiresAt') > ?
      FROM messaging_pairings WHERE bot_slug IN (SELECT slug FROM selected)
    )
    SELECT binding_id, bot_slug, actor_id, name, COALESCE(seen, '') AS seen, pending
    FROM contacts ORDER BY seen DESC, binding_id, actor_id
  `)
    .all(JSON.stringify(slugs), now) as Observation[];
  const identities = new Map<string, ReturnType<typeof readMessagingIdentity>>();
  const groups = new Map<string, KnownContact>();
  for (const row of rows) {
    const identity = identities.get(row.binding_id) ?? readMessagingIdentity(db, row.binding_id);
    identities.set(row.binding_id, identity);
    const id = contactId(identity, row.actor_id);
    const group = groups.get(id);
    if (group) {
      group.observations.push(row);
      group.contact.name ??= row.name;
      if (row.name !== null) group.names.add(row.name);
      continue;
    }
    groups.set(id, {
      contact: {
        id,
        platform: identity.platform,
        workspaceId: hasGlobalContactIds(identity.platform)
          ? null
          : (identity.contactWorkspaceId ?? null),
        actorId: row.actor_id,
        name: row.name,
        bots: [],
        accessibleBotSlugs: [],
      },
      observations: [row],
      seen: row.seen,
      names: new Set(row.name === null ? [] : [row.name]),
    });
  }
  return groups;
}

function contactBindings(db: DatabaseSync, slugs: string[], contact: ExternalContact) {
  const rows = db
    .prepare(`SELECT id FROM messaging_bindings
    WHERE bot_slug IN (SELECT value FROM json_each(?)) AND platform = ? AND revoked_at IS NULL
      AND (? OR contact_workspace_id IS ?) ORDER BY id`)
    .all(
      JSON.stringify(slugs),
      contact.platform,
      Number(hasGlobalContactIds(contact.platform)),
      contact.workspaceId,
    );
  return rows
    .map((row) => readMessagingIdentity(db, String(row.id)))
    .filter((binding) => contactId(binding, contact.actorId) === contact.id);
}

function describeContact(
  db: DatabaseSync,
  slugs: string[],
  managedSlugs: string[],
  { contact, observations }: KnownContact,
): ExternalContact {
  const byBot = new Map<
    string,
    Array<{
      binding: ReturnType<typeof readMessagingIdentity>;
      access: ReturnType<typeof externalContactAccess>;
    }>
  >();
  const accessible = new Set<string>();
  for (const binding of contactBindings(db, managedSlugs, contact)) {
    const slug = binding.botSlug;
    const access = externalContactAccess(db, slug, binding.id, contact.actorId);
    const apps = byBot.get(slug) ?? [];
    apps.push({ binding, access });
    byBot.set(slug, apps);
    if (access.canSpeak) accessible.add(slug);
  }
  contact.accessibleBotSlugs = [...accessible].sort();
  for (const slug of slugs) {
    const local = observations.filter((row) => row.bot_slug === slug);
    if (!local.length) continue;
    const apps = byBot.get(slug) ?? [];
    const blocked = personBlocked(db, slug, contact.id);
    const paired = apps.some(({ access }) => access.status === 'paired');
    const hasLegacyBlock = apps.some(({ binding }) =>
      senderBlocked(db, slug, {
        fingerprint: binding.fingerprint,
        actor: { kind: 'user', id: contact.actorId },
      }),
    );
    const status: ExternalContactBot['status'] =
      blocked || hasLegacyBlock
        ? 'blocked'
        : paired
          ? 'paired'
          : local.some(
                (row) => row.pending && apps.some(({ binding }) => binding.id === row.binding_id),
              )
            ? 'requested'
            : 'unpaired';
    contact.bots.push({
      slug,
      status,
      personBlocked: blocked,
      hasLegacyBlock,
      roleIds: [
        ...new Set(
          apps.flatMap(({ binding, access }) =>
            access.status !== 'blocked'
              ? access.roleIds
              : externalContactRoles(
                  db,
                  binding,
                  contact.actorId,
                  approvedConversationPairing(db, slug, binding.id, contact.actorId),
                ).map(({ role }) => role.id),
          ),
        ),
      ],
      canSpeak: accessible.has(slug),
    });
  }
  return contact;
}

function matchesSearch({ contact, names }: KnownContact, needle: string): boolean {
  return (
    needle === '' ||
    contact.actorId.toLocaleLowerCase().includes(needle) ||
    [...names].some((name) => name.toLocaleLowerCase().includes(needle))
  );
}

function newerFirst(left: KnownContact, right: KnownContact): number {
  if (left.seen !== right.seen) return left.seen < right.seen ? 1 : -1;
  return left.contact.id < right.contact.id ? -1 : left.contact.id > right.contact.id ? 1 : 0;
}

export const EXTERNAL_CONTACT_PAGE_DEFAULT = 100;

export function listExternalContacts(
  db: DatabaseSync,
  slugs: string[],
  managedSlugs: string[],
  query: Omit<ExternalContactListQuery, 'botSlugs'>,
  now: string,
): ExternalContactList {
  const filter = query.status;
  const everyStatus = !filter || filter === 'all';
  const needle = (query.search ?? '').trim().toLocaleLowerCase();
  const known = [...knownContacts(db, slugs, now).values()]
    .filter((group) => matchesSearch(group, needle))
    .sort(newerFirst);
  const paged = query.limit !== undefined || query.cursor !== undefined;
  const describe = (group: KnownContact) => describeContact(db, slugs, managedSlugs, group);
  const wanted = (contact: ExternalContact) =>
    everyStatus || contact.bots.some((bot) => bot.status === filter);
  if (!paged) return { contacts: known.map(describe).filter(wanted) };
  const after = query.cursor === undefined ? undefined : decodePageCursor(query.cursor, 2);
  if (query.cursor !== undefined && after === undefined) throw new MessagingError('invalid-cursor');
  const isAfter = (group: KnownContact) =>
    after === undefined ||
    group.seen < after[0]! ||
    (group.seen === after[0] && group.contact.id > after[1]!);
  const limit = query.limit ?? EXTERNAL_CONTACT_PAGE_DEFAULT;
  let total: number;
  let rows: Iterable<{ group: KnownContact; contact: ExternalContact }>;
  if (everyStatus) {
    total = known.length;
    rows = (function* () {
      for (const group of known) if (isAfter(group)) yield { group, contact: describe(group) };
    })();
  } else {
    const matching = known
      .map((group) => ({ group, contact: describe(group) }))
      .filter(({ contact }) => wanted(contact));
    total = matching.length;
    rows = matching.filter(({ group }) => isAfter(group));
  }
  const page = takeWithinBytes(rows, limit);
  const last = page.rows.at(-1)?.group;
  return {
    contacts: page.rows.map(({ contact }) => contact),
    total,
    ...(page.more && last !== undefined
      ? { nextCursor: encodePageCursor([last.seen, last.contact.id]) }
      : {}),
  };
}

export function changeExternalContactBlock(
  db: DatabaseSync,
  input: ExternalContactBlockChange,
  now: string,
): { blocked: boolean } {
  const { slug, contactId: id, blocked } = input;
  const group = knownContacts(db, [slug], now).get(id);
  if (!group) throw new MessagingError('contact-not-found');
  if (blocked) {
    if (
      contactBindings(db, [slug], group.contact).some((binding) =>
        ownerActor(db, slug, binding.fingerprint, group.contact.actorId),
      )
    )
      throw new MessagingError('sender-block-owner');
    db.prepare(`INSERT OR IGNORE INTO messaging_person_blocks
      (contact_id, bot_slug, scope_kind, blocked_at) VALUES (?, ?, 'bot', ?)`).run(id, slug, now);
  } else {
    db.prepare(`DELETE FROM messaging_person_blocks
      WHERE contact_id = ? AND bot_slug = ? AND scope_kind = 'bot' AND scope_id = ''`).run(
      id,
      slug,
    );
  }
  return { blocked };
}
