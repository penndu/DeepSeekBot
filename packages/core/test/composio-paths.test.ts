import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { COMPOSIO_READS, composioRead } from '../src/connectors/composio-reads.js';
import { composioWriteInput, connectorToolDenial } from '../src/connectors/policy.js';

const BATCH = 'mcp__composio__COMPOSIO_MULTI_EXECUTE_TOOL';

const WRITES: ReadonlyArray<[string, Record<string, unknown>]> = [
  ['TRELLO_GET_BOARDS_BY_ID_BOARD', { idBoard: '60d5/myPrefs' }],
  ['TRELLO_GET_BOARDS_BY_ID_BOARD', { idBoard: '60d5?myPrefs=true' }],
  ['TRELLO_GET_BOARDS_BY_ID_BOARD', { idBoard: '60d5#x' }],
  ['TRELLO_GET_BOARDS_BY_ID_BOARD', { idBoard: '60d5%2FmyPrefs' }],
  ['TRELLO_GET_BOARDS_BY_ID_BOARD', { idBoard: '60d5\\myPrefs' }],
  ['TRELLO_GET_BOARDS_BY_ID_BOARD', { idBoard: '..' }],
  ['TRELLO_GET_BOARDS_BY_ID_BOARD', { idBoard: ' . ' }],
  ['TRELLO_GET_BOARDS_BY_ID_BOARD', { idBoard: '.\t.' }],
  ['TRELLO_GET_BOARDS_BY_ID_BOARD', { IDBOARD: '60d5/myPrefs' }],
  ['TRELLO_GET_MEMBERS_BY_ID_MEMBER', { idMember: 'me/tokens' }],
  ['TRELLO_GET_BOARDS_CARDS_BY_ID_BOARD_BY_FILTER', { idBoard: '1', filter: 'open/x' }],
  ['TRELLO_GET_BOARDS_BOARD_PLUGINS_BY_ID', { id: '1/../myPrefs' }],
  ['JIRA_GET_ISSUE', { issue_id_or_key: 'A-1?updateHistory=true' }],
  ['JIRA_GET_PROJECT', { project_id_or_key: 'A/properties' }],
  ['JIRA_FETCH_BULK_ISSUES', { issueIdsOrKeys: ['A-1', 'A-2&x=1'] }],
  ['ASANA_GET_TASK_ATTACHMENTS', { parent_gid: '1&opt_fields=download_url' }],
  ['ASANA_GET_A_TASK', { task_gid: '1/attachments' }],
  ['ASANA_GET_A_TASK', { task_gid: '1', opt_fields: ['name', 'attachments.download_url'] }],
  ['ASANA_GET_A_PROJECT', { opt_fields: 'name,new_graph_export.download_url' }],
  ['ASANA_GET_A_PROJECT', { opt_fields: 'download%5Furl' }],
  ['ASANA_GET_A_PROJECT', { optFields: 'DOWNLOAD_URL' }],
  ['ASANA_GET_WORKSPACE_PROJECTS', { opt_expand: ['download_url'] }],
  ['FIGMA_GET_FILE_METADATA', { file_key: 'abc/../x' }],
  ['GITHUB_GET_A_REPOSITORY', { owner: 'o', repo: 'r/hooks' }],
  ['GITHUB_GET_A_REPOSITORY', { owner: '..', repo: 'r' }],
  ['GITHUB_GET_AN_ORGANIZATION', { org: 'o/hooks' }],
  ['GITHUB_GET_A_USER', { username: 'u?x' }],
  ['GITHUB_GET_A_TEAM_BY_NAME', { org: 'o', team_slug: 't%2F..' }],
  ['GITHUB_GET_ENTERPRISE_MEMBER_INVITATION', { enterprise_slug: 'e/x' }],
  ['GITHUB_GET_REPOSITORY_CONTENT', { owner: 'o', repo: 'r', path: '../secret-scanning/alerts' }],
  ['GITHUB_GET_REPOSITORY_CONTENT', { owner: 'o/r/hooks', path: 'a' }],
  ['GITHUB_GET_REPOSITORY_CONTENT', { owner: 'o/..', path: 'a' }],
  ['GITHUB_GET_REPOSITORY_CONTENT', { owner: 'o/r?x', path: 'a' }],
  ['GITHUB_GET_REPOSITORY_CONTENT', { owner: 'o', repo: 'r', ref: '..%252F..%252Fx' }],
  ['GITHUB_FIND_PULL_REQUESTS', { repo: 'o/r/x' }],
  ['GITHUB_GET_AN_ENVIRONMENT', { environment_name: '..%2F..%2Fhooks' }],
  ['GITHUB_GET_AN_ENVIRONMENT', { environment_name: 'a%5C..%5Cb' }],
  ['GITHUB_GET_A_BRANCH', { branch: 'a/./b' }],
  ['GITHUB_GET_DEPENDENCY_DIFF', { basehead: 'a/../b' }],
  ['GITHUB_GET_A_PACKAGE_FOR_A_USER', { package_name: '@scope/..' }],
];

