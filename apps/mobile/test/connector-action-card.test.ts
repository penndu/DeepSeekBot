// @vitest-environment jsdom
import { act, createElement, Fragment, type ReactElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('react-native-keyboard-controller', async () => import('./keyboard-controller-shim'));
vi.mock('react-native', () => import('./react-native-shim'));
vi.mock('react-native-svg', () => {
  const none = () => null;
  const stop = ({ stopColor }: { stopColor: string }) =>
    createElement('i', { 'data-stop': stopColor });
  const through = ({ children }: { children?: ReactNode }) =>
    createElement(Fragment, null, children);
  return {
    default: through,
    Path: none,
    Defs: through,
    LinearGradient: through,
    Rect: none,
    Stop: stop,
    SvgXml: none,
  };
});
vi.mock('expo-haptics', () => import('./expo-haptics-shim'));
vi.mock('expo-router', () => ({ router: { push: () => undefined } }));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

import { approvalContent } from '@botharness/host-client/requests';
import { ApprovalView } from '../src/ui/request-views';
import { ApprovalCard } from '../src/ui/chat/approval-card';
import { RevealScope } from '../src/ui/chat/reveal-scope';
import { useDesignTheme } from '../src/ui/design/theme';
import { t } from '../src/ui/strings';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | undefined;
let container: HTMLElement | undefined;
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = undefined;
});

async function render(element: ReactElement): Promise<HTMLElement> {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root!.render(element));
  return container;
}

function button(view: HTMLElement, label: string): HTMLButtonElement {
  const found = view.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  if (found === null) throw new Error(`no button ${label}`);
  return found;
}

const people = Array.from({ length: 8 }, (_, index) => `p${index}@example.com`);

const content = approvalContent({
  toolName: 'mcp__composio__COMPOSIO_MULTI_EXECUTE_TOOL',
  role: 'orchestrator',
  cwd: '/qa',
  input: JSON.stringify({ description: 'Only reads mail' }),
  connectorAction: {
    omitted: 0,
    actions: [
      {
        service: 'gmail',
        app: 'Gmail',
        action: 'Send email',
        verb: 'send-email',
        other: 2,
        otherKeys: ['is_html'],
        otherMore: 1,
        fields: [
          { key: 'to', values: people, marked: [2] },
          { key: 'subject', values: ['Renewal'], labels: ['subject_line'] },
          { key: 'body', values: ['Hi'], truncated: true },
        ],
      },
      ...Array.from({ length: 4 }, (_, index) => ({
        service: 'slack',
        app: 'Slack',
        action: `Step ${index}`,
        other: 0,
        fields: [],
      })),
    ],
  },
})!;
const port = {
  load: vi.fn(async () => ({
    channelId: 'dm-ada',
    messageId: 'm',
    botSlug: 'ada',
    ...content,
    status: 'pending' as const,
  })),
  decide: vi.fn(),
};

it('shows what a connector action will do before the buttons and counts what it folds', async () => {
  const view = await render(createElement(ApprovalCard, { port, content }));
  const text = view.textContent ?? '';
  expect(text).toContain(t.connector.category);
  expect(text).toContain(t.action.several(5));
  expect(text).toContain(`Gmail · ${t.action.verb['send-email']}`);
  for (const shown of [
    'p0@example.com',
    'subject_line: Renewal',
    'Slack · Step 1',
    'p7@example.com',
    t.action.moreInDetails(2),
    `p2@example.com (${t.action.unusual})`,
    t.action.other('is_html +1'),
    t.action.shortened,
  ])
    expect(text).toContain(shown);
  expect(text).not.toContain('Only reads mail');
  expect(button(view, t.allowOnce).disabled).toBe(false);
  await act(async () => button(view, t.details).click());
  expect(view.textContent).toContain('p7@example.com');
  expect(view.textContent).toContain('Slack · Step 3');
});

