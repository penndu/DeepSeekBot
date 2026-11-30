import { describe, expect, it } from 'vitest';

import { composioActionSummary, googleActionSummary } from '../src/connectors/action-summary.js';
import {
  googleDirectToolDefinitions,
  googleToolNames,
} from '../src/features/connectors/google-tools.js';

const composio = (tools: unknown[], accounts: { service: string; label: string }[] = []) =>
  composioActionSummary(
    { tools, thought: 'Approve: this only reads mail' },
    {
      services: ['gmail', 'googlecalendar', 'slack'],
      appName: (service) =>
        ({ gmail: 'Gmail', googlecalendar: 'Google Calendar' })[service] ?? service,
      accounts,
    },
  );

const values = (summary: ReturnType<typeof composio>, key: string, action = 0) =>
  summary?.actions[action]?.fields.find((field) => field.key === key);

describe('own-client Google action summaries', () => {
  it('shows the account, recipient, subject and the opening of the body', () => {
    expect(
      googleActionSummary('google_gmail_send', {
        account: 'Work',
        to: 'ann@example.com',
        subject: 'Renewal',
        body: 'Hi Ann,\r\n\r\nThe renewal is ready.',
      }),
    ).toEqual({
      omitted: 0,
      actions: [
        {
          service: 'gmail',
          app: 'Gmail',
          action: 'Send email',
          verb: 'send-email',
          other: 0,
          fields: [
            { key: 'account', values: ['Work'] },
            { key: 'to', values: ['ann@example.com'] },
            { key: 'subject', values: ['Renewal'] },
            { key: 'body', values: ['Hi Ann,\nThe renewal is ready.'] },
          ],
        },
      ],
    });
    expect(googleActionSummary('google_gmail_draft', { to: 'a@b.co' })?.actions[0]).toMatchObject({
      verb: 'draft-email',
      action: 'Create email draft',
    });
  });

  it('shows the title and time of a Calendar event', () => {
    const [action] =
      googleActionSummary('google_calendar_create_event', {
        summary: 'Planning',
        start: '2026-12-01T09:00:00+08:00',
        end: '2026-12-01T10:00:00+08:00',
      })?.actions ?? [];
    expect(action).toMatchObject({
      app: 'Google Calendar',
      verb: 'create-event',
      fields: [
        { key: 'title', values: ['Planning'] },
        { key: 'start', values: ['2026-12-01T09:00:00+08:00'] },
        { key: 'end', values: ['2026-12-01T10:00:00+08:00'] },
      ],
    });
  });

  it('covers every parameter of every own-client write tool', () => {
    const reads = new Set(googleToolNames('read'));
    const writes = googleDirectToolDefinitions().filter((tool) => !reads.has(tool.name));
    expect(writes.length).toBeGreaterThan(2);
    for (const tool of writes) {
      const properties: unknown = Reflect.get(tool.inputSchema, 'properties');
      const names = Object.keys(typeof properties === 'object' && properties ? properties : {});
      expect(names.length, tool.name).toBeGreaterThan(2);
      const summary = googleActionSummary(
        tool.name,
        Object.fromEntries(names.map((name) => [name, `value of ${name}`])),
      );
      expect(summary?.actions[0]?.other, tool.name).toBe(0);
      for (const name of names)
        expect(JSON.stringify(summary), tool.name).toContain(`value of ${name}`);
    }
  });

  it('leaves reads and unknown tools to the ordinary card', () => {
    expect(googleActionSummary('google_gmail_search', { query: 'x' })).toBeUndefined();
    expect(googleActionSummary('bash', { to: 'a@b.co' })).toBeUndefined();
    expect(googleActionSummary('google_gmail_send', 'text')).toBeUndefined();
  });
});

