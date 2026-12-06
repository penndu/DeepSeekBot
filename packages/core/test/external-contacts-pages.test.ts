import { afterEach, expect, it } from 'vitest';
import type { ExternalContactList } from '@botharness/host-protocol/external-contacts';
import { LIST_PAGE_BYTES } from '../src/kernel/answer-budget.js';
import { cleanup } from './messaging-default-traffic-fixtures.js';
import { contactCommunity } from './relay-contact-fixture.js';

afterEach(cleanup);

const community = contactCommunity;

async function list(
  methods: Awaited<ReturnType<typeof community>>,
  query: Record<string, unknown>,
): Promise<ExternalContactList> {
  const result = await methods.externalContacts(query);
  if (!result.ok) throw new Error(result.error.code);
  return result.value;
}

it('pages a large contact list newest first under the byte budget', async () => {
  const methods = await community(450);
  const seen: string[] = [];
  let cursor: string | undefined;
  let pages = 0;
  do {
    const page = await list(methods, { limit: 200, ...(cursor === undefined ? {} : { cursor }) });
    expect(page.total).toBe(450);
    expect(Buffer.byteLength(JSON.stringify(page))).toBeLessThanOrEqual(LIST_PAGE_BYTES);
    seen.push(...page.contacts.map((contact) => contact.actorId));
    cursor = page.nextCursor;
    pages += 1;
  } while (cursor !== undefined);
  expect(pages).toBe(3);
  expect(new Set(seen).size).toBe(450);
  expect(seen[0]).toBe(String(900_000_000_000_000_449n));
  expect(seen.at(-1)).toBe(String(900_000_000_000_000_000n));
});

it('searches names and platform ids on the Host before paging', async () => {
  const methods = await community(120);
  const named = await list(methods, { search: 'zhang', limit: 10 });
  expect(named.total).toBe(40);
  expect(named.contacts).toHaveLength(10);
  expect(named.contacts.every((contact) => contact.name?.includes('Zhang'))).toBe(true);
  const byId = await list(methods, { search: '900000000000000007', limit: 50 });
  expect(byId.contacts.map((contact) => contact.actorId)).toContain('900000000000000007');
  expect(byId.total).toBe(byId.contacts.length);
});

it('keeps the unpaged answer for older clients and refuses bad cursors', async () => {
  const methods = await community(30);
  const all = await list(methods, {});
  expect(all.contacts).toHaveLength(30);
  expect(all.nextCursor).toBeUndefined();
  const refused = await methods.externalContacts({ limit: 10, cursor: 'nope' });
  expect(refused.ok).toBe(false);
  expect((await methods.externalContacts({ limit: 0 })).ok).toBe(false);
});