const READS: ReadonlyArray<[string, Record<string, unknown>]> = [
  ['TRELLO_GET_BOARDS_BY_ID_BOARD', { idBoard: '60d5ecf1a2b3c4d5e6f70819', fields: 'name,url' }],
  ['TRELLO_GET_MEMBERS_BY_ID_MEMBER', { idMember: 'me' }],
  [
    'TRELLO_GET_BOARDS_ACTIONS_BY_ID_BOARD',
    { idBoard: 'a', filter: 'commentCard,updateCard:idList' },
  ],
  ['TRELLO_GET_SEARCH', { query: 'a/b & c?', idBoards: 'mine' }],
  ['JIRA_GET_ISSUE', { issue_id_or_key: 'PROJ-123' }],
  ['JIRA_GET_USER', { account_id: '712020:8f2c-1' }],
  ['JIRA_GET_REMOTE_ISSUE_LINKS', { issue_id_or_key: 'A-1', global_id: 'system=http://x/y&id=1' }],
  ['JIRA_SEARCH_ISSUES', { status_id_or_name: 'Done / R&D', jql: 'a = "b/c"' }],
  ['JIRA_GET_ISSUE_PROPERTY', { issue_id_or_key: 'A-1', property_key: 'com.example.key' }],
  ['ASANA_GET_A_TASK', { task_gid: '1200', opt_fields: ['name', 'assignee.name'] }],
  ['FIGMA_GET_FILE_JSON', { file_key: 'AbC123', ids: '1:2,3:4' }],
  ['GITHUB_GET_A_USER', { username: 'dependabot[bot]' }],
  ['GITHUB_GET_A_REPOSITORY', { owner: 'a-b', repo: '.github' }],
  ['GITHUB_GET_A_BRANCH', { owner: 'o', repo: 'r', branch: 'feature/x' }],
  ['GITHUB_GET_DEPENDENCY_DIFF', { basehead: 'main...x' }],
  ['GITHUB_GET_DEPENDENCY_DIFF', { basehead: 'main..feature/x' }],
  ['GITHUB_GET_AN_ENVIRONMENT', { environment_name: 'staging%2Fx' }],
  ['GITHUB_GET_AN_ENVIRONMENT', { environment_name: '100% real' }],
  ['GITHUB_GET_A_PACKAGE_FOR_A_USER', { package_name: '@scope/name' }],
  ['GITHUB_GET_REPOSITORY_CONTENT', { owner: 'o/r', path: 'src/.env/..hidden/a?b#c.md' }],
  ['GITHUB_FIND_PULL_REQUESTS', { repo: 'facebook/react' }],
  ['GITHUB_SEARCH_CODE', { q: 'path:../x repo:o/r' }],
  ['GOOGLECALENDAR_EVENTS_LIST', { calendarId: 'en.usa#holiday@group.v.calendar.google.com' }],
  ['GMAIL_GET_PEOPLE', { resource_name: 'people/c123' }],
  ['OUTLOOK_GET_MAIL_FOLDER', { mail_folder_id: 'AAMk/a+b==' }],
  ['NOTION_GET_PAGE_PROPERTY_ACTION', { page_id: 'p', property_id: 'a%3Ab' }],
  ['GOOGLESHEETS_VALUES_GET', { spreadsheet_id: 'https://docs.google.com/spreadsheets/d/x/edit' }],
  ['GOOGLESHEETS_VALUES_GET', { spreadsheet_id: 'x', range: "'A/B & C'!A1:B2" }],
  ['AIRTABLE_LIST_RECORDS', { baseId: 'app1', tableIdOrName: 'R&D / Ops?' }],
  ['REDDIT_GET_WIKI_PAGE', { subreddit: 'r', page: 'config/sidebar' }],
  ['DROPBOX_READ_FILE', { path: '/a/../b & c?.txt' }],
  ['HUBSPOT_DOWNLOAD_CMS_SOURCE_FILE', { path: 'a/b/c.html' }],
];

describe('Composio path and query characters in arguments', () => {
  it.each(WRITES)('counts %s with %j as a write', (slug, input) => {
    expect(COMPOSIO_READS.has(slug)).toBe(true);
    expect(composioRead(slug, input)).toBe(false);
    const service = slug.split('_', 1)[0]!.toLowerCase();
    const batch = { tools: [{ tool_slug: slug, arguments: input }] };
    expect(composioWriteInput(BATCH, batch, { [service]: 'write' })).toEqual(batch);
    expect(connectorToolDenial(BATCH, batch, { [service]: 'read' })).toContain(slug);
    expect(connectorToolDenial(`mcp__composio__${slug}`, input, { [service]: 'read' })).toContain(
      slug,
    );
  });

  it.each(READS)('still reads %s with %j', (slug, input) => {
    expect(COMPOSIO_READS.has(slug)).toBe(true);
    expect(composioRead(slug, input)).toBe(true);
  });

  it('reads arguments that are not an object only where no argument matters', () => {
    for (const input of [null, '{"idBoard":"a/b"}', []]) {
      expect(composioRead('TRELLO_GET_BOARDS_BY_ID_BOARD', input)).toBe(false);
      expect(composioRead('GITHUB_GET_A_REPOSITORY', input)).toBe(false);
      expect(composioRead('GMAIL_LIST_LABELS', input)).toBe(true);
    }
  });

  it('counts any id that leaves its place as a write', () => {
    const ids = fc.constantFrom<[string, string]>(
      ['TRELLO_GET_CARDS_BY_ID_CARD', 'idCard'],
      ['ASANA_GET_A_PROJECT', 'project_gid'],
      ['JIRA_GET_PROJECT', 'project_id_or_key'],
      ['FIGMA_GET_FILE_NODES', 'file_key'],
      ['GITHUB_LIST_COMMITS', 'repo'],
    );
    const plain = fc.stringMatching(/^[A-Za-z0-9-]{1,12}$/u);
    fc.assert(
      fc.property(
        ids,
        plain,
        fc.constantFrom('/', '\\', '?', '#', '&', '%'),
        plain,
        ([slug, name], before, mark, after) => {
          expect(composioRead(slug, { [name]: before })).toBe(true);
          expect(composioRead(slug, { [name]: before + mark + after })).toBe(false);
          expect(composioRead(slug, { [name]: [before, after + mark] })).toBe(false);
        },
      ),
    );
  });
});
