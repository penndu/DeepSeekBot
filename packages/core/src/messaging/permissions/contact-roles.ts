import type { HostExternalRole } from '@botharness/host-protocol/external-roles';
import type { DatabaseSync } from 'node:sqlite';
import { readMessagingIdentity, type MessagingIdentity } from '../identity.js';
import type { PairingRequest } from '../pairing.js';
import { platformPeople } from './people.js';
import { contactId, hasGlobalContactIds } from '../contact-identity.js';
import { coversBot } from '../../team-policy/external-contact.js';
import { readExternalRoleForBot } from './roles.js';

type ContactEvent = { at: string; messageId: string; bindingId: string };

type ContactRole = { pairing: PairingRequest; role: HostExternalRole };

export function externalContactRoles(
  db: DatabaseSync,
  target: MessagingIdentity,
  actorId: string,
  local: PairingRequest | undefined,
  event?: ContactEvent,
): ContactRole[] {
  if (!target.enabled || target.revokedAt || !platformPeople(target.platform)?.roles) return [];
  const localRole = readExternalRoleForBot(db, target.botSlug, local?.roleId);
  const roles =
    local && localRole && (!event || contactRoleAppliesToEvent(local, event))
      ? [{ pairing: local, role: localRole }]
      : [];
  const global = hasGlobalContactIds(target.platform);
  if (!global && (target.platform !== 'slack' || !target.contactWorkspaceId)) return roles;
  const rows = db
    .prepare(`SELECT p.body, p.bot_slug FROM messaging_pairings p
    JOIN messaging_bindings b ON b.id = p.binding_id AND b.bot_slug = p.bot_slug
    WHERE p.actor_id = ? AND p.purpose = 'conversation' AND p.status = 'approved'
      AND (json_extract(p.body, '$.chatScope') = 'role'
        OR (b.platform = 'slack' AND b.bot_slug <> ?
          AND json_type(p.body, '$.chatScope') IS NULL))
      AND b.platform = ? AND b.id <> ? AND b.revoked_at IS NULL
      AND (? OR (b.provider_id = ? AND b.contact_workspace_id = ?))
    ORDER BY p.rowid`)
    .all(
      actorId,
      target.botSlug,
      target.platform,
      target.id,
      Number(global),
      target.providerId,
      target.contactWorkspaceId ?? null,
    ) as { body: string; bot_slug: string }[];
  const targetContact = contactId(target, actorId);
  const seen = new Set(roles.map(({ role }) => role.id));
  for (const row of rows) {
    const pairing = JSON.parse(row.body) as PairingRequest;
    const role = readExternalRoleForBot(db, target.botSlug, pairing.roleId);
    const source = readMessagingIdentity(db, pairing.bindingId);
    if (
      !role ||
      !coversBot(role.botScope, row.bot_slug) ||
      (event && !contactRoleAppliesToEvent(pairing, event)) ||
      seen.has(role.id) ||
      !source.enabled ||
      contactId(source, actorId) !== targetContact
    )
      continue;
    seen.add(role.id);
    roles.push({ pairing, role });
  }
  return roles;
}

export function approvedConversationPairing(
  db: DatabaseSync,
  botSlug: string,
  bindingId: string,
  actorId: string,
): PairingRequest | undefined {
  const row = db
    .prepare(`SELECT body FROM messaging_pairings
    WHERE bot_slug = ? AND binding_id = ? AND actor_id = ? AND purpose = 'conversation' AND status = 'approved'`)
    .get(botSlug, bindingId, actorId) as { body: string } | undefined;
  return row ? (JSON.parse(row.body) as PairingRequest) : undefined;
}

function contactRoleAppliesToEvent(pairing: PairingRequest, event: ContactEvent): boolean {
  return (
    !!pairing.reviewedAt &&
    Date.parse(event.at) >= Date.parse(pairing.reviewedAt) &&
    (pairing.bindingId !== event.bindingId || !pairing.messageIds?.includes(event.messageId))
  );
}
