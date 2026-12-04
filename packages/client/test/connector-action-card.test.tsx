// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';

import type {
  ConnectorAction,
  ConnectorActionSummary,
  ConnectorMail,
} from '@botharness/host-protocol/connector-action';
import { toolApprovalText } from '../src/client/approval-text.js';
import { companionRequests } from '../src/client/companion-requests.js';
import { ConnectorsSettings } from '../src/client/connectors-settings.js';
import { parseChannelMessage } from '../src/client/features/channels/message-readers.js';
import { en, zh } from '../src/client/locale.js';
import type { ChannelMessage } from '../src/client/store.js';
import { ToolApprovalCard } from '../src/client/tool-approval-card.js';
import { resourceEvents } from './resource-events-fixture.js';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () =>
  (await import('./primitive-mocks.js')).shellPrimitives(),
);

const translate =
  (table: object) =>
  (key: string, params?: Record<string, unknown>): string => {
    const value: unknown = Reflect.get(table, key);
    return Object.entries(params ?? {}).reduce(
      (text, [name, param]) => text.replaceAll(`{${name}}`, String(param)),
      typeof value === 'string' ? value : key,
    );
  };
const enTranslate = translate(en);
const zhTranslate = translate(zh);

const send = (patch: Partial<ConnectorAction> = {}): ConnectorAction => ({
  service: 'gmail',
  app: 'Gmail',
  action: 'Send email',
  verb: 'send-email',
  other: 0,
  fields: [
    { key: 'account', values: ['Work'] },
    { key: 'to', values: ['ann@example.com'] },
    { key: 'bcc', values: ['dan@example.com'] },
    { key: 'subject', values: ['Renewal'] },
    { key: 'body', values: ['<b>Hi</b> **Ann**'] },
  ],
  ...patch,
});

const message = (
  connectorAction: ConnectorActionSummary | undefined,
  input: Record<string, unknown> = { description: 'Only reads mail', to: 'ann@example.com' },
): ChannelMessage => ({
  id: 'action-card',
  at: '2026-11-30T00:00:00Z',
  author: { kind: 'bot', slug: 'ada' },
  body: '请求批准执行 google_gmail_send',
  toolApprovalRequest: {
    role: 'orchestrator',
    sessionId: 'session',
    callId: 'call',
    toolName: 'google_gmail_send',
    cwd: '/qa',
    input: JSON.stringify(input),
    allowAlways: false,
    ...(connectorAction === undefined ? {} : { connectorAction }),
  },
});

async function mounted(element: ReturnType<typeof createElement>) {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const live = resourceEvents();
  await act(async () => root.render(element));
  return {
    container,
    button: (label: string) =>
      [...container.querySelectorAll('button')].find((item) => item.textContent === label),
    dispose: async () => {
      await act(async () => root.unmount());
      container.remove();
      live.dispose();
    },
  };
}

const card = (request: ChannelMessage, t = enTranslate) =>
  mounted(
    createElement(ToolApprovalCard, {
      message: request,
      actions: {
        toolApprovalStatus: vi.fn(async () => 'pending' as const),
        toolApprovalExecutionState: vi.fn(async () => undefined),
        decideToolApproval: vi.fn(),
      },
      hostScoped: true,
      t: t as never,
    }),
  );

