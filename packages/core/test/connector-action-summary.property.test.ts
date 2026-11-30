import fc from 'fast-check';
import { expect, it } from 'vitest';

import { parseConnectorActionSummary } from '@botharness/host-protocol/connector-action';
import { composioActionSummary } from '../src/connectors/action-summary.js';
import { mailBody, MAIL_TEXT } from '../src/connectors/mail-body.js';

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

const keyNames = [
  'to',
  'recipient_email',
  'CC',
  'bcc',
  'bccRecipients',
  'attendees',
  'email',
  'address',
  'emailAddress',
  'name',
  'subject',
  'body',
  'message',
  'title',
  'summary',
  'start',
  'end',
  'dateTime',
  'timeZone',
  'event_duration_hour',
  'EVENT_DURATION_HOUR',
  'Subject',
  'account',
  'user_id',
  'guests',
  'x',
  'from',
  'from_email',
  'sender',
  'attachment',
  'attachments',
  'filename',
  'is_html',
  'thread_id',
  'message_body',
];
const shapes = fc.letrec((tie) => ({
  value: fc.oneof(
    { maxDepth: 5 },
    fc.constant('address'),
    fc.constant('word'),
    fc.constant('pair'),
    fc.constant('number'),
    fc.constant(null),
    fc.boolean(),
    fc.array(tie('value'), { maxLength: 4 }),
    fc.dictionary(fc.constantFrom(...keyNames), tie('value'), {
      maxKeys: 5,
      noNullPrototype: true,
    }),
  ),
}));

function fill(shape: unknown, tokens: string[]): unknown {
  const token = () => {
    const next = `t${tokens.length}q`;
    tokens.push(next);
    return next;
  };
  if (shape === 'address') return `${token()}@example.com`;
  if (shape === 'number') {
    const next = 9_000_000 + tokens.length;
    tokens.push(String(next));
    return next;
  }
  if (shape === 'word') return token();
  if (shape === 'pair') {
    const both = token();
    return `${both}@example.com, ${both}@example.net`;
  }
  if (shape === null || typeof shape === 'boolean') {
    tokens.push('never-shown');
    return shape;
  }
  if (Array.isArray(shape)) {
    if (shape.length === 0) tokens.push('never-shown');
    return shape.map((part: unknown) => fill(part, tokens));
  }
  if (typeof shape !== 'object') return shape;
  const entries = Object.entries(shape);
  if (entries.length === 0) tokens.push('never-shown');
  return Object.fromEntries(
    entries.map(([key, part]: [string, unknown]) => [key, fill(part, tokens)]),
  );
}

it('shows or counts every value of arbitrarily nested arguments', () => {
  fc.assert(
    fc.property(
      fc.dictionary(fc.constantFrom(...keyNames), shapes.value, {
        minKeys: 1,
        maxKeys: 8,
        noNullPrototype: true,
      }),
      fc.constantFrom('GMAIL_SEND_EMAIL', 'GOOGLECALENDAR_CREATE_EVENT', 'SLACK_SEND_MESSAGE'),
      (shape, slug) => {
        const tokens: string[] = [];
        const args = fill(shape, tokens);
        const summary = composioActionSummary(
          { tools: [{ tool_slug: slug, arguments: args }] },
          { ...context, services: ['gmail', 'googlecalendar', 'slack'] },
        );
        const [action] = summary?.actions ?? [];
        const shown = (action?.fields ?? []).flatMap(({ values }) => values).join('\n');
        const missing = tokens.filter((token) => !shown.includes(token)).length;
        const counted =
          (action?.other ?? 0) +
          (action?.fields ?? []).reduce((total, { omitted }) => total + (omitted ?? 0), 0);
        expect(counted).toBeGreaterThanOrEqual(missing);
        expect(counted === 0).toBe(missing === 0);
        for (const field of action?.fields ?? [])
          if (!['to', 'cc', 'bcc', 'attendees'].includes(field.key))
            expect(field.truncated).toBeUndefined();
      },
    ),
    { numRuns: 500 },
  );
});

