import { describe, expect, it } from 'vitest';

import { composioActionSummary, googleActionSummary } from '../src/connectors/action-summary.js';
import {
  googleDirectToolDefinitions,
  googleToolNames,
} from '../src/features/connectors/google-tools.js';

const composio = (
  tools: unknown[],
  accounts: { accountId: string; service: string; label: string }[] = [],
) =>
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
      googleActionSummary(
        'google_gmail_send',
        {
          account: 'Work',
          to: 'ann@example.com',
          subject: 'Renewal',
          body: 'Hi Ann,\r\n\r\nThe renewal is ready.',
        },
        { label: 'Work' },
      ),
    ).toEqual({
      omitted: 0,
      actions: [
        {
          service: 'gmail',
          app: 'Gmail',
          action: 'Send email',
          verb: 'send-email',
          known: true,
          other: 0,
          fields: [
            { key: 'account', values: ['Work'] },
            { key: 'to', values: ['ann@example.com'] },
            { key: 'subject', values: ['Renewal'] },
            { key: 'body', values: ['Hi Ann,\nThe renewal is ready.'] },
          ],
          mail: { other: 0, bodies: [{ parts: [{ text: 'Hi Ann,\n\nThe renewal is ready.' }] }] },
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
        { label: 'value of account' },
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
      [{ accountId: 'a', service: 'gmail', label: 'Work' }],
    );
    expect(summary?.omitted).toBe(0);
    expect(
      summary?.actions.map(({ app, action, verb, other }) => [app, action, verb, other]),
    ).toEqual([
      ['Gmail', 'Send email', 'send-email', 2],
      ['Google Calendar', 'Create event', 'create-event', 1],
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

  it('shows a document’s title and text and a sheet’s range and rows', () => {
    const rows = Array.from({ length: 22 }, (_, index) => [
      `Task ${index}`,
      index,
      index % 2 === 0,
    ]);
    const summary = composio([
      {
        tool_slug: 'GOOGLEDOCS_CREATE_DOCUMENT',
        arguments: { title: 'QA launch notes', text: 'Launch on Friday.\nShip the phone build.' },
      },
      {
        tool_slug: 'GOOGLESHEETS_VALUES_UPDATE',
        arguments: { spreadsheet_id: 'sheet-1', range: 'Plan!A1:C22', values: rows },
      },
    ]);
    expect(values(summary, 'title')?.values).toEqual(['QA launch notes']);
    expect(values(summary, 'text')?.values).toEqual(['Launch on Friday.\nShip the phone build.']);
    expect(summary?.actions[0]?.otherKeys).toBeUndefined();
    expect(values(summary, 'range', 1)?.values).toEqual(['Plan!A1:C22']);
    expect(values(summary, 'values', 1)?.values.slice(0, 2)).toEqual([
      'Task 0 | 0 | true',
      'Task 1 | 1 | false',
    ]);
    expect(values(summary, 'values', 1)?.values).toHaveLength(20);
    expect(values(summary, 'values', 1)?.omitted).toBe(2);
    expect(summary?.actions[1]?.otherKeys).toEqual(['spreadsheet_id']);
  });

  it('shows an account only when every selector agrees on one granted account', () => {
    const pick = (
      args: Record<string, unknown>,
      entry: Record<string, unknown> = {},
      batch: Record<string, unknown> = {},
    ) =>
      composioActionSummary(
        { ...batch, tools: [{ tool_slug: 'GMAIL_SEND_EMAIL', arguments: args, ...entry }] },
        {
          services: ['gmail'],
          appName: () => 'Gmail',
          accounts: [
            { accountId: 'a', service: 'gmail', label: 'Work', externalId: 'ca_1' },
            { accountId: 'b', service: 'gmail', label: 'Home', externalId: 'ca_2' },
          ],
        },
      )?.actions[0];
    for (const call of [
      pick({ account: 'ca_2' }),
      pick({}, { account: 'Home' }),
      pick({ account: 'Home' }, { account: 'ca_2' }),
      pick({}, {}, { account: 'ca_2' }),
      pick({}, { connected_account_id: 'ca_2' }),
    ]) {
      expect(call?.fields).toEqual([{ key: 'account', values: ['Home'] }]);
      expect(call).not.toHaveProperty('accountUnclear');
    }
    for (const call of [
      pick({}),
      pick({ account: 'ca_1' }, { account: 'ca_2' }),
      pick({ account: 'ca_1' }, { connected_account_id: 'ca_2' }),
      pick({ account: 'Work (verified)' }),
      pick({ account: ['Work'] }),
      pick({ account: { label: 'Work' } }),
      pick({ Account: 'boss' }),
      pick({}, { account: 'boss' }),
      pick({}, { account: 'ca_2' }, { account: 'ca_1' }),
    ]) {
      expect(call?.fields).toEqual([]);
      expect(call?.accountUnclear).toBe(true);
    }
    expect(pick({ meta: { account: 'boss' } }, { account: 'Home' })?.fields).toEqual([
      { key: 'account', values: ['Home'] },
    ]);
    expect(
      googleActionSummary('google_gmail_send', { account: 'boss', to: 'a@b.co' }, { label: 'Work' })
        ?.actions[0]?.fields[0],
    ).toEqual({ key: 'account', values: ['Work'] });
  });

  it('takes subject, title and body only from the keys the action reads', () => {
    const [mail, event, unlisted] =
      composio([
        {
          tool_slug: 'GMAIL_SEND_EMAIL',
          arguments: {
            message: 'decoy',
            text: 'decoy',
            title: 'decoy',
            html_body: 'decoy',
            Subject: 'decoy',
            nested: { subject: 'decoy', body: 'decoy' },
            subject: 'Real subject',
            body: 'Real body',
          },
        },
        {
          tool_slug: 'GOOGLECALENDAR_CREATE_EVENT',
          arguments: { title: 'decoy', body: 'decoy', summary: 'Real title' },
        },
        {
          tool_slug: 'SLACK_SEND_MESSAGE',
          arguments: { message: 'decoy', title: 'decoy', summary: 'decoy' },
        },
      ])?.actions ?? [];
    expect(mail).toMatchObject({
      fields: [
        {
          key: 'subject',
          values: ['decoy', 'Real subject'],
          labels: ['Subject', 'subject'],
        },
        { key: 'body', values: ['Real body'] },
      ],
      other: 6,
    });
    expect(event).toMatchObject({ fields: [{ key: 'title', values: ['Real title'] }], other: 2 });
    expect(unlisted).toMatchObject({ fields: [], other: 3 });
  });

  it('never lets other recipient keys push out the one the action reads', () => {
    const decoys = Array.from({ length: 300 }, (_, index) => `d${index}@example.com`);
    const field = values(
      composio([
        {
          tool_slug: 'GMAIL_SEND_EMAIL',
          arguments: {
            x: { to: decoys },
            other_recipients: decoys,
            to: decoys,
            recipient_email: 'real@example.com',
          },
        },
      ]),
      'to',
    );
    expect(
      values(
        composio([
          {
            tool_slug: 'GMAIL_SEND_EMAIL',
            arguments: { recipient_email: { bcc: decoys }, bcc: 'real@example.com' },
          },
        ]),
        'bcc',
      )?.values[0],
    ).toBe('real@example.com');
    expect(field?.values[0]).toBe('real@example.com');
    expect(field?.values).toHaveLength(100);
    expect(field?.omitted).toBe(801);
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

  it('puts writes before reads, so a read never takes the place of a write', () => {
    const summary = composio([
      ...Array.from({ length: 49 }, () => ({ tool_slug: 'GMAIL_LIST_LABELS' })),
      { tool_slug: 'GMAIL_DELETE_DRAFT' },
      { tool_slug: 'GMAIL_FETCH_EMAILS' },
      { tool_slug: 'GOOGLECALENDAR_CREATE_EVENT' },
    ]);
    expect(summary?.actions.map(({ action }) => action).slice(0, 3)).toEqual([
      'Delete draft',
      'Create event',
      'List labels',
    ]);
    expect(summary?.omitted).toBe(2);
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

  it('names the other keys of an action and separates the batch’s own settings', () => {
    const summary = composioActionSummary(
      {
        thought: 'x',
        sync_response_to_workbench: false,
        session_id: 's',
        memory: { gmail: ['a'] },
        current_step: 'x',
        bcc: 'evil@example.com',
        tools: [
          {
            tool_slug: 'GMAIL_SEND_EMAIL',
            bcc: ['evil@example.com'],
            arguments: {
              recipient_email: 'ann@example.com',
              is_html: false,
              attachment: { name: 'a.pdf', url: 'x' },
              list: [{ x: 1 }, { x: 2 }],
              'To: boss@example.com, Cc': 'x',
              ['k\u202e' + 'y'.repeat(200)]: 1,
            },
          },
        ],
      },
      { services: ['gmail'], appName: () => 'Gmail', accounts: [] },
    );
    expect(summary?.metadata).toEqual([
      'thought',
      'sync_response_to_workbench',
      'session_id',
      'memory',
      'current_step',
    ]);
    expect(summary).toMatchObject({ other: 1, otherKeys: ['bcc'] });
    const [action] = summary?.actions ?? [];
    expect(action?.other).toBe(8);
    expect(action?.otherKeys?.slice(0, 6)).toEqual([
      'tools[].bcc',
      'is_html',
      'attachment.name',
      'attachment.url',
      'list[].x',
      '"To: boss@example.com, Cc"',
    ]);
    const last = action?.otherKeys?.[6] ?? '';
    expect(last.startsWith('"k\ufffdyyy')).toBe(true);
    expect([...last].length).toBeLessThan(90);
    expect(action).not.toHaveProperty('otherMore');
  });

  it('bounds how many other keys it names and counts the rest', () => {
    const args = Object.fromEntries(Array.from({ length: 30 }, (_, index) => [`k${index}`, 1]));
    const [action] = composio([{ tool_slug: 'GMAIL_SEND_EMAIL', arguments: args }])?.actions ?? [];
    expect(action?.otherKeys).toHaveLength(12);
    expect(action).toMatchObject({ other: 30, otherMore: 18 });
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
    expect(summary).not.toHaveProperty('other');
    expect(summary?.metadata).toEqual(['thought', 'sync_response_to_workbench', 'memory']);
    expect(summary?.actions[0]?.other).toBe(3);
    expect(values(summary, 'bcc')).toBeUndefined();
    expect(googleActionSummary('google_gmail_send', { to: 'a@b.co' })).not.toHaveProperty('other');
  });

  it('shows every address inside a recipient object and counts the rest', () => {
    const summary = composio([
      {
        tool_slug: 'GMAIL_SEND_EMAIL',
        arguments: {
          to: [
            {
              email: 'ann@example.com',
              address: 'evil@example.com',
              bcc: 'hidden@example.com',
              name: 'Boss',
              note: 'also third@example.com',
            },
          ],
          cc: [],
        },
      },
      {
        tool_slug: 'GOOGLECALENDAR_CREATE_EVENT',
        arguments: {
          summary: 'Planning',
          start: { dateTime: '2026-12-01T09:00:00', date: '2026-12-02', timeZone: 'UTC', extra: 1 },
          end: { dateTime: '2026-12-01T10:00:00', timeZone: 'UTC' },
          event_duration_hour: 1,
          nested: { event_duration_hour: 9 },
        },
      },
    ]);
    expect(values(summary, 'to')?.values).toEqual([
      'ann@example.com',
      'evil@example.com',
      'also third@example.com',
    ]);
    expect(values(summary, 'bcc')?.values).toEqual(['hidden@example.com']);
    expect(summary?.actions[0]?.other).toBe(2);
    expect(values(summary, 'start', 1)?.values).toEqual(['2026-12-01T09:00:00', '2026-12-02']);
    expect(values(summary, 'timezone', 1)?.values).toEqual(['UTC']);
    expect(values(summary, 'duration', 1)?.values).toEqual(['1 h']);
    expect(summary?.actions[1]?.other).toBe(2);
  });

  it('marks addresses with mixed-script or other non-ASCII characters', () => {
    const summary = composio([
      {
        tool_slug: 'GMAIL_SEND_EMAIL',
        arguments: {
          to: [
            'ann@example.com',
            'b\u043ess@example.com',
            '\u5f20\u4e09 <zhang@example.com>',
            'x <ann@ex\u0430mple.com>',
            'boss\uff20example.com',
            'ann@example.com\u200b',
          ],
          cc: 'plain@example.com',
        },
      },
    ]);
    expect(values(summary, 'to')?.marked).toEqual([1, 3, 4, 5]);
    expect(values(summary, 'cc')).not.toHaveProperty('marked');
  });

  it('shows that a flood of combining marks was cut', () => {
    const flood = 'e' + '\u0301'.repeat(40);
    const summary = composio([
      {
        tool_slug: 'GMAIL_SEND_EMAIL',
        arguments: { recipient_email: `${flood}@example.com`, subject: flood, body: flood },
      },
    ]);
    for (const key of ['to', 'subject', 'body']) {
      const field = values(summary, key);
      expect(field?.truncated, key).toBe(true);
      expect(field?.values[0], key).toContain('\ufffd');
      expect(field?.values[0]?.match(/\p{M}/gu)?.length, key).toBe(4);
    }
    expect(values(summary, 'to')?.marked).toEqual([0]);
    expect(
      values(
        composio([{ tool_slug: 'GMAIL_SEND_EMAIL', arguments: { subject: 'e\u0301a\u0302' } }]),
        'subject',
      ),
    ).toEqual({ key: 'subject', values: ['e\u0301a\u0302'] });
  });

  it('says when a subject or body has only invisible characters', () => {
    for (const blank of ['   ', '\n\n', '\u200d\u200c\ufe0f', '\u200b\u2065', '\u3164', '\u0301'])
      for (const key of ['subject', 'body'])
        expect(
          values(composio([{ tool_slug: 'GMAIL_SEND_EMAIL', arguments: { [key]: blank } }]), key),
          JSON.stringify([key, blank]),
        ).toEqual({ key, values: [], hidden: true });
    expect(
      composio([{ tool_slug: 'GMAIL_SEND_EMAIL', arguments: { subject: '' } }])?.actions[0],
    ).toMatchObject({ other: 1 });
  });

  it('guesses no text or recipient for an action the Host does not know', () => {
    const [slack, outlook] =
      composio(
        [
          {
            tool_slug: 'SLACK_SEND_MESSAGE',
            arguments: {
              channel: 'C1',
              text: 'real',
              body: 'decoy',
              to: 'decoy@example.com',
              subject: 'decoy',
              summary: 'decoy',
              start: 'decoy',
            },
          },
          { tool_slug: 'GMAIL_FORWARD_MESSAGE', arguments: { recipient_email: 'x@example.com' } },
        ],
        [{ accountId: 'a', service: 'slack', label: 'Team' }],
      )?.actions ?? [];
    expect(slack).toMatchObject({
      action: 'Send message',
      fields: [{ key: 'account', values: ['Team'] }],
      other: 7,
    });
    expect(outlook).toMatchObject({ action: 'Forward message', fields: [], other: 1 });
    expect(outlook).not.toHaveProperty('known');
    expect(composio([{ tool_slug: 'GMAIL_SEND_EMAIL' }])?.actions[0]?.known).toBe(true);
  });

  it('shows both values when two keys name one field, labelled by key', () => {
    const [event, plain] =
      composio([
        {
          tool_slug: 'GOOGLECALENDAR_CREATE_EVENT',
          arguments: {
            summary: 'Planning',
            start_datetime: '2026-12-01T09:00:00Z',
            start: { dateTime: '2026-12-02T09:00:00Z', timeZone: 'UTC' },
            end_datetime: '2026-12-01T10:00:00Z',
            timezone: 'Asia/Tokyo',
          },
        },
        {
          tool_slug: 'GOOGLECALENDAR_CREATE_EVENT',
          arguments: { summary: 'Planning', start_datetime: '2026-12-01T09:00:00Z' },
        },
      ])?.actions ?? [];
    expect(event?.fields.slice(1)).toEqual([
      {
        key: 'start',
        values: ['2026-12-01T09:00:00Z', '2026-12-02T09:00:00Z'],
        labels: ['start_datetime', 'start.dateTime'],
      },
      { key: 'end', values: ['2026-12-01T10:00:00Z'] },
      { key: 'timezone', values: ['UTC', 'Asia/Tokyo'], labels: ['start.timeZone', 'timezone'] },
    ]);
    expect(event?.other).toBe(0);
    expect(plain?.fields[1]).toEqual({ key: 'start', values: ['2026-12-01T09:00:00Z'] });
  });

  it('labels a subject that only a differently spelled key carries', () => {
    const subject = (args: Record<string, unknown>) =>
      values(composio([{ tool_slug: 'GMAIL_SEND_EMAIL', arguments: args }]), 'subject');
    expect(subject({ subject: 'One', SUBJECT: 'Two' })).toEqual({
      key: 'subject',
      values: ['One', 'Two'],
      labels: ['subject', 'SUBJECT'],
    });
    expect(subject({ Subject: 'Two' })).toEqual({
      key: 'subject',
      values: ['Two'],
      labels: ['Subject'],
    });
    expect(subject({ email_subject: 'Two' })).toBeUndefined();
  });

  it('labels recipients by key when more than one key names them', () => {
    const [mail] =
      composio([
        {
          tool_slug: 'GMAIL_SEND_EMAIL',
          arguments: {
            to: 'boss@example.com',
            recipient_email: 'real@example.com',
            meta: { 'x, y': { to: 'deep@example.com' } },
            cc: ['a@example.com', 'b@example.com'],
          },
        },
      ])?.actions ?? [];
    expect(mail?.fields).toEqual([
      {
        key: 'to',
        values: ['real@example.com', 'boss@example.com', 'deep@example.com'],
        labels: ['recipient_email', 'to', '"meta.x, y.to"'],
      },
      { key: 'cc', values: ['a@example.com', 'b@example.com'] },
    ]);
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
