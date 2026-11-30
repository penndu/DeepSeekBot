import { readFileSync } from 'node:fs';

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { CONNECTOR_CATALOG } from '../src/connectors/catalog.js';
import { composioActionSummary } from '../src/connectors/action-summary.js';
import {
  COMPOSIO_READS,
  COMPOSIO_READ_SERVICES,
  COMPOSIO_WRITE_ARGUMENTS,
  composioRead,
} from '../src/connectors/composio-reads.js';
import {
  composioCallAccounts,
  composioWriteInput,
  connectorToolDenial,
} from '../src/connectors/policy.js';

const BATCH = 'mcp__composio__COMPOSIO_MULTI_EXECUTE_TOOL';
const CATALOGUE = readFileSync(new URL('fixtures/composio/catalogue.txt', import.meta.url), 'utf8')
  .split('\n')
  .filter(Boolean);
const TOOLS = CATALOGUE.filter((line) => !line.startsWith('#')).map((line) => {
  const [slug = '', hint = '', , , params = ''] = line.split(' ');
  return { slug, hint, params: params.split(',').filter(Boolean) };
});
const WRITES = TOOLS.filter(({ hint }) => hint !== 'read').map(({ slug }) => slug);

const serviceOf = (slug: string) => slug.slice(0, slug.indexOf('_')).toLowerCase();