it('shows or counts every value on an email sheet too', () => {
  fc.assert(
    fc.property(
      fc.dictionary(fc.constantFrom(...keyNames), shapes.value, {
        minKeys: 1,
        maxKeys: 8,
        noNullPrototype: true,
      }),
      fc.constantFrom('GMAIL_SEND_EMAIL', 'GMAIL_CREATE_EMAIL_DRAFT', 'GMAIL_REPLY_TO_THREAD'),
      (shape, slug) => {
        const tokens: string[] = [];
        const args = fill(shape, tokens);
        const [action] =
          composioActionSummary({ tools: [{ tool_slug: slug, arguments: args }] }, context)
            ?.actions ?? [];
        const mail = action!.mail!;
        const lists = [
          ...action!.fields.filter(({ key }) => key !== 'body'),
          ...[mail.from, mail.attachments].flatMap((list) => (list === undefined ? [] : [list])),
        ];
        const shown = [
          ...lists.flatMap(({ values }) => values),
          ...mail.bodies.flatMap(({ parts }) => parts.map(({ text }) => text)),
        ].join('\n');
        const missing = tokens.filter(
          (token) => token !== 'never-shown' && !shown.includes(token),
        ).length;
        const counted =
          mail.other + lists.reduce((total, { omitted }) => total + (omitted ?? 0), 0);
        expect(counted).toBeGreaterThanOrEqual(missing);
        expect(mail.other).toBeLessThanOrEqual(action!.other);
        expect(mail.bodies.every(({ cut }) => cut === undefined)).toBe(true);
      },
    ),
    { numRuns: 500 },
  );
});

const markup = fc.letrec<{ node: string }>((tie) => ({
  node: fc.oneof(
    { maxDepth: 5 },
    fc.constant('WORD'),
    fc.constantFrom('<br>', '<img alt="WORD">', '<!-- WORD -->', '<hr>', ' ', '\n', '< ', '&amp;'),
    fc
      .tuple(
        fc.constantFrom('p', 'b', 'div', 'a', 'td', 'ul', 'li', 'x-y', 'title', 'template', 'pre'),
        fc.constantFrom(
          '',
          ' style="display:none"',
          ' href="https://WORD.example"',
          ' hidden',
          ' class="x"',
        ),
        fc.array(tie('node'), { maxLength: 4 }),
        fc.constantFrom('', 'close'),
      )
      .map(
        ([tag, attribute, inner, close]) =>
          `<${tag}${attribute}>${inner.join('')}${close === '' ? '' : `</${tag}>`}`,
      ),
  ),
}));

it('never drops text or a link target of an HTML email', () => {
  fc.assert(
    fc.property(markup.node, (source) => {
      let count = 0;
      const html = source.replace(/WORD/gu, () => `w${count++}q`);
      const body = mailBody(html, 'html', MAIL_TEXT).body;
      const shown = body.parts.map(({ text, link }) => `${text}\n${link ?? ''}`).join('\n');
      for (const [word] of html.matchAll(/w\d+q/gu)) expect(shown).toContain(word);
      expect(
        parseConnectorActionSummary(
          JSON.parse(JSON.stringify(summarize({ body: html, is_html: true }))),
        ),
      ).toEqual(summarize({ body: html, is_html: true }));
    }),
    { numRuns: 400 },
  );
});

it('never drops a recipient, whatever recipient key, shape or separator carries it', () => {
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
          expect(value).not.toMatch(/\p{Cs}/u);
          expect(value.replace(/\n/gu, '')).not.toMatch(
            /[\p{Cc}\p{Zl}\p{Zp}\u061c\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/u,
          );
          if (field.key !== 'body') expect(value).not.toContain('\n');
          if (field.key === 'to') expect(value).not.toMatch(/\p{Cf}/u);
        }
      for (const part of summary?.actions[0]?.mail?.bodies.flatMap(({ parts }) => parts) ?? [])
        expect(part.text.replace(/\n/gu, '')).not.toMatch(
          /[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\u061c\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/u,
        );
      const rest = summary?.actions[0]?.fields.filter(({ key }) => key === 'to') ?? [];
      for (const field of rest) expect(field.values.join('').replace(/\s/gu, '')).not.toBe('');
      expect(parseConnectorActionSummary(JSON.parse(JSON.stringify(summary)))).toEqual(summary);
    }),
  );
});
