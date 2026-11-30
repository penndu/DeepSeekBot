// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';

import type {
  ConnectorAction,
  ConnectorActionSummary,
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