function classify(slug: string, service = serviceOf(slug), input: unknown = {}) {
  const batch = { tools: [{ tool_slug: slug, arguments: input }] };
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
    directRefused: connectorToolDenial(`mcp__composio__${slug}`, input, read) !== undefined,
    accountRefused: throws(() =>
      composioCallAccounts(BATCH, batch, [{ ...account, access: 'read' }]),
    ),
    batchCard: composioWriteInput(BATCH, batch, write) !== undefined,
    directCard: composioWriteInput(`mcp__composio__${slug}`, input, write) !== undefined,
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

const NOT_READS: Readonly<Record<string, readonly string[]>> = {
  'changes or starts something': [
    'SLACK_GET_UNREAD_MESSAGES_FROM_USER',
    'GOOGLEDRIVE_DOWNLOAD_FILE_OPERATION',
    'GOOGLEDRIVE_DOWNLOAD_FILE2',
    'GOOGLEDRIVE_GET_FILE_V2',
    'TRELLO_GET_BOARDS_DELTAS_BY_ID_BOARD',
    'TRELLO_GET_MEMBERS_DELTAS_BY_ID_MEMBER',
    'TRELLO_GET_ORGANIZATIONS_DELTAS_BY_ID_ORG',
  ],
  'accepts a credential': [
    'GOOGLEDRIVE_GET_CHANGE',
    'GOOGLEDRIVE_GET_CHILD',
    'GOOGLEDRIVE_GET_PARENT',
    'GOOGLEDRIVE_GET_PERMISSION_ID_FOR_EMAIL',
    'GOOGLEDRIVE_LIST_CHILDREN_V2',
    'GOOGLEDRIVE_LIST_FILE_PROPERTIES',
    'GOOGLEDRIVE_LIST_TEAM_DRIVES',
    'SLACK_ASSISTANT_SEARCH_CONTEXT',
    'FIGMA_GET_PAYMENTS',
    'DROPBOX_GET_SHARED_LINK_FILE',
    'DROPBOX_GET_SHARED_LINK_METADATA',
    'DROPBOX_GET_FOLDER_CURSOR',
    'TRELLO_GET_TOKENS_BY_TOKEN',
    'DROPBOX_GET_THUMBNAIL_V2',
  ],
  'returns a credential': [
    'HUBSPOT_LIST_GRANTED_SCOPES',
    'GITHUB_LIST_SECRET_SCANNING_ALERTS_FOR_A_REPOSITORY',
    'GITHUB_LIST_RUNNER_APPLICATIONS_FOR_AN_ORGANIZATION',
    'GITHUB_LIST_RUNNER_APPLICATIONS_FOR_A_REPOSITORY',
    'GITHUB_GET_FEEDS',
    'TRELLO_GET_BOARDS_MY_PREFS_BY_ID_BOARD',
    'TRELLO_GET_TOKENS_BY_TOKEN_BY_FIELD',
    'TRELLO_GET_TOKENS_MEMBER_BY_TOKEN',
    'TRELLO_GET_TOKENS_MEMBER_BY_TOKEN_BY_FIELD',
    'TRELLO_GET_MEMBERS_TOKENS_BY_ID_MEMBER',
    'TRELLO_GET_CARDS_PLUGIN_DATA_BY_ID',
    'TRELLO_GET_ORGANIZATIONS_PLUGIN_DATA',
    'GITHUB_GET_ORGANIZATION_AUDIT_LOG',
    'GMAIL_LIST_CSE_KEYPAIRS',
    'HUBSPOT_GET_WORKFLOW_BY_ID',
    'HUBSPOT_GET_WORKFLOW_REVISION',
    'SLACK_GET_CALL_INFO',
  ],
  'hands out a link that works without login': [
    'DROPBOX_EXPORT_FILE',
    'SLACK_DOWNLOAD_SLACK_FILE',
    'NOTION_GET_PLUGIN',
    'GITHUB_GET_CODEQL_DATABASE',
    'GITHUB_LIST_CODEQL_DATABASES_FOR_A_REPOSITORY',
    'AIRTABLE_GET_ATTACHMENT_INFO',
    'ASANA_GET_ATTACHMENT',
    'ASANA_GET_JOB',
    'DROPBOX_LIST_SHARED_LINKS',
    'DROPBOX_GET_FILE_REQUEST',
    'DROPBOX_LIST_FILE_REQUESTS',
    'DROPBOX_LIST_FILE_REQUESTS_CONTINUE',
    'FIGMA_GET_IMAGE_FILLS',
    'HUBSPOT_GET_CRM_EXPORT_STATUS',
    'HUBSPOT_LIST_MEETING_LINKS',
    'OUTLOOK_GET_DRIVE_ITEM',
    'TWITTER_GET_COMPLIANCE_JOB',
    'TWITTER_GET_COMPLIANCE_JOBS',
    'DISCORD_GET_GUILD_WIDGET',
  ],
  'returns a webhook or callback target, passcode or delivery': [
    'FIGMA_GET_A_WEBHOOK',
    'FIGMA_GET_TEAM_WEBHOOKS',
    'FIGMA_GET_WEBHOOK_REQUESTS',
    'GITHUB_GET_AN_ORGANIZATION_WEBHOOK',
    'GITHUB_GET_A_REPOSITORY_WEBHOOK',
    'GITHUB_GET_A_WEBHOOK_CONFIGURATION_FOR_AN_ORGANIZATION',
    'GITHUB_GET_A_WEBHOOK_CONFIGURATION_FOR_A_REPOSITORY',
    'GITHUB_LIST_ORGANIZATION_WEBHOOKS',
    'GITHUB_LIST_REPOSITORY_WEBHOOKS',
    'GITHUB_GET_A_WEBHOOK_DELIVERY_FOR_AN_ORGANIZATION_WEBHOOK',
    'GITHUB_GET_REPOSITORY_WEBHOOK_DELIVERY',
    'GITHUB_LIST_DELIVERIES_FOR_AN_ORGANIZATION_WEBHOOK',
    'GITHUB_LIST_DELIVERIES_FOR_A_REPOSITORY_WEBHOOK',
    'ASANA_GET_WEBHOOK',
    'ASANA_GET_WEBHOOKS',
    'JIRA_LIST_WEBHOOKS',
    'TRELLO_GET_WEBHOOKS_BY_ID_WEBHOOK',
    'TRELLO_GET_WEBHOOKS_BY_ID_WEBHOOK_BY_FIELD',
    'TRELLO_GET_TOKENS_WEBHOOKS_BY_TOKEN',
    'TRELLO_GET_TOKENS_WEBHOOKS_BY_TOKEN_BY_ID_WEBHOOK',
    'OUTLOOK_LIST_NOTIFICATION_SUBSCRIPTIONS',
    'HUBSPOT_RETRIEVE_VIDEO_CONFERENCE_SETTINGS_BY_ID',
    'HUBSPOT_FETCH_RECORDING_SETTINGS',
    'HUBSPOT_RETRIEVE_CALLING_SETTINGS_FOR_APP',
  ],
  'reads any field the caller names': [
    'TRELLO_GET_ACTIONS_BOARD_BY_ID_ACTION_BY_FIELD',
    'TRELLO_GET_ACTIONS_BY_ID_ACTION_BY_FIELD',
    'TRELLO_GET_ACTIONS_CARD_BY_ID_ACTION_BY_FIELD',
    'TRELLO_GET_ACTIONS_LIST_BY_ID_ACTION_BY_FIELD',
    'TRELLO_GET_ACTIONS_MEMBER_BY_ID_ACTION_BY_FIELD',
    'TRELLO_GET_ACTIONS_MEMBER_CREATOR_BY_ID_ACTION_BY_FIELD',
    'TRELLO_GET_ACTIONS_ORGANIZATION_BY_ID_ACTION_BY_FIELD',
    'TRELLO_GET_BOARDS_BY_ID_BOARD_BY_FIELD',
    'TRELLO_GET_BOARDS_MEMBERS_INVITED_BY_ID_BOARD_BY_FIELD',
    'TRELLO_GET_BOARDS_ORGANIZATION_BY_ID_BOARD_BY_FIELD',
    'TRELLO_GET_CARDS_BOARD_BY_ID_CARD_BY_FIELD',
    'TRELLO_GET_CARDS_BY_ID_CARD_BY_FIELD',
    'TRELLO_GET_CARDS_LIST_BY_ID_CARD_BY_FIELD',
    'TRELLO_GET_CHECKLISTS_BOARD_BY_ID_CHECKLIST_BY_FIELD',
    'TRELLO_GET_CHECKLISTS_BY_ID_CHECKLIST_BY_FIELD',
    'TRELLO_GET_LISTS_BOARD_BY_ID_LIST_BY_FIELD',
    'TRELLO_GET_LISTS_BY_ID_LIST_BY_FIELD',
    'TRELLO_GET_MEMBERS_BOARDS_INVITED_BY_ID_MEMBER_BY_FIELD',
    'TRELLO_GET_MEMBERS_BY_ID_MEMBER_BY_FIELD',
    'TRELLO_GET_MEMBER_INVITED_ORG',
    'TRELLO_GET_NOTIFICATIONS_BOARD_BY_ID_NOTIFICATION_BY_FIELD',
    'TRELLO_GET_NOTIFICATIONS_BY_ID_NOTIFICATION_BY_FIELD',
    'TRELLO_GET_NOTIFICATIONS_CARD_BY_ID_NOTIFICATION_BY_FIELD',
    'TRELLO_GET_NOTIFICATIONS_LIST_BY_ID_NOTIFICATION_BY_FIELD',
    'TRELLO_GET_NOTIFICATIONS_MEMBER_BY_ID_NOTIFICATION_BY_FIELD',
    'TRELLO_GET_NOTIFICATIONS_MEMBER_CREATOR_BY_ID_NOTIFICATION_B',
    'TRELLO_GET_NOTIFICATIONS_ORGANIZATION_BY_ID_NOTIFICATION_BY_',
    'TRELLO_GET_ORGANIZATIONS_BY_ID_ORG_BY_FIELD',
    'TRELLO_GET_ORGANIZATIONS_MEMBERS_INVITED_BY_ID_ORG_BY_FIELD',
  ],
  'runs SQL, GraphQL or code the caller writes': [
    'GITHUB_GET_GRAPHQL_NODE',
    'GOOGLESHEETS_QUERY_TABLE',
  ],
};

const READ_UNLESS: ReadonlyArray<[string, Record<string, unknown>]> = [
  ['JIRA_GET_ISSUE', { update_history: true }],
  ['JIRA_GET_ISSUE', { update_history: 'true' }],
  ['JIRA_GET_ISSUE', { update_history: 'false' }],
  ['JIRA_GET_ISSUE', { update_history: 1 }],
  ['JIRA_GET_ISSUE', { update_history: 0 }],
  ['JIRA_GET_ISSUE', { update_history: null }],
  ['JIRA_GET_ISSUE', { update_history: '' }],
  ['JIRA_GET_ISSUE', { updateHistory: true }],
  ['JIRA_GET_ISSUE', { UPDATE_HISTORY: true }],
  ['JIRA_GET_ISSUE', { 'update-history': true }],
  ['JIRA_GET_ISSUE', { ' update_history ': true }],
  ['JIRA_GET_ISSUE', { '\uff55pdate_history': true }],
  ['JIRA_GET_ISSUE', { update_history: false, updateHistory: true }],
  ['TRELLO_GET_BOARDS_BY_ID_BOARD', { myPrefs: 'true' }],
  ['TRELLO_GET_BOARDS_BY_ID_BOARD', { my_prefs: true }],
  ['TRELLO_GET_MEMBERS_BY_ID_MEMBER', { tokens: 'all' }],
  ['DROPBOX_SEARCH_FILE_OR_FOLDER', { 'Dropbox-API-Select-User': 'dbmid:1' }],
  ['DROPBOX_SEARCH_FILE_OR_FOLDER', { dropbox_api_select_user: 'dbmid:1' }],
  ['ASANA_GET_TASK_ATTACHMENTS', { opt_fields: ['download_url'] }],
  ['HUBSPOT_SEARCH_CMS_CONTENT', { analytics: true }],
  ['HUBSPOT_SEARCH_CMS_CONTENT', { Analytics: 'true' }],
  ['FIGMA_GET_FILE_JSON', { plugin_data: '123' }],
  ['FIGMA_GET_FILE_NODES', { pluginData: 'shared' }],
  ['LINEAR_GET_ATTACHMENT', { upload_url: 'https://uploads.linear.app/x' }],
  ['OUTLOOK_GET_MAIL_DELTA', { delta_token: 'https://graph.microsoft.com/v1.0/me/messages/delta' }],
  ['OUTLOOK_GET_MAIL_DELTA', { skip_token: 'https:evil.example' }],
  ['OUTLOOK_GET_MAIL_DELTA', { skipToken: 'a/../users' }],
  ['OUTLOOK_GET_MAIL_DELTA', { skip_token: 'a?b' }],
  ['OUTLOOK_GET_MAIL_DELTA', { skip_token: 'a%2Fb' }],
  ['OUTLOOK_GET_MAIL_DELTA', { skip_token: 'a#b' }],
  ['OUTLOOK_GET_MAIL_DELTA', { skip_token: '' }],
  ['OUTLOOK_GET_MAIL_DELTA', { skip_token: ['abc'] }],
  ['OUTLOOK_LIST_CALENDAR_VIEW_DELTA', { deltatoken: 'https://graph.microsoft.com/x' }],
  ['OUTLOOK_LIST_CONTACTS_DELTA', { delta_token: 'https://graph.microsoft.com/x' }],
  ['OUTLOOK_LIST_CONTACT_FOLDERS_DELTA', { skiptoken: 'https://graph.microsoft.com/x' }],
  ['OUTLOOK_LIST_MAIL_FOLDERS_DELTA', { skiptoken: 'https://graph.microsoft.com/x' }],
  ['JIRA_GET_FILTER', { overrideSharePermissions: true }],
  ['GOOGLEDRIVE_GET_DRIVE', { use_domain_admin_access: true }],
  ['GOOGLEDRIVE_GET_PERMISSION', { useDomainAdminAccess: true }],
  ['GOOGLEDRIVE_GET_TEAM_DRIVE', { useDomainAdminAccess: true }],
  ['GOOGLEDRIVE_LIST_PERMISSIONS', { useDomainAdminAccess: true }],
  ['GOOGLEDRIVE_LIST_SHARED_DRIVES', { useDomainAdminAccess: 'true' }],
  ['GOOGLEDOCS_LIST_DRIVE_ITEM_PERMISSIONS', { useDomainAdminAccess: true }],
];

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

  it.each(Object.entries(NOT_READS))('keeps a tool that %s off the list', (_why, slugs) => {
    for (const slug of slugs) {
      expect(TOOLS.find((tool) => tool.slug === slug)?.hint, slug).toBe('read');
      expect(classify(slug), slug).toEqual(WRITE);
    }
  });

  it.each(READ_UNLESS)('treats %s with %j as a write', (slug, input) => {
    expect(classify(slug, serviceOf(slug), input)).toEqual(WRITE);
    expect(classify(slug, serviceOf(slug), { id: 'x' })).toEqual(READ);
    const summary = composioActionSummary(
      {
        tools: [
          { tool_slug: slug, arguments: { id: 'x' } },
          { tool_slug: slug, arguments: input },
        ],
      },
      { services: [serviceOf(slug)], appName: (name) => name, accounts: [] },
    );
    expect(summary?.actions[0]?.otherKeys).not.toEqual(['id']);
  });

  it('keeps paging a delta read with a bare token', () => {
    for (const token of ['R0usmci39OQxqJrxK4', 'a-b_c.d~e+f=='])
      for (const [slug, name] of [
        ['OUTLOOK_GET_MAIL_DELTA', 'delta_token'],
        ['OUTLOOK_LIST_CALENDAR_VIEW_DELTA', 'skiptoken'],
        ['OUTLOOK_LIST_MAIL_FOLDERS_DELTA', 'deltatoken'],
      ] as const)
        expect(composioRead(slug, { [name]: token }), slug).toBe(true);
    for (const slug of ['GOOGLEDRIVE_LIST_CHANGES', 'GOOGLESHEETS_LIST_DRIVE_CHANGES'])
      expect(classify(slug)).toEqual(READ);
    expect(composioRead('GOOGLEDRIVE_LIST_PERMISSIONS', { useDomainAdminAccess: false })).toBe(
      true,
    );
  });

  it('reads the off values Trello documents as text', () => {
    for (const [slug, name, off] of [
      ['TRELLO_GET_BOARDS_BY_ID_BOARD', 'myPrefs', 'false'],
      ['TRELLO_GET_MEMBERS_BY_ID_MEMBER', 'tokens', 'none'],
    ] as const) {
      expect(composioRead(slug, { [name]: off })).toBe(true);
      expect(composioRead(slug, { [name]: false })).toBe(true);
      for (const value of [off.toUpperCase(), ` ${off}`, [off], 'true', 'all', '', null, 0])
        expect(composioRead(slug, { [name]: value }), JSON.stringify(value)).toBe(false);
    }
  });

  it('names the argument that made a read a write', () => {
    const refusal = (slug: string, input: unknown) => {
      const service = serviceOf(slug);
      const batch = { tools: [{ tool_slug: slug, arguments: input }] };
      const text = connectorToolDenial(BATCH, batch, { [service]: 'read' });
      const account = { accountId: 'a', service, label: 'Work', externalId: 'ca_a' };
      const named = text?.match(/argument ("[^"]*")/u)?.[1];
      if (named !== undefined)
        expect(() => composioCallAccounts(BATCH, batch, [{ ...account, access: 'read' }])).toThrow(
          named,
        );
      return text;
    };
    expect(refusal('JIRA_GET_ISSUE', { issue_id_or_key: 'A-1', updateHistory: true })).toContain(
      'JIRA_GET_ISSUE counts as a write with its argument "updateHistory", and jira is read-only',
    );
    expect(refusal('TRELLO_GET_BOARDS_BY_ID_BOARD', { idBoard: 'a/b' })).toContain(
      'with its argument "idBoard"',
    );
    expect(refusal('TRELLO_GET_BOARDS_BY_ID_BOARD', '{}')).toContain(
      'with its argument "arguments"',
    );
    expect(
      refusal('JIRA_GET_ISSUE', { [`update_history${'_'.repeat(500)}`]: 1 })!.length,
    ).toBeLessThan(300);
    for (const slug of ['JIRA_CREATE_ISSUE', 'JIRA_LIST_WEBHOOKS'])
      expect(refusal(slug, { update_history: true, project_key: 'A/b' })).toContain(
        `${slug} counts as a write, and`,
      );
  });

  it('reads a Jira issue that leaves the recent list alone', () => {
    for (const input of [{}, { update_history: false }, { issue_id_or_key: 'A-1' }, undefined])
      expect(composioRead('JIRA_GET_ISSUE', input)).toBe(true);
    for (const input of ['{"update_history":true}', [], null, 1])
      expect(composioRead('JIRA_GET_ISSUE', input)).toBe(false);
  });

  it('names only real parameters of listed reads as write arguments', () => {
    for (const [slug, names] of Object.entries(COMPOSIO_WRITE_ARGUMENTS)) {
      expect(COMPOSIO_READS.has(slug), slug).toBe(true);
      const params = TOOLS.find((tool) => tool.slug === slug)?.params;
      for (const name of Object.keys(names)) expect(params, slug).toContain(name);
    }
  });

  it('lists only tools the recorded pages call read-only, without a credential parameter', () => {
    const tools = new Map(TOOLS.map((tool) => [tool.slug, tool]));
    const credential =
      /(?:^|_)(?:access|action|auth|bearer|include|oauth|payment|refresh)_tokens?$|^token$|passw|passcode|credential|api_?key$|client_?secret|shared_link$/iu;
    for (const slug of COMPOSIO_READS) {
      expect(tools.get(slug)?.hint, slug).toBe('read');
      expect(
        tools.get(slug)?.params.filter((name) => credential.test(name)),
        slug,
      ).toEqual([]);
    }
    expect([...COMPOSIO_READ_SERVICES]).toEqual(CONNECTOR_CATALOG.map(({ service }) => service));
    expect(CATALOGUE.filter((line) => line.startsWith('#'))).toHaveLength(CONNECTOR_CATALOG.length);
  });

  it('tells the Bot that an app has no reviewed reads without sending it for write access', () => {
    const refusal = connectorToolDenial(
      BATCH,
      { tools: [{ tool_slug: 'STRIPE_LIST_CHARGES', arguments: {} }] },
      { stripe: 'read' },
    );
    expect(refusal).toContain('no reviewed reads for stripe');
    expect(refusal).toContain('Read access runs nothing');
    expect(refusal).not.toMatch(/ask the Owner for write access/iu);
    expect(() =>
      composioCallAccounts(BATCH, { tools: [{ tool_slug: 'STRIPE_LIST_CHARGES' }] }, [
        { accountId: 'a', service: 'stripe', label: 'Work', externalId: 'ca_a', access: 'read' },
      ]),
    ).toThrow('no reviewed reads for stripe');
    for (const slug of ['GMAIL_SEND_EMAIL', 'GMAIL_LIST_CSE_KEYPAIRS']) {
      const known = connectorToolDenial(
        BATCH,
        { tools: [{ tool_slug: slug, arguments: {} }] },
        { gmail: 'read' },
      );
      expect(known).toContain('counts as a write, and gmail is read-only for this Bot.');
      expect(known).toContain('do not request Write access unless the user chooses it');
      expect(known).not.toMatch(/ask the Owner for write access/iu);
    }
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
    expect(WRITES.length).toBeGreaterThan(1600);
    expect(new Set(WRITES.map(serviceOf))).toEqual(
      new Set(CONNECTOR_CATALOG.map(({ service }) => service)),
    );
    for (const slug of WRITES) expect(classify(slug), slug).toEqual(WRITE);
  });

  it('lists each read once, in full, for a catalogue app', () => {
    const services = new Set(CONNECTOR_CATALOG.map(({ service }) => service));
    expect(COMPOSIO_READS.size).toBe(1419);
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
        expect(composioRead(edited, {})).toBe(false);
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