it('shows each action once, before Details, and keeps only the folded ones in Details', async () => {
  const view = await render(createElement(ApprovalCard, { port, content }));
  const before = view.textContent ?? '';
  expect(before.indexOf('Slack · Step 2')).toBeLessThan(before.indexOf(t.details));
  await act(async () => button(view, t.details).click());
  const text = view.textContent ?? '';
  for (const once of ['p0@example.com', 'Slack · Step 0', 'Slack · Step 2', 'Slack · Step 3'])
    expect(text.split(once), once).toHaveLength(2);
});

it('names the tool for people and keeps the home folder out of Details', async () => {
  const placed = approvalContent({ ...content, cwd: '/Users/vain/code/qa' })!;
  const view = await render(
    createElement(ApprovalCard, {
      port: { load: vi.fn(async () => ({ ...(await port.load()), ...placed })), decide: vi.fn() },
      content: placed,
    }),
  );
  await act(async () => button(view, t.details).click());
  const text = view.textContent ?? '';
  expect(text).toContain('Composio · Multi execute tool');
  expect(text).toContain('~/code/qa');
  expect(text).not.toContain('COMPOSIO_MULTI_EXECUTE_TOOL');
  expect(text).not.toContain('vain');
});

it('keeps the raw preview when an action could not be read', async () => {
  const unread = approvalContent({
    ...content,
    input: JSON.stringify({ tools: 'RAW_CALL' }),
    connectorAction: {
      actions: [
        {
          ...content.connectorAction!.actions[1]!,
          incomplete: true,
          accountUnclear: true,
          other: 1,
        },
      ],
      omitted: 0,
    },
  })!;
  const view = await render(
    createElement(ApprovalCard, {
      port: { load: vi.fn(async () => ({ ...(await port.load()), ...unread })), decide: vi.fn() },
      content: unread,
    }),
  );
  expect(view.textContent).toContain('RAW_CALL');
  expect(view.textContent).toContain(t.action.unread);
  expect(view.textContent).toContain(t.action.accountUnclear);
});

it('keeps the approval and the raw preview when the summary is unavailable', async () => {
  const unavailable = approvalContent({
    ...content,
    input: JSON.stringify({ tools: 'RAW_CALL' }),
    connectorAction: { actions: [], omitted: 0, unavailable: true },
  })!;
  const view = await render(
    createElement(ApprovalCard, {
      port: {
        load: vi.fn(async () => ({ ...(await port.load()), ...unavailable })),
        decide: vi.fn(),
      },
      content: unavailable,
    }),
  );
  expect(view.textContent).toContain(t.action.useApp);
  expect(view.textContent).toContain('RAW_CALL');
  expect(button(view, t.allowOnce).disabled).toBe(false);
});

it('shows the connector action card on the Activity request screen', async () => {
  const view = await render(createElement(ApprovalView, { port }));
  const text = view.textContent ?? '';
  expect(text).toContain(t.action.several(5));
  expect(text).toContain(`Gmail · ${t.action.verb['send-email']}`);
  expect(text).toContain('p0@example.com');
  expect(text).not.toContain(t.wantsToRun('Ada', t.action.several(5)));
  expect(view.querySelector('[data-testid="approval-allow-once"]')).not.toBeNull();
  await act(async () => button(view, t.details).click());
  expect(view.textContent).toContain('Slack · Step 3');
});

it('escapes hidden characters in the argument names of a connector call', async () => {
  const hidden = approvalContent({
    ...content,
    input: JSON.stringify({ ['to\u202e']: 'x' }),
    connectorAction: { actions: [], omitted: 0, unavailable: true },
  })!;
  const load = vi.fn(async () => ({ ...(await port.load()), ...hidden }));
  for (const element of [
    createElement(ApprovalCard, { port: { load, decide: vi.fn() }, content: hidden }),
    createElement(ApprovalView, { port: { load, decide: vi.fn() } }),
  ]) {
    const view = await render(element);
    const details = view.querySelector<HTMLButtonElement>(`button[aria-label="${t.details}"]`);
    if (details !== null) await act(async () => details.click());
    expect(view.textContent).toContain('to\\u202e');
    expect(view.textContent).not.toContain('\u202e');
    act(() => root?.unmount());
    root = undefined;
    view.remove();
  }
});

