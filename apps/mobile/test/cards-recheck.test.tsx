// @vitest-environment jsdom
import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('react-native-keyboard-controller', async () => import('./keyboard-controller-shim'));
vi.mock('react-native', () => import('./react-native-shim'));
vi.mock('react-native-svg', () => ({
  default: () => null,
  Path: () => null,
  Defs: () => null,
  LinearGradient: () => null,
  Rect: () => null,
  Stop: () => null,
  SvgXml: ({ xml }: { xml: string }) => createElement('i', { 'data-svg': xml }),
}));
vi.mock('expo-haptics', () => import('./expo-haptics-shim'));
vi.mock('expo-router', () => ({ router: { push: () => undefined } }));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

import { approvalContent, type QuestionRequest } from '@botharness/host-client/requests';
import { phoneConnectorLogoSvg } from '@botharness/host-client/shared/connector-logos-phone';
import { ApprovalCard } from '../src/ui/chat/approval-card';
import { Message } from '../src/ui/chat/connector-mail';
import { ApprovalView, QuestionView } from '../src/ui/request-views';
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

function approvalPort(request: Record<string, unknown>) {
  const content = approvalContent({ role: 'orchestrator', cwd: '/qa', input: '{}', ...request });
  if (content === undefined) throw new Error('Missing fixture request');
  return {
    content,
    port: {
      load: vi.fn(async () => ({
        channelId: 'dm-ada',
        messageId: 'card',
        botSlug: 'ada',
        ...content,
        status: 'pending' as const,
      })),
      decide: vi.fn(async () => 'accepted' as const),
    },
  };
}

it('titles the approval screen of an app connection with its kind', async () => {
  const { port } = approvalPort({
    toolName: 'connector_request',
    connectorRequest: { service: 'gmail', name: 'Gmail', access: 'read', reason: 'Invoices' },
  });
  const titles: string[] = [];
  await render(createElement(ApprovalView, { port, onTitle: (title) => titles.push(title) }));
  expect(titles).toEqual([t.connector.category]);
});

it('shows each Docs and Sheets action with its logo, title, text, range and rows', async () => {
  const { port, content } = approvalPort({
    toolName: 'mcp__composio__COMPOSIO_MULTI_EXECUTE_TOOL',
    connectorAction: {
      omitted: 0,
      actions: [
        {
          service: 'googledocs',
          app: 'Google Docs',
          action: 'Create document',
          other: 0,
          fields: [
            { key: 'title', values: ['QA launch notes'] },
            { key: 'text', values: ['Launch on Friday.'] },
          ],
        },
        {
          service: 'googlesheets',
          app: 'Google Sheets',
          action: 'Values update',
          other: 1,
          otherKeys: ['spreadsheet_id'],
          fields: [
            { key: 'range', values: ['Plan!A1:B2'] },
            { key: 'values', values: ['Task | Owner', 'Ship | Ada'] },
          ],
        },
      ],
    },
  });
  const view = await render(createElement(ApprovalCard, { port, content }));
  const text = view.textContent ?? '';
  for (const shown of [
    'QA launch notes',
    'Launch on Friday.',
    t.action.field.text,
    'Plan!A1:B2',
    t.action.field.values,
    'Task | Owner\nShip | Ada',
  ])
    expect(text).toContain(shown);
  expect(text).not.toContain('title, text');
  const logos = [...view.querySelectorAll('[data-testid="action-title-logo"] [data-svg]')];
  expect(logos.map((logo) => logo.getAttribute('data-svg'))).toEqual([
    phoneConnectorLogoSvg('googledocs'),
    phoneConnectorLogoSvg('googlesheets'),
  ]);
});

it('opens the other answer in the editor on the approval screen, as in the chat', async () => {
  const request: QuestionRequest = {
    channelId: 'dm-ada',
    messageId: 'question',
    botSlug: 'ada',
    status: 'pending',
    questions: [
      { id: 'q1', question: 'Which build?', options: [{ label: 'Debug' }, { label: 'Release' }] },
      { id: 'q2', question: 'Which phones?', multiSelect: true, options: [{ label: 'Pixel' }] },
    ],
  };
  const port = { load: vi.fn(async () => request), answer: vi.fn(async () => 'accepted' as const) };
  const view = await render(createElement(QuestionView, { port, botName: 'Ada' }));
  expect(view.querySelector('input, textarea')).toBeNull();
  const field = view.querySelector(`button[aria-label="${t.otherAnswer}: Which build?"]`);
  expect(field).not.toBeNull();
});

it('keeps the full-text toggle as tall as its text, with the touch area in its slop', async () => {
  const view = await render(
    createElement(Message, { body: { parts: [{ text: 'Launch notes. '.repeat(400) }] } }),
  );
  const toggle = view.querySelector<HTMLElement>('[data-testid="mail-body-toggle"]')!;
  expect(JSON.parse(toggle.getAttribute('data-rest-style') ?? '{}')).not.toHaveProperty(
    'minHeight',
  );
});
