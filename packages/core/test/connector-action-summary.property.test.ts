import fc from 'fast-check';
import { expect, it } from 'vitest';

import { parseConnectorActionSummary } from '@botharness/host-protocol/connector-action';
import { composioActionSummary } from '../src/connectors/action-summary.js';

const hostile = fc.string({
  unit: fc.constantFrom(
    'a',
    '@',
    '.',
    ' ',
    '\n',
    '\r',
    '\t',
    '\u0000',
    '\u0085',
    '\u061c',
    '\u00ad',
    '\u200b',
    '\u200d',
    '\u200e',
    '\u2028',
    '\u202e',
    '\u2066',
    '\u2069',
    '\ufeff',
    '\u{e0041}',
    '\u115f',
    '🙂',
    '中',
    'א',
    '<',
    '>',
    '"',
    ',',
    ';',
    '\ud800',
  ),
  maxLength: 900,
});
const address = fc
  .tuple(fc.stringMatching(/^[a-z]{1,12}$/u), fc.stringMatching(/^[a-z]{1,12}$/u))
  .map(([local, domain]) => `${local}@${domain}.example`);
const context = { services: ['gmail'], appName: () => 'Gmail', accounts: [] };
const summarize = (args: Record<string, unknown>) =>
  composioActionSummary({ tools: [{ tool_slug: 'GMAIL_SEND_EMAIL', arguments: args }] }, context);

it('never drops a recipient, whatever key, shape or separator carries it', () => {
  fc.assert(
    fc.property(
      fc.array(address, { minLength: 1, maxLength: 140 }),
      fc.constantFrom('to', 'recipient_email', 'CC', 'bcc', 'bccRecipients', 'extra_recipients'),
      fc.constantFrom('list', 'comma', 'semicolon', 'objects', 'named'),
      (people, key, shape) => {
        const value =
          shape === 'list'
            ? people
            : shape === 'objects'
              ? people.map((email) => ({ email, name: 'Boss' }))
              : shape === 'named'
                ? people.map((email) => `"Doe, Jo" <${email}>`).join(', ')
                : people.join(shape === 'comma' ? ', ' : ';');
        const [field] = summarize({ [key]: value })?.actions[0]?.fields ?? [];
        expect((field?.values.length ?? 0) + (field?.omitted ?? 0)).toBe(people.length);
        field?.values.forEach((shown, index) => expect(shown).toContain(people[index]));
      },
    ),
  );
});

it('keeps every shown value plain, bounded and free of layout-changing characters', () => {
  fc.assert(
    fc.property(hostile, hostile, hostile, (to, subject, body) => {
      const summary = summarize({ to, subject, body });
      for (const field of summary?.actions[0]?.fields ?? [])
        for (const value of field.values) {
          expect([...value].length).toBeLessThanOrEqual(321);
          expect(value.isWellFormed()).toBe(true);
          expect(value.replace(/\n/gu, '')).not.toMatch(
            /[\p{Cc}\p{Zl}\p{Zp}\u061c\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/u,
          );
          if (field.key !== 'body') expect(value).not.toContain('\n');
          if (field.key === 'to') expect(value).not.toMatch(/\p{Cf}/u);
        }
      const rest = summary?.actions[0]?.fields.filter(({ key }) => key === 'to') ?? [];
      for (const field of rest) expect(field.values.join('').replace(/\s/gu, '')).not.toBe('');
      expect(parseConnectorActionSummary(JSON.parse(JSON.stringify(summary)))).toEqual(summary);
    }),
  );
});