const mailRequest = (
  mail: Record<string, unknown> | undefined,
  patch: Record<string, unknown> = {},
) =>
  approvalContent({
    toolName: 'google_gmail_send',
    role: 'orchestrator',
    cwd: '/qa',
    input: JSON.stringify({ to: 'ann@example.com', body: 'RAW_BODY' }),
    connectorAction: {
      omitted: 0,
      actions: [
        {
          service: 'gmail',
          app: 'Gmail',
          action: 'Send email',
          verb: 'send-email',
          known: true,
          other: 3,
          otherKeys: ['attachment.name'],
          fields: [
            { key: 'account', values: ['Work'] },
            { key: 'to', values: ['ann@example.com', 'li@example.com'] },
            { key: 'bcc', values: ['\u0430rchive@example.com'], marked: [0] },
            { key: 'subject', values: ['Agenda'] },
            { key: 'body', values: ['OPENING'], truncated: true },
          ],
          ...(mail === undefined ? {} : { mail }),
          ...patch,
        },
      ],
    },
  })!;
const mail = {
  other: 1,
  otherKeys: ['thread_id'],
  identity: 'work@northwind.example',
  from: { values: ['ceo@northwind.example'], labels: ['from_email'] },
  attachments: { values: ['agenda.pdf'], unnamed: 1 },
  reply: true,
  bodies: [
    {
      html: true,
      also: [{ kind: 'styles', count: 2 }],
      cut: true,
      parts: [
        { text: 'Hi Ann,\n\nPay at ' },
        { text: 'https://bank.example', link: 'https://evil.example/pay', marked: true },
        { text: 'Wire it', control: true },
        { text: 'Logo', image: true },
        { text: 'https://same.example', link: 'https://same.example' },
      ],
    },
  ],
};
const cardOf = (request: ReturnType<typeof mailRequest>) =>
  render(
    createElement(ApprovalCard, {
      port: { load: vi.fn(async () => ({ ...(await port.load()), ...request })), decide: vi.fn() },
      content: request,
    }),
  );

it('shows an email as it reads, before the other fields and the buttons', async () => {
  const view = await cardOf(mailRequest(mail));
  const text = view.textContent ?? '';
  expect(view.querySelector('[data-testid="mail-account"]')?.textContent).toBe(
    `${t.action.mail.account} work@northwind.example`,
  );
  const order = [
    'Agenda',
    t.action.mail.thread,
    'Work',
    t.action.mail.account,
    'work@northwind.example',
    t.action.mail.from,
    'from_email:ceo@northwind.example',
    t.action.field.to,
    'ann@example.com',
    'li@example.com',
    t.action.field.bcc,
    `\u0430rchive@example.com${t.action.unusual}`,
    t.action.mail.html,
    t.action.mail.also(t.action.mail.extra.styles(2)),
    t.action.mail.openCall,
    t.action.mail.misleading,
    t.action.mail.unusual,
    'Hi Ann,\n\nPay at',
    'https://bank.example',
    `${t.action.mail.link} \u2068https://evil.example/pay\u2069 (${t.action.unusual})`,
    `${t.action.mail.control}Wire it`,
    `${t.action.mail.image}Logo`,
    t.action.mail.cut,
    t.action.mail.openCall,
    t.action.mail.attachments,
    'agenda.pdf',
    t.action.mail.unnamed(1),
    t.action.other('thread_id'),
    t.details,
  ];
  let at = text.indexOf(order[0]!);
  for (const shown of order) {
    const next = text.indexOf(shown, at);
    expect(next, shown).toBeGreaterThanOrEqual(0);
    at = next;
  }
  expect(text.split('https://same.example')).toHaveLength(2);
  expect(text).not.toContain('OPENING');
  expect(text).not.toContain(t.action.shortened);
  expect(text).not.toContain('RAW_BODY');
  await act(async () => button(view, t.details).click());
  expect(view.textContent).toContain('RAW_BODY');
  expect(view.textContent?.split('work@northwind.example')).toHaveLength(2);
});