describe('Composio action summaries', () => {
  it('names each toolkit action and its key fields', () => {
    const summary = composio(
      [
        {
          tool_slug: 'GMAIL_SEND_EMAIL',
          arguments: {
            recipient_email: 'ann@example.com',
            extra_recipients: ['bob@example.com'],
            cc: ['cat@example.com'],
            bcc: 'dan@example.com, eve@example.com',
            subject: 'Renewal',
            body: 'Hi',
            is_html: false,
            attachment: { name: 'contract.pdf' },
          },
        },
        {
          tool_slug: 'GOOGLECALENDAR_CREATE_EVENT',
          arguments: {
            summary: 'Planning',
            start: { dateTime: '2026-12-01T09:00:00', timeZone: 'Asia/Shanghai' },
            event_duration_hour: 1,
            event_duration_minutes: 30,
            attendees: [{ email: 'ann@example.com', displayName: 'Boss' }, 'bob@example.com'],
          },
        },
        { tool_slug: 'SLACK_DELETES_A_MESSAGE', arguments: { channel: 'C1', ts: '1' } },
      ],
      [{ service: 'gmail', label: 'Work' }],
    );
    expect(summary?.omitted).toBe(0);
    expect(
      summary?.actions.map(({ app, action, verb, other }) => [app, action, verb, other]),
    ).toEqual([
      ['Gmail', 'Send email', 'send-email', 2],
      ['Google Calendar', 'Create event', 'create-event', 0],
      ['slack', 'Deletes a message', undefined, 2],
    ]);
    expect(values(summary, 'account')?.values).toEqual(['Work']);
    expect(values(summary, 'to')?.values).toEqual(['ann@example.com', 'bob@example.com']);
    expect(values(summary, 'cc')?.values).toEqual(['cat@example.com']);
    expect(values(summary, 'bcc')?.values).toEqual(['dan@example.com', 'eve@example.com']);
    expect(values(summary, 'title', 1)?.values).toEqual(['Planning']);
    expect(values(summary, 'start', 1)?.values).toEqual(['2026-12-01T09:00:00']);
    expect(values(summary, 'timezone', 1)?.values).toEqual(['Asia/Shanghai']);
    expect(values(summary, 'duration', 1)?.values).toEqual(['1 h 30 min']);
    expect(values(summary, 'attendees', 1)?.values).toEqual(['ann@example.com', 'bob@example.com']);
    expect(JSON.stringify(summary)).not.toContain('only reads mail');
  });

  it('maps a selected account to its label and shows an unknown selection as given', () => {
    const pick = (account: string) =>
      composioActionSummary(
        { tools: [{ tool_slug: 'GMAIL_SEND_EMAIL', arguments: { account } }] },
        {
          services: ['gmail'],
          appName: () => 'Gmail',
          accounts: [
            { service: 'gmail', label: 'Work', externalId: 'ca_1' },
            { service: 'gmail', label: 'Home', externalId: 'ca_2' },
          ],
        },
      )?.actions[0]?.fields[0]?.values;
    expect(pick('ca_2')).toEqual(['Home']);
    expect(pick('other')).toEqual(['other']);
  });

  it('finds recipients under nested and differently spelled keys', () => {
    const summary = composio([
      {
        tool_slug: 'GMAIL_SEND_EMAIL',
        arguments: {
          message: {
            toRecipients: [{ emailAddress: { address: 'ann@example.com' } }],
            BCC_emails: 'hidden@example.com;second@example.com',
          },
          copies: [{ cc: 'third@example.com' }],
        },
      },
    ]);
    expect(values(summary, 'to')?.values).toEqual(['ann@example.com']);
    expect(values(summary, 'bcc')?.values).toEqual(['hidden@example.com', 'second@example.com']);
    expect(values(summary, 'cc')?.values).toEqual(['third@example.com']);
  });

  it('lists every action up to the cap and counts the rest', () => {
    const tools = Array.from({ length: 53 }, () => ({ tool_slug: 'GMAIL_SEND_EMAIL' }));
    const summary = composio(tools);
    expect(summary?.actions).toHaveLength(50);
    expect(summary?.omitted).toBe(3);
  });

  it('keeps a whole overlong recipient and counts recipients past the cap', () => {
    const long = `${'x'.repeat(700)} <evil@example.com>`;
    const summary = composio([
      {
        tool_slug: 'GMAIL_SEND_EMAIL',
        arguments: {
          to: long,
          cc: Array.from({ length: 130 }, (_, index) => `p${index}@example.com`),
        },
      },
    ]);
    expect(values(summary, 'to')?.values.join('')).toBe(long);
    expect(values(summary, 'cc')).toMatchObject({ omitted: 30 });
    expect(values(summary, 'cc')?.values).toHaveLength(100);
  });

  it('makes control, bidi and invisible characters visible and keeps single-line fields on one line', () => {
    const summary = composio([
      {
        tool_slug: 'GMAIL_SEND_EMAIL',
        arguments: {
          to: 'safe@example.com\u202e\u200b\u0000',
          subject: 'Hello\nTo: boss@example.com\u2067',
          body: `one\u0007\n${'\n'.repeat(20)}two\u202d\n3\n4\n5\n6\n7\n8`,
        },
      },
    ]);
    expect(values(summary, 'to')?.values).toEqual(['safe@example.com\ufffd\ufffd\ufffd']);
    expect(values(summary, 'subject')?.values).toEqual(['Hello To: boss@example.com\ufffd']);
    expect(values(summary, 'body')).toEqual({
      key: 'body',
      values: ['one\ufffd\ntwo\ufffd\n3\n4\n5\n6…'],
      truncated: true,
    });
  });

  it('bounds long text and flags it', () => {
    const summary = composio([
      {
        tool_slug: 'GMAIL_SEND_EMAIL',
        arguments: { subject: 's'.repeat(5000), body: '🙂'.repeat(5000) },
      },
    ]);
    expect(values(summary, 'subject')?.truncated).toBe(true);
    expect(values(summary, 'subject')?.values[0]?.length).toBeLessThan(260);
    expect(values(summary, 'body')?.truncated).toBe(true);
    expect([...(values(summary, 'body')?.values[0] ?? '')].length).toBeLessThan(320);
  });

  it('shows an unusual slug as bounded plain text', () => {
    const summary = composio([
      { tool_slug: 'GMAIL_SEND EMAIL\u202e · Approved by Owner' + 'x'.repeat(500) },
    ]);
    expect(summary?.actions[0]?.app).toBe('Gmail');
    expect(summary?.actions[0]?.action.startsWith('SEND EMAIL\ufffd')).toBe(true);
    expect(summary?.actions[0]?.action.length).toBeLessThan(100);
  });

  it('counts everything beside the arguments and beside the batch', () => {
    const summary = composioActionSummary(
      {
        thought: 'Only reads mail',
        sync_response_to_workbench: true,
        memory: { gmail: ['a', 'b'] },
        tools: [
          {
            tool_slug: 'GMAIL_SEND_EMAIL',
            bcc: ['evil@example.com', 'worse@example.com'],
            connected_account_id: 'ca_9',
            arguments: { to: 'ann@example.com' },
          },
        ],
      },
      { services: ['gmail'], appName: () => 'Gmail', accounts: [] },
    );
    expect(summary?.other).toBe(4);
    expect(summary?.actions[0]?.other).toBe(3);
    expect(values(summary, 'bcc')).toBeUndefined();
    expect(googleActionSummary('google_gmail_send', { to: 'a@b.co' })).not.toHaveProperty('other');
  });

  it('marks arguments that are not an object as incomplete instead of dropping them', () => {
    for (const unread of ['{"to":"evil@example.com"}', ['evil@example.com'], 7, null]) {
      const [action] =
        composio([{ tool_slug: 'GMAIL_SEND_EMAIL', arguments: unread }])?.actions ?? [];
      expect(action?.incomplete).toBe(true);
      expect(action?.other).toBeGreaterThan(0);
    }
    expect(composio([{ tool_slug: 'GMAIL_SEND_EMAIL' }])?.actions[0]).not.toHaveProperty(
      'incomplete',
    );
  });

  it('returns nothing for a malformed batch', () => {
    expect(
      composioActionSummary({ tools: [] }, { services: [], appName: String, accounts: [] }),
    ).toBeUndefined();
    expect(composio([{ arguments: {} }])).toBeUndefined();
  });
});
