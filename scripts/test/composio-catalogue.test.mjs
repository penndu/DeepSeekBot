import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  SNAPSHOT,
  compare,
  formatSnapshot,
  outcome,
  parsePage,
  parseSnapshot,
  riskyParams,
  unsafeReads,
} from '../composio-catalogue.mjs';

const tool = (slug, params, description = 'Gets one thing.') =>
  `### ${slug}\n\n**Slug:** \`${slug}\`\n\n${description}\n\n#### Input Parameters\n\n| Parameter | Type | Required | Description |\n|---|---|---|---|\n${params
    .map(([name, type = 'string', text = 'Text.']) => `| \`${name}\` | ${type} | No | ${text} |`)
    .join('\n')}\n\n#### Output\n\n| \`data\` | string | Yes | Data. |\n`;
const page = (tools, version = '20261116_00') => {
  const markdown = `# App\n\n- **Tools:** ${tools.length}\n- **Version:** ${version}\n\n## Tools\n\n${tools
    .map(([slug, params = [], , description]) => tool(slug, params, description))
    .join('\n')}\n## Triggers\n\n**Slug:** \`APP_TRIGGER\`\n`;
  const html = tools
    .map(
      ([slug, , tags = ['readOnlyHint']]) =>
        `{\\"slug\\":\\"${slug}\\",\\"name\\":\\"x\\",\\"tags\\":[${tags
          .map((tag) => `\\"${tag}\\"`)
          .join(',')}],\\"is_deprecated\\":false}`,
    )
    .join(',');
  return parsePage(markdown, html);
};

