import { readFileSync } from 'node:fs';

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { CONNECTOR_CATALOG } from '../src/connectors/catalog.js';
import { COMPOSIO_READS } from '../src/connectors/composio-reads.js';
import {
  composioCallAccounts,
  composioWriteInput,
  connectorToolDenial,
  readOnlyTool,
} from '../src/connectors/policy.js';

const BATCH = 'mcp__composio__COMPOSIO_MULTI_EXECUTE_TOOL';
const WRITES = readFileSync(
  new URL('fixtures/composio/catalogue-writes.txt', import.meta.url),
  'utf8',
)
  .split('\n')
  .filter(Boolean);

const serviceOf = (slug: string) => slug.slice(0, slug.indexOf('_')).toLowerCase();

function classify(slug: string, service = serviceOf(slug)) {
  const batch = { tools: [{ tool_slug: slug, arguments: {} }] };
  const read = { [service]: 'read' as const };
  const write = { [service]: 'write' as const };
  const account = { accountId: 'a', service, label: 'Work', externalId: 'ca_a' };
  const throws = (run: () => unknown) => {
    try {
      run();
      return false;
    } catch {
      return true;
    }
  };
  return {
    batchRefused: connectorToolDenial(BATCH, batch, read) !== undefined,
    directRefused: connectorToolDenial(`mcp__composio__${slug}`, {}, read) !== undefined,
    accountRefused: throws(() =>
      composioCallAccounts(BATCH, batch, [{ ...account, access: 'read' }]),
    ),
    batchCard: composioWriteInput(BATCH, batch, write) !== undefined,
    directCard: composioWriteInput(`mcp__composio__${slug}`, {}, write) !== undefined,
    writable: connectorToolDenial(BATCH, batch, write) === undefined,
  };
}

const WRITE = {
  batchRefused: true,
  directRefused: true,
  accountRefused: true,
  batchCard: true,
  directCard: true,
  writable: true,
};
const READ = {
  batchRefused: false,
  directRefused: false,
  accountRefused: false,
  batchCard: false,
  directCard: false,
  writable: true,
};

const COMMON_READS: Readonly<Record<string, readonly string[]>> = {
  gmail: ['FETCH_EMAILS', 'FETCH_MESSAGE_BY_THREAD_ID', 'GET_ATTACHMENT', 'LIST_THREADS'],
  googlecalendar: ['EVENTS_LIST', 'FIND_EVENT', 'FIND_FREE_SLOTS', 'LIST_CALENDARS'],
  googledrive: ['DOWNLOAD_FILE', 'FIND_FILE', 'GET_FILE_METADATA', 'LIST_PERMISSIONS'],
  googledocs: ['GET_DOCUMENT_BY_ID', 'GET_DOCUMENT_PLAINTEXT', 'SEARCH_DOCUMENTS'],
  googlesheets: ['GET_SHEET_NAMES', 'LOOKUP_SPREADSHEET_ROW', 'SEARCH_SPREADSHEETS', 'VALUES_GET'],
  outlook: ['GET_MESSAGE', 'LIST_EVENTS', 'LIST_MESSAGES', 'SEARCH_MESSAGES'],
  notion: ['FETCH_DATA', 'QUERY_DATABASE', 'RETRIEVE_PAGE', 'SEARCH_NOTION_PAGE'],
  slack: ['FETCH_CONVERSATION_HISTORY', 'FIND_CHANNELS', 'LIST_ALL_USERS', 'SEARCH_MESSAGES'],
  github: ['GET_A_PULL_REQUEST', 'LIST_COMMITS', 'LIST_REPOSITORY_ISSUES', 'SEARCH_CODE'],
  linear: ['GET_LINEAR_ISSUE', 'LIST_LINEAR_ISSUES', 'LIST_LINEAR_TEAMS', 'SEARCH_ISSUES'],
  jira: ['GET_ALL_PROJECTS', 'GET_ISSUE', 'LIST_BOARDS', 'SEARCH_ISSUES'],
  asana: ['GET_A_TASK', 'GET_TASKS_FROM_A_PROJECT', 'SEARCH_TASKS_IN_WORKSPACE'],
  trello: ['GET_BOARDS_BY_ID_BOARD', 'GET_LISTS_CARDS_BY_ID_LIST', 'GET_SEARCH'],
  airtable: ['GET_BASE_SCHEMA', 'GET_RECORD', 'LIST_BASES', 'LIST_RECORDS'],
  dropbox: ['GET_METADATA', 'LIST_FILES_IN_FOLDER', 'READ_FILE', 'SEARCH_FILE_OR_FOLDER'],
  figma: ['GET_COMMENTS_IN_A_FILE', 'GET_FILE_JSON', 'GET_FILE_NODES'],
  hubspot: ['GET_COMPANY', 'GET_DEAL', 'LIST_CONTACTS', 'SEARCH_CONTACTS_BY_CRITERIA'],
  discord: ['GET_MY_USER', 'GET_USER', 'LIST_MY_GUILDS'],
  twitter: ['GET_USER_POSTS', 'RECENT_SEARCH', 'USER_LOOKUP_ME'],
  reddit: ['LIST_SUBREDDIT_COMMENTS', 'RETRIEVE_SPECIFIC_COMMENT', 'SEARCH_ACROSS_SUBREDDITS'],
};