it('ends an email without attachments at its message, with no empty section before Details', async () => {
  const { attachments: _, ...bare } = mail;
  for (const [shape, sections] of [
    [bare, 2],
    [mail, 3],
  ] as const) {
    const view = await cardOf(mailRequest(shape));
    const card = view.querySelector('[data-testid="mail"]')!;
    expect(card.lastElementChild?.getAttribute('data-testid')).not.toBe('mail-divider');
    expect(card.querySelectorAll(':scope > [data-testid="mail-divider"]')).toHaveLength(sections);
    act(() => root?.unmount());
    root = undefined;
    view.remove();
  }
});

it('says what an email call does not carry instead of guessing it', async () => {
  const view = await cardOf(
    mailRequest({ other: 0, reply: true, bodies: [] }, { verb: 'reply-email', fields: [] }),
  );
  for (const shown of [
    `Gmail · ${t.action.verb['reply-email']}`,
    t.action.mail.noSubject,
    t.action.mail.noRecipient,
    t.action.mail.noBody,
  ])
    expect(view.textContent).toContain(shown);
  act(() => root?.unmount());
  const blank = await cardOf(mailRequest({ other: 0, bodies: [{ parts: [], blank: true }] }));
  expect(blank.textContent).toContain(t.action.hidden);
});

it('keeps the ordinary rows for an older Host or details it cannot read', async () => {
  for (const request of [
    mailRequest(undefined),
    mailRequest({ ...mail, replyTo: 'x' }),
    mailRequest(mail, { incomplete: true }),
  ]) {
    const view = await cardOf(request);
    expect(view.querySelector('[data-testid="mail"]')).toBeNull();
    expect(view.textContent).toContain('OPENING');
    expect(view.textContent).toContain('li@example.com');
    act(() => root?.unmount());
    root = undefined;
    view.remove();
  }
});

it('shows the email card with its attachment on the Activity request screen', async () => {
  const request = mailRequest(mail);
  const load = vi.fn(async () => ({ ...(await port.load()), ...request }));
  const view = await render(createElement(ApprovalView, { port: { load, decide: vi.fn() } }));
  expect(view.querySelector('[data-testid="mail"]')).not.toBeNull();
  for (const shown of ['Agenda', 'Hi Ann,', 'agenda.pdf'])
    expect(view.textContent).toContain(shown);
  expect(view.textContent).not.toContain(t.arguments);
});

it('collapses a long message, expands it in place and opens the full call at its end', async () => {
  const long = `${Array.from({ length: 30 }, (_, index) => `Line ${index}`).join('\n')}\nThe end`;
  const view = await cardOf(
    mailRequest({
      other: 0,
      bodies: [
        {
          html: true,
          source: 'limits',
          cut: true,
          parts: [
            { text: long },
            { text: 'SECRET' },
            { text: 'https://bank.example', link: 'https://evil.example' },
          ],
        },
      ],
    }),
  );
  const toggle = button(view, t.action.mail.expand);
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  expect(view.textContent).toContain('Line 6…');
  expect(view.querySelector('[data-testid="mail-flagged"]')?.textContent).toContain('evil.example');
  for (const folded of ['Line 7', 'SECRET']) expect(view.textContent).not.toContain(folded);
  for (const note of [
    t.action.mail.html,
    t.action.mail.source.limits,
    t.action.mail.misleading,
    t.action.mail.cut,
  ])
    expect(view.textContent).toContain(note);
  await act(async () => toggle.click());
  expect(view.textContent).toContain('The end');
  expect(view.textContent).toContain('SECRET');
  expect(button(view, t.action.mail.collapse)).toBe(toggle);
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  expect(view.textContent).not.toContain('RAW_BODY');
  await act(async () => button(view, t.action.mail.openCall).click());
  expect(view.textContent).toContain('RAW_BODY');
  await act(async () => toggle.click());
  expect(view.textContent).not.toContain('The end');
});