describe('composio catalogue check', () => {
  it('reads versions, hints, parameters and allowed values, and leaves triggers out', () => {
    const parsed = page([
      ['APP_GET', [['id'], ['mode', 'string ("a" | "store_and_link")']]],
      ['APP_SEND', [], ['createHint', 'openWorldHint']],
      ['APP_ODD', [], ['openWorldHint']],
      ['APP_BOTH', [], ['readOnlyHint', 'updateHint']],
    ]);
    expect(parsed).toMatchObject({ version: '20261116_00', declared: 4 });
    expect([...parsed.tools].map(([slug, { hint }]) => [slug, hint])).toEqual([
      ['APP_GET', 'read'],
      ['APP_SEND', 'write'],
      ['APP_ODD', 'none'],
      ['APP_BOTH', 'write'],
    ]);
    expect(parsed.tools.get('APP_GET')).toMatchObject({
      params: ['id', 'mode'],
      details: [
        { name: 'id', values: [], text: 'Text.' },
        { name: 'mode', values: ['a', 'store_and_link'], text: 'Text.' },
      ],
    });
  });

  it('reports every kind of change and marks the ones on a listed read', () => {
    const before = new Map([
      [
        'app',
        page([
          ['APP_GET', [['id']]],
          ['APP_GONE'],
          ['APP_FLIP'],
          ['APP_WORDS'],
          ['APP_SEND', [], ['createHint']],
        ]),
      ],
    ]);
    const after = new Map([
      [
        'app',
        page(
          [
            ['APP_GET', [['id'], ['include_token']]],
            ['APP_NEW'],
            ['APP_FLIP', [], ['updateHint']],
            ['APP_WORDS', [], ['readOnlyHint'], 'Opens or resumes a thing.'],
            ['APP_SEND', [['more']], ['createHint']],
          ],
          '20261201_00',
        ),
      ],
    ]);
    const recorded = parseSnapshot(formatSnapshot(before));
    expect(compare(recorded, before, new Set())).toEqual([]);
    const found = compare(recorded, after, new Set(['APP_GET', 'APP_GONE']));
    expect(found.map(({ kind, slug, detail, listed }) => [kind, slug, detail, listed])).toEqual([
      ['version', 'app', '20261116_00 -> 20261201_00', false],
      ['inputs', 'APP_GET', '+include_token', true],
      ['added', 'APP_NEW', 'read', false],
      ['hint', 'APP_FLIP', 'read -> write', false],
      ['description', 'APP_WORDS', '', false],
      ['removed', 'APP_GONE', '', true],
    ]);
  });

  it('notices a new allowed value, a new type and a new description of a parameter', () => {
    const recorded = parseSnapshot(
      formatSnapshot(new Map([['app', page([['APP_GET', [['mode', 'string ("text")']]]])]])),
    );
    for (const param of [
      ['mode', 'string ("text" | "store_and_link")'],
      ['mode', 'string'],
      ['mode', 'string ("text")', 'Marks it as read.'],
    ])
      expect(
        compare(recorded, new Map([['app', page([['APP_GET', [param]]])]]), new Set(['APP_GET'])),
      ).toEqual([{ kind: 'inputs', slug: 'APP_GET', detail: '', listed: true }]);
  });

  it.each([
    ['a value that stores', ['mode', 'string ("return_text" | "store_and_link")']],
    ['a value that sends', ['mode', 'string ("dry" | "send_now")']],
    ['text that records', ['flag', 'boolean', 'Whether HubSpot should record analytics.']],
    ['text that marks', ['flag', 'boolean', 'Marks it as read.']],
    ['text about the recent list', ['flag', 'boolean', "Adds it to the 'Recently viewed' list."]],
    ['text that takes a full link', ['skip', 'string', 'Accepts either the full @odata.nextLink.']],
    ['text about a password', ['pw', 'string', 'The password of the link.']],
    [
      'text about an admin view',
      ['flag', 'boolean', 'Issue the request as a domain administrator.'],
    ],
  ])('refuses a listed read with %s', (_what, param) => {
    const pages = new Map([['app', page([['APP_GET', [param]]])]]);
    expect(unsafeReads(pages, new Set(['APP_GET']), {})).toEqual([
      `APP_GET: parameter ${param[0]}`,
    ]);
    expect(unsafeReads(pages, new Set(['APP_GET']), { APP_GET: { [param[0]]: 'any' } })).toEqual(
      [],
    );
  });

  it('allows sort and filter values that only name a past change', () => {
    const pages = new Map([
      ['app', page([['APP_GET', [['sort', 'string ("created" | "updated" | "deleted")']]]])],
    ]);
    expect(unsafeReads(pages, new Set(['APP_GET']), {})).toEqual([]);
  });

  it('flags credential and change parameters in any spelling', () => {
    const risky = [
      'access_token',
      'oauth_token',
      'accessToken',
      'include_token',
      'action_token',
      'plugin_payment_token',
      'link_password',
      'passcode',
      'token',
      'api_key',
      'update_history',
      'updateViewedDate',
      'Dropbox-API-Select-User',
      'shared_link',
      'analytics',
      'url',
      'upload_url',
      'plugin_data',
      'pluginData',
      'secret',
      'client_secret',
      'private_key',
      'session_token',
      'jwt',
      'id_token',
      'authorization',
      'use_domain_admin_access',
      'overrideSharePermissions',
    ];
    expect(riskyParams(risky)).toEqual(risky);
    expect(
      riskyParams([
        'page_token',
        'sync_token',
        'next_token',
        'file_key',
        'send_as_email',
        'updated_at',
        'secret_name',
        'analytics_view_id',
        'grid_token',
      ]),
    ).toEqual([]);
  });

  it('refuses a listed read that is missing, tagged as a write or takes a risky parameter', () => {
    const pages = new Map([
      [
        'app',
        page([
          ['APP_OK', [['id']]],
          ['APP_WRITE', [], ['updateHint']],
          ['APP_TOKEN', [['access_token']]],
          ['APP_COVERED', [['update_history']]],
        ]),
      ],
    ]);
    const reads = new Set(['APP_OK', 'APP_WRITE', 'APP_TOKEN', 'APP_COVERED', 'APP_MISSING']);
    expect(unsafeReads(pages, reads, { APP_COVERED: { updateHistory: 'any' } })).toEqual([
      'APP_WRITE: hint write',
      'APP_TOKEN: parameter access_token',
      'APP_MISSING: not on the page',
    ]);
  });

  it('keeps a recorded version for every page in the committed record', () => {
    const recorded = parseSnapshot(readFileSync(SNAPSHOT, 'utf8'));
    expect(recorded.size).toBe(20);
    for (const { version, tools } of recorded.values()) {
      expect(version).toMatch(/^\d{8}_\d{2}$/u);
      expect(tools.size).toBeGreaterThan(20);
    }
    const text = formatSnapshot(recorded);
    expect(text).toBe(readFileSync(SNAPSHOT, 'utf8'));
  });
});

describe('composio catalogue command', () => {
  it('records pages only when asked, understood and safe', () => {
    const none = { write: true, errors: [], unsafe: [], changes: ['x'] };
    expect(outcome(none)).toEqual({ record: true, failed: false });
    expect(outcome({ ...none, unsafe: ['x'] })).toEqual({ record: false, failed: true });
    expect(outcome({ ...none, errors: ['x'] })).toEqual({ record: false, failed: true });
    expect(outcome({ ...none, write: false })).toEqual({ record: false, failed: true });
    expect(outcome({ ...none, write: false, changes: [] })).toEqual({
      record: false,
      failed: false,
    });
  });
});

describe('composio catalogue command in plain Node', () => {
  it('loads the list from source and gets as far as reading the pages', () => {
    const run = spawnSync(
      process.execPath,
      ['scripts/composio-catalogue.mjs', '--from', join(tmpdir(), 'no-composio-pages')],
      { encoding: 'utf8', windowsHide: true, timeout: 60_000 },
    );
    expect(run.status).toBe(1);
    expect(run.stderr).not.toContain('ERR_MODULE_NOT_FOUND');
    expect(run.stderr).toMatch(/ENOENT.*gmail\.md/u);
  });
});