describe('Composio read classification', () => {
  it.each([
    'GOOGLESHEETS_FIND_REPLACE',
    'TWITTER_FOLLOW_LIST',
    'TWITTER_PIN_LIST',
    'GOOGLECALENDAR_CALENDAR_LIST_WATCH',
    'TWITTER_UNFOLLOW_LIST',
    'TWITTER_UNPIN_LIST',
    'GITHUB_EXPORT_A_CODESPACE_FOR_THE_AUTHENTICATED_USER',
    'DROPBOX_GET_TEMPORARY_LINK',
    'HUBSPOT_GET_FILE_SIGNED_URL',
    'TRELLO_GET_SESSIONS_SOCKET',
    'CLICKUP_GET_ACCESS_TOKEN',
    'REVOLT_GET_USERS_DM',
    'GOOGLEBIGQUERY_QUERY',
  ])('treats %s as a write', (slug) => {
    expect(classify(slug)).toEqual(WRITE);
  });

  it('covers every catalogue app and keeps its common reads without a card', () => {
    expect(Object.keys(COMMON_READS)).toEqual(CONNECTOR_CATALOG.map(({ service }) => service));
    for (const [service, names] of Object.entries(COMMON_READS))
      for (const name of names) {
        const slug = `${service.toUpperCase()}_${name}`;
        expect(classify(slug), slug).toEqual(READ);
      }
  });

  it('treats every documented write of the catalogue apps as a write', () => {
    expect(WRITES).toHaveLength(1685);
    expect(new Set(WRITES.map(serviceOf))).toEqual(
      new Set(CONNECTOR_CATALOG.map(({ service }) => service)),
    );
    for (const slug of WRITES) expect(classify(slug), slug).toEqual(WRITE);
  });

  it('lists each read once, in full, for a catalogue app', () => {
    const services = new Set(CONNECTOR_CATALOG.map(({ service }) => service));
    expect(COMPOSIO_READS.size).toBe(1531);
    for (const slug of COMPOSIO_READS) {
      expect(slug).toMatch(/^[A-Z]+(?:_[A-Z0-9]+)+_?$/u);
      expect(services.has(serviceOf(slug)), slug).toBe(true);
    }
  });

  it('reads nothing that is not on the list, however read-like the name', () => {
    const service = fc.constantFrom(
      ...CONNECTOR_CATALOG.map((entry) => entry.service),
      'stripe',
      'google_analytics',
    );
    const word = fc.oneof(
      fc.constantFrom('GET', 'LIST', 'SEARCH', 'FIND', 'FETCH', 'READ', 'REPLACE', 'WATCH', 'PIN'),
      fc.stringMatching(/^[A-Z]{1,12}$/u),
    );
    fc.assert(
      fc.property(service, fc.array(word, { minLength: 1, maxLength: 5 }), (name, words) => {
        const slug = `${name.toUpperCase()}_${words.join('_')}`;
        fc.pre(!COMPOSIO_READS.has(slug));
        expect(classify(slug, name)).toEqual(WRITE);
      }),
    );
  });

  it('keeps a read only under its exact name', () => {
    const read = fc.constantFrom(...COMPOSIO_READS);
    const change = fc.constantFrom<(slug: string) => string>(
      (slug) => `${slug}_REPLACE`,
      (slug) => `${slug}_AND_DELETE`,
      (slug) => `${slug} `,
      (slug) => `${slug}​`,
      (slug) => slug.replace('_', '__'),
      (slug) => slug.replace('_', '_DELETE_'),
      (slug) => slug.slice(0, slug.indexOf('_') + 1) + slug.slice(slug.indexOf('_')).toLowerCase(),
    );
    fc.assert(
      fc.property(read, change, (slug, edit) => {
        const edited = edit(slug);
        fc.pre(!COMPOSIO_READS.has(edited));
        expect(readOnlyTool(edited)).toBe(false);
      }),
    );
  });

  it('asks for a card for a batch with one write among reads', () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom(...COMPOSIO_READS), { maxLength: 4 }),
        fc.constantFrom(...WRITES),
        fc.nat(4),
        (reads, write, at) => {
          const slugs = reads.toSpliced(Math.min(at, reads.length), 0, write);
          const tools = slugs.map((slug) => ({ tool_slug: slug, arguments: {} }));
          const access = Object.fromEntries(
            slugs.map((slug) => [serviceOf(slug), 'write' as const]),
          );
          expect(composioWriteInput(BATCH, { tools }, access)).toEqual({ tools });
          expect(
            connectorToolDenial(BATCH, { tools }, { ...access, [serviceOf(write)]: 'read' }),
          ).toContain(write);
        },
      ),
    );
  });
});
