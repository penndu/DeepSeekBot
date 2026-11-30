import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
  SNAPSHOT,
  compare,
  formatSnapshot,
  parsePage,
  parseSnapshot,
  riskyParams,
  unsafeReads,
} from '../composio-catalogue.mjs';

const tool = (slug, params, description = 'Gets one thing.') =>
  `### ${slug}\n\n**Slug:** \`${slug}\`\n\n${description}\n\n#### Input Parameters\n\n| Parameter | Type | Required | Description |\n|---|---|---|---|\n${params
    .map(([name, type = 'string']) => `| \`${name}\` | ${type} | No | Text. |`)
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
      values: ['a', 'store_and_link'],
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
      ['parameters', 'APP_GET', '+include_token', true],
      ['added', 'APP_NEW', 'read', false],
      ['hint', 'APP_FLIP', 'read -> write', false],
      ['description', 'APP_WORDS', '', false],
      ['removed', 'APP_GONE', '', true],
    ]);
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
    expect(unsafeReads(pages, reads, { APP_COVERED: ['updateHistory'] })).toEqual([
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