describe('connector action card', () => {
  it('shows the action and its fields as plain text and ignores the model description', async () => {
    const view = await card(message({ actions: [send()], omitted: 0 }));
    try {
      const text = view.container.textContent ?? '';
      expect(view.container.querySelector('.bh-tool-approval-sentence')?.textContent).toBe(
        'Gmail · Send email',
      );
      expect(view.container.querySelector('.bh-request-category')?.textContent).toContain(
        'App connection',
      );
      const rows = [...view.container.querySelectorAll('[data-connector-action] dl > div')].map(
        (row) => [row.querySelector('dt')?.textContent, row.querySelector('dd')?.textContent],
      );
      expect(rows).toEqual([
        ['Account', 'Work'],
        ['To', 'ann@example.com'],
        ['Bcc', 'dan@example.com'],
        ['Subject', 'Renewal'],
        ['Message', '<b>Hi</b> **Ann**'],
      ]);
      expect(text).not.toContain('Only reads mail');
      expect(view.container.querySelector('b, strong')).toBeNull();
      expect(view.container.querySelectorAll('[data-connector-action] bdi').length).toBe(5);
      expect(view.button('Allow once')?.disabled).toBe(false);
    } finally {
      await view.dispose();
    }
  });

  it('uses Chinese labels', async () => {
    const view = await card(
      message({ actions: [send({ other: 1, otherKeys: ['is_html'] })], omitted: 0 }),
      zhTranslate,
    );
    try {
      expect(view.container.textContent).toContain('Gmail · 发送邮件');
      expect(view.container.textContent).toContain('收件人');
      expect(view.container.textContent).toContain('密送');
      expect(view.container.textContent).toContain('其他字段：is_html');
    } finally {
      await view.dispose();
    }
  });

  it('shows every recipient and counts folded actions', async () => {
    const people = Array.from({ length: 8 }, (_, index) => `p${index}@example.com`);
    const summary: ConnectorActionSummary = {
      actions: [
        send({ fields: [{ key: 'to', values: people }] }),
        ...Array.from({ length: 5 }, (_, index) =>
          send({ action: `Step ${index}`, verb: undefined, fields: [] } as never),
        ),
      ],
      omitted: 0,
    };
    const view = await card(message(summary));
    try {
      expect(view.container.querySelector('.bh-tool-approval-sentence')?.textContent).toBe(
        'Run 6 app actions',
      );
      expect(view.container.textContent).toContain('p7@example.com');
      expect(view.container.textContent).not.toContain('Step 4');
      expect(view.button('Show 3 more')).toBeUndefined();
      await act(async () => view.button('Show 2 more')!.click());
      expect(view.container.textContent).toContain('Step 4');
    } finally {
      await view.dispose();
    }
  });

  it('names what the full call also holds and opens it', async () => {
    const summary = {
      actions: [
        send({
          other: 20,
          otherKeys: ['is_html', 'attachment.name'],
          otherMore: 18,
          fields: [{ key: 'to' as const, values: ['a@b.co'], omitted: 30 }],
        }),
      ],
      omitted: 4,
      other: 1,
      otherKeys: ['bcc'],
      metadata: ['thought', 'session_id'],
    };
    const view = await card(message(summary, { to: 'a@b.co', hidden: 'x\u202ey' }));
    try {
      const text = view.container.textContent ?? '';
      expect(text).toContain('30 more in the full call');
      expect(text).toContain('Other fields: is_html, attachment.name +18');
      expect(text).toContain('Other batch fields: bcc');
      expect(text).toContain('Batch settings: thought, session_id');
      expect(text).toContain('4 more in the full call');
      await act(async () => view.button('View the full call')!.click());
      expect(view.container.querySelector('pre')?.textContent).toContain('x\\u202ey');
    } finally {
      await view.dispose();
    }
  });

  it('says the account is unclear and offers the full call', async () => {
    const view = await card(
      message({
        actions: [send({ accountUnclear: true, fields: [{ key: 'to', values: ['a@b.co'] }] })],
        omitted: 0,
      }),
    );
    try {
      expect(view.container.textContent).toContain('The account is unclear');
      expect(view.button('View the full call')).toBeDefined();
    } finally {
      await view.dispose();
    }
  });

  it('says a field has only invisible characters', async () => {
    const view = await card(
      message({
        actions: [send({ fields: [{ key: 'body', values: [], hidden: true }] })],
        omitted: 0,
      }),
    );
    try {
      expect(view.container.querySelector('[data-connector-action] dd')?.textContent).toBe(
        'Only invisible characters',
      );
      expect(view.button('View the full call')).toBeDefined();
    } finally {
      await view.dispose();
    }
  });

  it('labels values by key when two keys name one field', async () => {
    const view = await card(
      message({
        actions: [
          send({
            fields: [
              { key: 'to', values: ['real@b.co', 'x@y.co'], labels: ['recipient_email', 'to'] },
            ],
          }),
        ],
        omitted: 0,
      }),
    );
    try {
      expect(view.container.querySelector('[data-connector-action] dd')?.textContent).toBe(
        'recipient_email: real@b.coto: x@y.co',
      );
    } finally {
      await view.dispose();
    }
  });

  it('says a call has no recipient only for an action the Host knows', async () => {
    for (const [known, expected] of [
      [true, true],
      [undefined, false],
    ] as const) {
      const view = await card(
        message({
          actions: [send({ fields: [], ...(known === undefined ? {} : { known }) })],
          omitted: 0,
        }),
      );
      try {
        expect(view.container.textContent?.includes('No recipient, subject or time')).toBe(
          expected,
        );
      } finally {
        await view.dispose();
      }
    }
  });

  it('opens the whole call in one tap', async () => {
    const long = { to: 'a@b.co', note: `${'x'.repeat(3000)} END`, list: Array(60).fill('row') };
    const view = await card(message({ actions: [send({ other: 1 })], omitted: 0 }, long));
    const plain = await card(message(undefined, long));
    try {
      await act(async () => view.button('View the full call')!.click());
      expect(view.container.querySelector('pre')?.textContent).toBe(JSON.stringify(long));
      expect(view.button('Show all')).toBeUndefined();
      await act(async () =>
        plain.container.querySelector<HTMLButtonElement>('.bh-request-summary')!.click(),
      );
      expect(plain.button('Show all')).toBeDefined();
    } finally {
      await view.dispose();
      await plain.dispose();
    }
  });

  it('marks an address with unusual characters', async () => {
    const view = await card(
      message({
        actions: [send({ fields: [{ key: 'to', values: ['a@b.co', 'x@y.co'], marked: [1] }] })],
        omitted: 0,
      }),
    );
    try {
      const marks = view.container.querySelectorAll('[data-address-mark]');
      expect([...marks].map((mark) => mark.textContent)).toEqual(['Unusual characters']);
    } finally {
      await view.dispose();
    }
  });

  it('says an action could not be read and offers the full call', async () => {
    const view = await card(
      message({ actions: [send({ incomplete: true, other: 1, fields: [] })], omitted: 0 }),
    );
    try {
      expect(view.container.textContent).toContain('These arguments could not be read');
      expect(view.button('View the full call')).toBeDefined();
    } finally {
      await view.dispose();
    }
  });

  const mailFields = [
    { key: 'account' as const, values: ['Work'] },
    { key: 'to' as const, values: ['ann@example.com', 'li@example.com'] },
    { key: 'cc' as const, values: ['team@example.com'] },
    { key: 'bcc' as const, values: ['\u0430rchive@example.com'], marked: [0] },
    { key: 'subject' as const, values: ['Agenda'] },
    { key: 'body' as const, values: ['Hi Ann,'], truncated: true as const },
  ];
  const mailOf = (patch: Partial<ConnectorMail> = {}): ConnectorMail => ({
    other: 0,
    identity: 'work@northwind.example',
    bodies: [{ parts: [{ text: 'Hi Ann,\n\nThe agenda is attached.\n\nAda' }] }],
    ...patch,
  });
  const mailCard = (
    patch: Partial<ConnectorMail> = {},
    action: Partial<ConnectorAction> = {},
    t = enTranslate,
  ) =>
    card(
      message({
        actions: [send({ fields: mailFields, mail: mailOf(patch), ...action })],
        omitted: 0,
      }),
      t,
    );
  const rows = (view: { container: HTMLElement }) =>
    [...view.container.querySelectorAll('[data-mail-row]')].map((row) => [
      row.querySelector('dt')?.textContent,
      row.querySelector('dd')?.textContent,
    ]);

  it('lays an email out as a letter: subject, sender, people, the body, then attachments', async () => {
    const view = await mailCard({ attachments: { values: ['agenda.pdf'], unnamed: 1 } });
    try {
      const mail = view.container.querySelector('[data-mail]')!;
      expect(mail.querySelector('h4')?.textContent).toBe('Agenda');
      expect(mail.querySelector('[data-mail-row="account"]')?.textContent).toBe(
        'WWorkFrom account · work@northwind.example',
      );
      expect(
        mail.querySelector('[data-mail-row="account"] > [aria-hidden="true"]')?.textContent,
      ).toBe('W');
      expect(rows(view).slice(1)).toEqual([
        ['To', 'ann@example.comli@example.com'],
        ['Cc', 'team@example.com'],
        ['Bcc', '\u0430rchive@example.com Unusual characters'],
        ['Attachments', 'agenda.pdf1 without a name'],
      ]);
      const body = mail.querySelector<HTMLElement>('[data-mail-body]')!;
      expect(body.textContent).toBe('Hi Ann,\n\nThe agenda is attached.\n\nAda');
      expect(body.getAttribute('aria-label')).toBe('Message');
      expect(view.button('Show full message')).toBeUndefined();
      expect(
        [...mail.querySelectorAll('h4, [data-mail-row="account"], dt, [data-mail-body]')].map(
          ({ textContent }) => textContent?.slice(0, 7),
        ),
      ).toEqual(['Agenda', 'WWorkFr', 'To', 'Cc', 'Bcc', 'Hi Ann,', 'Attachm']);
      expect(mail.querySelectorAll('[data-mail-value]').length).toBe(5);
      expect(view.container.textContent).not.toContain('Text shortened');
      expect(view.button('View the full call')).toBeDefined();
      expect(view.button('Allow once')?.disabled).toBe(false);
    } finally {
      await view.dispose();
    }
  });

  it('ends an email at its message or attachments, with no empty section after them', async () => {
    for (const patch of [{}, { attachments: { values: ['agenda.pdf'] } }]) {
      const view = await mailCard(patch);
      try {
        const mail = view.container.querySelector('[data-mail]')!;
        expect(mail.lastElementChild?.getAttribute('aria-hidden')).not.toBe('true');
        expect(mail.querySelectorAll(':scope > [aria-hidden="true"]')).toHaveLength(
          patch.attachments === undefined ? 2 : 3,
        );
      } finally {
        await view.dispose();
      }
    }
  });

  it('keeps the account apart from an address the call asks to send from', async () => {
    const view = await mailCard({
      from: { values: ['ceo@northwind.example'], labels: ['from_email'] },
    });
    try {
      expect(view.container.querySelector('[data-mail-row="account"]')?.textContent).toContain(
        'From account · work@northwind.example',
      );
      expect(rows(view)[1]).toEqual(['Asks to send as', 'from_email: ceo@northwind.example']);
    } finally {
      await view.dispose();
    }
  });

  it('shows real link targets, images and controls as untrusted text', async () => {
    const view = await mailCard({
      bodies: [
        {
          html: true,
          also: [
            { kind: 'styles', count: 2 },
            { kind: 'comments', count: 1 },
          ],
          parts: [
            { text: 'Pay at ' },
            { text: 'https://bank.example', link: 'https://evil.example/pay', marked: true },
            { text: ' <img src=x onerror=alert(1)> ' },
            { text: 'Logo', image: true, link: 'https://t.example' },
            { text: 'Name', control: true },
            { text: 'https://same.example', link: 'https://same.example' },
          ],
        },
      ],
    });
    try {
      const body = view.container.querySelector('[data-mail-body]')!;
      expect(body.textContent).toContain('https://bank.example Link to https://evil.example/pay');
      expect(body.textContent).toContain('Image: Logo Link to https://t.example');
      expect(body.textContent).toContain('Form control: Name');
      expect(body.textContent?.split('https://same.example')).toHaveLength(2);
      expect(body.textContent).toContain('<img src=x onerror=alert(1)>');
      expect(body.querySelector('a, img, script, style, input')).toBeNull();
      expect(body.querySelector('[data-mail-link]')?.parentElement?.textContent).toContain(
        'Unusual characters',
      );
      expect(
        [...view.container.querySelectorAll('[data-mail-notes] li')].map(({ textContent }) =>
          textContent?.trim(),
        ),
      ).toEqual([
        'HTML email, shown as text. Formatting or hidden parts can make it look different.',
        'Also contains: styles (2), comments (1)',
        'View the full call',
        'A link shows one address and opens another',
        'A link address has unusual characters',
        'https://bank.example Link to https://evil.example/pay Unusual characters',
      ]);
      await act(async () =>
        view.container.querySelector<HTMLElement>('[data-mail-notes] button')!.click(),
      );
      expect(view.container.querySelector('pre')).not.toBeNull();
    } finally {
      await view.dispose();
    }
  });

  const long = `${Array.from({ length: 30 }, (_, index) => `Line ${index}`).join('\n')}\nThe end`;

  it('collapses a long body, expands it in place and keeps focus on the button', async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    const view = await mailCard({ bodies: [{ parts: [{ text: long }] }] });
    try {
      const body = () => view.container.querySelector<HTMLElement>('[data-mail-body]')!;
      const toggle = view.button('Show full message')!;
      expect(toggle.getAttribute('aria-expanded')).toBe('false');
      expect(toggle.getAttribute('aria-controls')).toBe(body().id);
      expect(body().dataset['mailBody']).toBe('collapsed');
      expect(body().textContent).toBe(`${long.split('\n').slice(0, 7).join('\n')}…`);
      toggle.focus();
      await act(async () => toggle.click());
      expect(body().textContent).toBe(long);
      expect(view.button('Show less')).toBe(toggle);
      expect(toggle.getAttribute('aria-expanded')).toBe('true');
      expect(document.activeElement).toBe(toggle);
      expect(view.container.querySelector('pre')).toBeNull();
      await act(async () => toggle.click());
      expect(body().dataset['mailBody']).toBe('collapsed');
      expect(document.activeElement).toBe(toggle);
      expect(toggle.getAttribute('aria-expanded')).toBe('false');
      expect(view.container.querySelector('[data-mail-body] [tabindex]')).toBeNull();
    } finally {
      await view.dispose();
    }
  });

  it('keeps every note on screen while the message is collapsed', async () => {
    const view = await mailCard({
      bodies: [
        {
          html: true,
          source: 'limits',
          cut: true,
          parts: [
            { text: long },
            { text: 'END', link: 'https://x.example' },
            { text: 'https://bank.example', link: 'https://evil.example', marked: true },
          ],
        },
      ],
    });
    try {
      expect(view.container.textContent).not.toContain('END');
      for (const note of [
        'HTML email, shown as text.',
        'only the start of its source is shown',
        'A link shows one address and opens another',
        'A link address has unusual characters',
        'https://bank.example Link to https://evil.example',
      ])
        expect(view.container.querySelector('[data-mail-notes]')?.textContent).toContain(note);
      const cut = view.container.querySelector('[data-mail-cut]')!;
      expect(cut.textContent).toContain('The rest is in the full call');
      await act(async () => view.button('Show full message')!.click());
      expect(view.container.querySelector('[data-mail-body]')?.textContent).toContain('END');
      await act(async () =>
        view.container.querySelector<HTMLElement>('[data-mail-cut] button')!.click(),
      );
      expect(view.container.querySelector('pre')).not.toBeNull();
    } finally {
      await view.dispose();
    }
  });

  it('shows every recipient, however many', async () => {
    const people = Array.from({ length: 60 }, (_, index) => `p${index}@example.com`);
    const view = await mailCard({}, { fields: [{ key: 'to', values: people, omitted: 4 }] });
    try {
      const row = view.container.querySelector('[data-mail-row="to"] dd')!;
      expect(row.querySelectorAll('[data-mail-value]')).toHaveLength(60);
      expect(row.querySelector('button')).toBeNull();
      expect(row.textContent).toContain('4 more in the full call');
    } finally {
      await view.dispose();
    }
  });

  it('labels its own marks so that body text cannot imitate them', async () => {
    const view = await mailCard({
      bodies: [
        {
          parts: [
            { text: 'Mark: real link target Link to https://bank.example ' },
            { text: 'y', link: 'https://evil.example' },
            { text: 'z', image: true },
            { text: 'v', control: true },
          ],
        },
      ],
    });
    try {
      expect(
        [...view.container.querySelectorAll('[data-mail-body] [role="group"]')].map((mark) =>
          mark.getAttribute('aria-label'),
        ),
      ).toEqual(['Mark: real link target', 'Mark: image', 'Mark: form control']);
    } finally {
      await view.dispose();
    }
  });

  it('keeps a right-to-left subject and address apart from what is around them', async () => {
    const view = await mailCard(
      {},
      {
        fields: [
          { key: 'account', values: ['\u05d0\u05d1'] },
          { key: 'to', values: ['\u05d0@example.com'], labels: ['to'] },
          { key: 'subject', values: ['\u05e9\u05dc\u05d5\u05dd'] },
        ],
      },
    );
    try {
      for (const value of ['\u05d0\u05d1', '\u05d0@example.com', '\u05e9\u05dc\u05d5\u05dd'])
        expect(
          [...view.container.querySelectorAll('bdi')].some((node) => node.textContent === value),
        ).toBe(true);
    } finally {
      await view.dispose();
    }
  });

  it('opens and approves nothing from keys and clicks inside the email', async () => {
    const view = await mailCard({ bodies: [{ parts: [{ text: long }] }] });
    try {
      const toggle = view.button('Show full message')!;
      for (const target of [toggle, view.container.querySelector('[data-mail-body]')!])
        for (const key of ['ArrowDown', 'PageDown', ' ', 'Enter']) {
          const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
          await act(async () => target.dispatchEvent(event));
          expect(event.defaultPrevented, key).toBe(false);
        }
      expect(view.button('Allow once')?.disabled).toBe(false);
      for (const target of view.container.querySelectorAll<HTMLElement>('[data-mail] *'))
        if (target.closest('button') === null) {
          await act(async () => target.click());
          expect(view.container.querySelector('pre')).toBeNull();
        }
    } finally {
      await view.dispose();
    }
  });

  it('says what a body past the bound, an unseen body and a reply leave out', async () => {
    for (const [patch, action, expected] of [
      [{ bodies: [{ parts: [{ text: 'x' }], cut: true }] }, {}, ['The rest is in the full call']],
      [{ bodies: [{ parts: [], blank: true }] }, {}, ['Only invisible characters']],
      [{ bodies: [{ parts: [{ text: 'x' }], altered: true }] }, {}, ['Text shortened']],
      [
        { bodies: [{ parts: [{ text: 'x' }], source: 'format' }] },
        {},
        ['Text or HTML is unclear, so the source is shown.'],
      ],
      [
        { bodies: [], reply: true, identity: undefined },
        { verb: 'reply-email', fields: [] },
        [
          'No subject in this call',
          'No recipient in this call',
          'No message in this call',
          'In an existing conversation',
        ],
      ],
      [
        { other: 2, otherKeys: ['thread_id'], otherMore: 1 },
        { other: 5, otherKeys: ['thread_id', 'is_html'] },
        ['Other fields: thread_id +1'],
      ],
    ] as [Partial<ConnectorMail>, Partial<ConnectorAction>, string[]][]) {
      const view = await mailCard(patch, action);
      try {
        for (const text of expected) expect(view.container.textContent).toContain(text);
        expect(view.button('View the full call')).toBeDefined();
      } finally {
        await view.dispose();
      }
    }
  });

  it('labels bodies by key when two keys carry one', async () => {
    const view = await mailCard({
      bodies: [
        { parts: [{ text: 'One' }], label: 'body' },
        { parts: [{ text: 'Two' }], label: 'Body' },
      ],
    });
    try {
      expect(view.container.textContent).toContain('Message (body)');
      expect(view.container.textContent).toContain('Message (Body)');
    } finally {
      await view.dispose();
    }
  });

  it('uses Chinese labels on an email', async () => {
    const view = await mailCard({ attachments: { values: ['议程.pdf'] } }, {}, zhTranslate);
    try {
      expect(view.container.textContent).toContain('发件账号');
      expect(
        rows(view)
          .slice(1)
          .map(([label]) => label),
      ).toEqual(['收件人', '抄送', '密送', '附件']);
    } finally {
      await view.dispose();
    }
  });

  it('shows the ordinary rows for an older Host, unreadable details or unreadable arguments', async () => {
    for (const action of [
      send({ fields: mailFields }),
      { ...send({ fields: mailFields }), mail: { ...mailOf(), replyTo: 'x' } },
      send({ fields: mailFields, mail: mailOf(), incomplete: true }),
    ]) {
      const request = parseChannelMessage(message({ actions: [action], omitted: 0 } as never))!;
      const view = await card(request);
      try {
        expect(view.container.querySelector('[data-mail]')).toBeNull();
        expect(view.container.textContent).toContain('Hi Ann,');
        expect(view.container.textContent).toContain('ann@example.com');
      } finally {
        await view.dispose();
      }
    }
  });

  it('keeps the approval and the full call when the summary is unavailable', async () => {
    const unavailable = { actions: [], omitted: 0, unavailable: true as const };
    const view = await card(message(unavailable));
    try {
      expect(view.container.querySelector('.bh-tool-approval-sentence')?.textContent).toBe(
        'Use a connected app',
      );
      expect(view.container.textContent).not.toContain('Only reads mail');
      expect(view.button('Allow once')?.disabled).toBe(false);
      await act(async () => view.button('View the full call')!.click());
      expect(view.container.querySelector('pre')?.textContent).toContain('Only reads mail');
      expect(toolApprovalText(message(unavailable), enTranslate as never)).toBe(
        'Asks to use an app',
      );
      expect(
        parseChannelMessage({
          ...message(unavailable),
          toolApprovalRequest: {
            ...message(unavailable).toolApprovalRequest,
            connectorAction: { actions: 'x' },
          },
        })?.toolApprovalRequest?.connectorAction,
      ).toEqual(unavailable);
    } finally {
      await view.dispose();
    }
  });

  it('keeps the ordinary card without a summary', async () => {
    const view = await card(message(undefined));
    try {
      expect(view.container.querySelector('[data-connector-action]')).toBeNull();
      expect(view.container.textContent).toContain('Only reads mail');
    } finally {
      await view.dispose();
    }
  });

  it('reads the summary from the Channel and the companion feed', () => {
    const summary = { actions: [send()], omitted: 0 };
    const source = message(summary);
    expect(parseChannelMessage(source)?.toolApprovalRequest?.connectorAction).toEqual(summary);
    expect(
      companionRequests(
        [
          {
            ...source.toolApprovalRequest,
            kind: 'tool-approval',
            botSlug: 'ada',
            channelId: 'dm-ada',
            channelName: 'Ada',
            messageId: 'm',
            expiresAt: '2026-12-01T00:00:00Z',
          },
        ],
        'ada',
      )[0],
    ).toMatchObject({ connectorAction: summary });
  });
});