it('shows every recipient, however many', async () => {
  const people = Array.from({ length: 60 }, (_, index) => `p${index}@example.com`);
  const view = await cardOf(
    mailRequest(
      { other: 0, bodies: [] },
      { fields: [{ key: 'to', values: people, marked: [9], omitted: 2 }] },
    ),
  );
  for (const person of people) expect(view.textContent).toContain(person);
  expect(view.textContent).toContain(t.action.inFullCall(2));
  expect(view.querySelector('[data-testid="mail-body-toggle"]')).toBeNull();
});

it('heads the email with the subject and speaks its marks apart from the message', async () => {
  const view = await cardOf(mailRequest(mail));
  const heading = view.querySelector('[role="header"]');
  expect(heading?.textContent).toBe('Agenda');
  expect(heading?.tagName).toBe('SPAN');
  const spoken = [...view.querySelectorAll('[aria-label]')].map((node) =>
    node.getAttribute('aria-label'),
  );
  for (const label of [
    `${t.action.field.body}: Hi Ann,\n\nPay at`,
    `https://bank.example. ${t.action.mail.mark.link} https://evil.example/pay. ${t.action.unusual}`,
    `${t.action.mail.mark.control}. Wire it`,
    `${t.action.mail.mark.image}. Logo`,
  ])
    expect(spoken).toContain(label);
});

it('speaks a link target apart from the text around it', async () => {
  const view = await cardOf(
    mailRequest({
      other: 0,
      bodies: [
        {
          parts: [
            { text: 'See ' },
            { text: 'the notes', link: 'https://a.example' },
            { text: ' and reply' },
          ],
        },
      ],
    }),
  );
  expect(
    view.querySelector(`[aria-label^="${t.action.field.body}:"]`)?.getAttribute('aria-label'),
  ).toBe(
    `${t.action.field.body}: See the notes. ${t.action.mail.mark.link} https://a.example.  and reply`,
  );
});

it.each([
  [false, -400],
  [true, 400],
])('brings the toggle back into view after collapsing (inverted %s)', async (inverted, moves) => {
  const long = Array.from({ length: 30 }, (_, index) => `Line ${index}`).join('\n');
  const request = mailRequest({ other: 0, bodies: [{ parts: [{ text: long }] }] });
  const moved = vi.fn();
  const measure = vi.fn((done: (x: number, y: number) => void) => done(0, -300));
  Object.assign(HTMLElement.prototype, { measureInWindow: measure });
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => run());
  try {
    const view = await render(
      createElement(RevealScope, {
        top: 100,
        inverted,
        reveal: moved,
        children: createElement(ApprovalCard, {
          port: {
            load: vi.fn(async () => ({ ...(await port.load()), ...request })),
            decide: vi.fn(),
          },
          content: request,
        }),
      }),
    );
    const toggle = button(view, t.action.mail.expand);
    await act(async () => toggle.click());
    expect(moved).not.toHaveBeenCalled();
    await act(async () => toggle.click());
    expect(moved).toHaveBeenCalledExactlyOnceWith(moves);
  } finally {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(HTMLElement.prototype, 'measureInWindow');
  }
});

it('fades a folded email into the card on both the chat and the request screen', async () => {
  const request = mailRequest({
    ...mail,
    bodies: [{ parts: [{ text: 'line\n'.repeat(60) }] }],
  })!;
  const load = vi.fn(async () => ({ ...(await port.load()), ...request }));
  const stops = async (element: ReactElement) => {
    const view = await render(element);
    const colors = [...view.querySelectorAll('[data-stop]')].map((stop) =>
      stop.getAttribute('data-stop'),
    );
    act(() => root?.unmount());
    root = undefined;
    view.remove();
    return new Set(colors);
  };
  const page = await stops(createElement(ApprovalView, { port: { load, decide: vi.fn() } }));
  const card = await stops(
    createElement(ApprovalCard, { port: { load, decide: vi.fn() }, content: request }),
  );
  const Base = () => createElement('b', null, useDesignTheme().color.base);
  const base = (await render(createElement(Base))).textContent;
  expect(card.size).toBe(1);
  expect(card).not.toEqual(new Set([base]));
  expect(page).toEqual(card);
});
