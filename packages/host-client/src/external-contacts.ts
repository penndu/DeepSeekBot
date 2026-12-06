import type {
  ExternalContact,
  ExternalContactBlockChange,
  ExternalContactBot,
  ExternalContactListQuery,
} from '@botharness/host-protocol/external-contacts';
import { olderHostArgs } from './client-errors';
import { answer, answerRecord, record, strings, text, type HostCall } from './host-answer';

function isContactBot(value: unknown): value is ExternalContactBot {
  const row = record(value);
  return (
    !!row &&
    text(row['slug']) &&
    ['paired', 'blocked', 'requested', 'unpaired'].some((status) => status === row['status']) &&
    strings(row['roleIds']) &&
    typeof row['canSpeak'] === 'boolean' &&
    typeof row['personBlocked'] === 'boolean' &&
    typeof row['hasLegacyBlock'] === 'boolean'
  );
}

function isContact(value: unknown): value is ExternalContact {
  const row = record(value);
  return (
    !!row &&
    text(row['id']) &&
    text(row['platform']) &&
    text(row['actorId']) &&
    (row['workspaceId'] === null || text(row['workspaceId'])) &&
    (row['name'] === null || text(row['name'])) &&
    strings(row['accessibleBotSlugs']) &&
    Array.isArray(row['bots']) &&
    row['bots'].every(isContactBot)
  );
}

export const EXTERNAL_CONTACT_PAGE = 100;

export interface ExternalContactPage {
  contacts: ExternalContact[];
  total: number;
  nextCursor?: string;
}

function searched(contacts: ExternalContact[], search: string | undefined): ExternalContact[] {
  const needle = (search ?? '').trim().toLocaleLowerCase();
  return needle === ''
    ? contacts
    : contacts.filter(
        (contact) =>
          contact.actorId.toLocaleLowerCase().includes(needle) ||
          (contact.name ?? '').toLocaleLowerCase().includes(needle),
      );
}

export async function readExternalContacts(
  host: HostCall,
  query: ExternalContactListQuery = {},
): Promise<ExternalContactPage> {
  const method = 'externalContacts';
  const { search, limit, cursor, ...unpaged } = query;
  const paged = search !== undefined || limit !== undefined || cursor !== undefined;
  let legacy = false;
  const raw = await host.call(method, { query }).catch((error: unknown) => {
    const predatesPaging =
      olderHostArgs(error) ||
      (error instanceof Error && (error as Error & { code?: unknown }).code === 'invalid-input');
    if (!paged || cursor !== undefined || !predatesPaging) throw error;
    legacy = true;
    return host.call(method, { query: unpaged });
  });
  const result = answerRecord(raw, method);
  const listed = answer(
    result['contacts'],
    (value): value is ExternalContact[] => Array.isArray(value) && value.every(isContact),
    method,
  );
  const contacts = legacy ? searched(listed, search) : listed;
  const total = result['total'];
  const next = result['nextCursor'];
  return {
    contacts,
    total: typeof total === 'number' && Number.isSafeInteger(total) ? total : contacts.length,
    ...(typeof next === 'string' && next !== '' ? { nextCursor: next } : {}),
  };
}

export async function readAllExternalContacts(
  host: HostCall,
  query: Omit<ExternalContactListQuery, 'limit' | 'cursor'> = {},
): Promise<ExternalContact[]> {
  const contacts: ExternalContact[] = [];
  let cursor: string | undefined;
  do {
    const page = await readExternalContacts(host, {
      ...query,
      limit: EXTERNAL_CONTACT_PAGE,
      ...(cursor === undefined ? {} : { cursor }),
    });
    contacts.push(...page.contacts);
    cursor = page.nextCursor !== cursor ? page.nextCursor : undefined;
  } while (cursor !== undefined);
  return contacts;
}

export async function setExternalContactBlock(host: HostCall, input: ExternalContactBlockChange) {
  const method = 'externalContactBlock';
  const result = answerRecord(await host.call(method, { input }), method);
  const blocked = answer(
    result['blocked'],
    (value): value is boolean => typeof value === 'boolean',
    method,
  );
  return { blocked };
}