describe('connector previews', () => {
  it('read as a sentence that names only the app', () => {
    const preview = (source: ChannelMessage, t = enTranslate) =>
      toolApprovalText(source, t as never);
    expect(preview(message({ actions: [send()], omitted: 0 }))).toBe('Asks to use your Gmail');
    expect(preview(message({ actions: [send()], omitted: 0 }), zhTranslate)).toBe(
      '请求使用你的 Gmail',
    );
    expect(
      preview(message({ actions: [send(), send({ app: 'Slack' }), send()], omitted: 0 })),
    ).toBe('Asks to use your Gmail, Slack');
    const base = message(undefined);
    const ask = (connectorRequest: object | undefined, input = '{}') =>
      preview({
        ...base,
        toolApprovalRequest: {
          ...base.toolApprovalRequest!,
          toolName: 'connector_request',
          input,
          ...(connectorRequest === undefined ? {} : { connectorRequest }),
        } as never,
      });
    const gmail = { service: 'gmail', name: 'Gmail', access: 'read', reason: 'PRIVATE' };
    expect(ask({ ...gmail, account: { accountId: 'a', label: 'Work', holder: 'shared' } })).toBe(
      'Asks to use your Gmail',
    );
    expect(ask(gmail)).toBe('Asks to connect Gmail');
    expect(ask(undefined, '{"account_id":"a"}')).toBe('Asks to use an app');
  });
});

describe('a Google account waiting for sign-in', () => {
  it('keeps one button label before and after a reload', async () => {
    const account = {
      accountId: 'google-1',
      provider: 'google',
      service: 'googleworkspace',
      name: 'Google Workspace',
      label: 'Work',
      status: 'pending',
      grants: [],
      createdAt: '2026-11-30T00:00:00Z',
    };
    const opened = vi.spyOn(window, 'open').mockReturnValue(null);
    const connectorReconnect = vi.fn(async () => ({ account, url: 'https://accounts.example/1' }));
    const actions = {
      connectors: vi.fn(async () => ({ configured: true, accounts: [account], catalog: [] })),
      connectorReconnect,
    };
    const show = () =>
      mounted(
        createElement(ConnectorsSettings, { actions: actions as never, t: enTranslate as never }),
      );
    const labels = (container: HTMLElement) =>
      [...container.querySelectorAll('[data-connector-account] button')]
        .map((item) => item.textContent)
        .filter((text) => text === 'Open sign-in' || text === 'Reconnect');
    const view = await show();
    let before: (string | null)[] = [];
    try {
      before = labels(view.container);
      expect(before).toContain('Open sign-in');
      await act(async () => view.button('Open sign-in')!.click());
      expect(connectorReconnect).toHaveBeenCalledExactlyOnceWith('google-1');
      expect(labels(view.container)).toEqual(before);
      await act(async () => view.button('Open sign-in')!.click());
      expect(connectorReconnect).toHaveBeenCalledTimes(1);
      expect(opened).toHaveBeenCalledTimes(2);
    } finally {
      await view.dispose();
    }
    const reloaded = await show();
    try {
      expect(labels(reloaded.container)).toEqual(before);
    } finally {
      await reloaded.dispose();
      opened.mockRestore();
    }
  });
});
