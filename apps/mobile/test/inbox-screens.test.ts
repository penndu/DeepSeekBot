// @vitest-environment jsdom
import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-native-keyboard-controller', async () => import('./keyboard-controller-shim'));
vi.mock('react-native', () => import('./react-native-shim'));
vi.mock('react-native-svg', () => ({
  default: () => null,
  Path: () => null,
  SvgXml: () => createElement('i', { 'data-logo': '' }),
}));
vi.mock('expo-haptics', () => import('./expo-haptics-shim'));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock('../src/ui/bot-avatar', () => ({
  BotAvatar: ({ bot }: { bot: { slug: string } }) =>
    createElement('span', { 'data-testid': `avatar-${bot.slug}` }),
}));

import {
  approvalContent,
  type ApprovalChoice,
  type ApprovalRequest,
  type DecisionResult,
  type QuestionRequest,
} from '@botharness/host-client/requests';
import type { ConnectorRequestChoice } from '@botharness/host-client/shared/connector-request';
import type { HumanAttentionItem, QuestionAnswer } from '@botharness/host-protocol/wire';
import { ApprovalView, QuestionView, type QuestionPort } from '../src/ui/request-views';
import { t } from '../src/ui/strings';
import inboxWire from './fixtures/inbox-wire.json';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

type Recorded = keyof typeof inboxWire.rpc;
const items = (name: Recorded): HumanAttentionItem[] =>
  (inboxWire.rpc[name].result as { value: { items: HumanAttentionItem[] } }).value.items;
const entry = (name: Recorded, id: string) =>
  (
    inboxWire.rpc[name].result as {
      value: { page: { entries: Array<Record<string, unknown> & { id: string }> } };
    }
  ).value.page.entries.find((message) => message.id === id)!;

const approvalItem = items('humanAttention.action')[0]!;
const questionItem = items('humanAttention.actionQuestion')[0]!;
const ref = (item: HumanAttentionItem) => ({
  channelId: item.channelId!,
  messageId: item.messageId!,
  botSlug: item.botSlug,
});
const card = entry('channelTimeline.approvalPending', approvalItem.messageId!)[
  'toolApprovalRequest'
] as Omit<ApprovalRequest, keyof ReturnType<typeof ref> | 'status' | 'allowAlways'>;
const pendingApproval: ApprovalRequest = {
  ...ref(approvalItem),
  toolName: card.toolName,
  role: card.role,
  cwd: card.cwd,
  input: card.input,
  allowAlways: true,
  status: 'pending',
};
const connectApp: ApprovalRequest = {
  ...ref(approvalItem),
  ...approvalContent({
    toolName: 'connector_request',
    role: 'orchestrator',
    cwd: '/qa',
    input: '{"service":"gmail","access":"read","reason":"Find the invoice"}',
    connectorRequest: {
      service: 'gmail',
      name: 'Gmail',
      access: 'read',
      reason: 'Find the invoice',
      account: {
        accountId: 'fixture',
        label: 'Fixture mail',
        identity: 'qa@example.com',
        holder: 'shared',
      },
    },
  })!,
  allowAlways: false,
  status: 'pending',
};
const pendingQuestion: QuestionRequest = {
  ...ref(questionItem),
  questions: (
    entry('channelTimeline.questionPending', questionItem.messageId!)['userQuestionRequest'] as {
      questions: QuestionRequest['questions'];
    }
  ).questions,
  status: 'pending',
};

let root: Root | undefined;
let host: HTMLElement | undefined;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = undefined;
});

async function render(element: ReactElement): Promise<HTMLElement> {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(element));
  await act(async () => undefined);
  return host;
}

async function rerender(element: ReactElement): Promise<void> {
  await act(async () => root!.render(element));
  await act(async () => undefined);
}

const part = (container: HTMLElement, id: string) =>
  container.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`);

function button(container: HTMLElement, label: string): HTMLButtonElement {
  const found = container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  if (found === null) throw new Error(`no button ${label}`);
  return found;
}

async function press(target: HTMLElement): Promise<void> {
  await act(async () => target.click());
  await act(async () => undefined);
}

function approvalPort(
  load: () => Promise<ApprovalRequest>,
  decide: (outcome: ApprovalChoice) => Promise<DecisionResult> = async () => 'accepted',
) {
  return {
    load: vi.fn(load),
    decide: vi.fn(decide),
    decideConnector: vi.fn(
      async (_: ConnectorRequestChoice): Promise<DecisionResult> => 'accepted',
    ),
  };
}

describe('Tool approval screen', () => {
  it('shows the inline approval card with its pill actions, then allows once', async () => {
    const port = approvalPort(async () => pendingApproval);
    const view = await render(createElement(ApprovalView, { port }));
    expect(part(view, 'action-card')).not.toBeNull();
    expect(view.textContent).toContain('ls /tmp/mobile-fixture');
    expect(view.textContent).not.toContain('/home/qa');
    expect(view.textContent).not.toContain(t.wantsToRun('Inbox QA', 'bash'));
    expect(view.textContent).toContain(t.needsYou);
    for (const id of ['approval-allow-once', 'approval-always-allow', 'approval-deny'])
      expect(part(view, id)).not.toBeNull();

    await press(part(view, 'approval-allow-once')!);
    expect(port.decide).toHaveBeenCalledWith('allowed-once');
    expect(part(view, 'approval-result')?.textContent).toBe(
      t.cardLine('ls /tmp/mobile-fixture', t.cardOutcome['allowed-once']),
    );
  });

  it('shows the connect-an-app card and decides through the connector call', async () => {
    const port = approvalPort(async () => connectApp);
    const view = await render(createElement(ApprovalView, { port, asker: { name: 'Inbox QA' } }));
    expect(view.querySelector('[data-logo]')).not.toBeNull();
    expect(view.textContent).toContain('Fixture mail');
    expect(view.textContent).not.toContain(t.wantsToRun('Inbox QA', 'connector_request'));
    expect(view.textContent).not.toContain(t.arguments);
    expect(part(view, 'approval-allow-once')).toBeNull();
    for (const id of ['connector-turn-on', 'connector-once', 'approval-deny'])
      expect(part(view, id)).not.toBeNull();

    await press(part(view, 'connector-once')!);
    expect(port.decideConnector).toHaveBeenCalledWith('once');
    expect(port.decide).not.toHaveBeenCalled();
  });

  it('keeps Always allow unavailable when only a Human may decide this once', async () => {
    const port = approvalPort(async () => ({ ...pendingApproval, allowAlways: false }));
    const view = await render(createElement(ApprovalView, { port }));
    expect(part(view, 'approval-always-allow')!.disabled).toBe(true);
    expect(part(view, 'approval-allow-once')!.disabled).toBe(false);
  });

  it('re-reads when the live Inbox drops an item decided elsewhere', async () => {
    let status: ApprovalRequest['status'] = 'pending';
    const port = approvalPort(async () => ({ ...pendingApproval, status, outcome: 'rejected' }));
    const view = await render(createElement(ApprovalView, { port }));
    expect(part(view, 'approval-allow-once')!.disabled).toBe(false);
    status = 'decided';
    await rerender(createElement(ApprovalView, { port, listed: false }));
    expect(port.load).toHaveBeenCalledTimes(2);
    expect(part(view, 'approval-result')?.textContent).toBe(
      t.cardLine('ls /tmp/mobile-fixture', t.elsewhere(t.cardOutcome.rejected)),
    );
    expect(part(view, 'approval-allow-once')!.disabled).toBe(true);
  });

  it('keeps its own result when the Inbox drops an item decided here', async () => {
    const port = approvalPort(async () => pendingApproval);
    const view = await render(createElement(ApprovalView, { port }));
    await press(part(view, 'approval-deny')!);
    await rerender(createElement(ApprovalView, { port, listed: false, handled: true }));
    expect(port.load).toHaveBeenCalledTimes(1);
    expect(part(view, 'approval-result')?.textContent).toBe(
      t.cardLine('ls /tmp/mobile-fixture', t.cardOutcome.rejected),
    );
  });

  it('keeps the buttons and shows the Host refusal when a decision fails', async () => {
    const port = approvalPort(
      async () => pendingApproval,
      async () => {
        throw new Error('The Host could not be reached.');
      },
    );
    const view = await render(createElement(ApprovalView, { port }));
    await press(part(view, 'approval-deny')!);
    expect(view.textContent).toContain(`${t.decideFailed} The Host could not be reached.`);
    expect(part(view, 'approval-deny')!.disabled).toBe(false);
  });
});

describe('Human question screen', () => {
  function questionPort(
    load: () => Promise<QuestionRequest>,
    answer: (value: QuestionAnswer) => Promise<DecisionResult> = async () => 'accepted',
  ): QuestionPort & { answer: ReturnType<typeof vi.fn> } {
    return { load: vi.fn(load), answer: vi.fn(answer) };
  }

  it('shows lettered radio and checkbox options under question headings and answers', async () => {
    const port = questionPort(async () => pendingQuestion);
    const view = await render(createElement(QuestionView, { port, botName: 'Inbox QA' }));
    expect(part(view, 'action-card')).not.toBeNull();
    expect([...view.querySelectorAll('[role="header"]')].map((node) => node.textContent)).toEqual([
      'Which colour?',
      'Which snacks?',
    ]);
    const teal = button(view, t.option('A', 'Teal'));
    expect(teal.getAttribute('role')).toBe('radio');
    expect(part(teal, 'question-option-letter')?.textContent).toBe('A');
    expect(part(teal, 'radio-mark-off')).not.toBeNull();
    const tea = button(view, t.option('A', 'Tea'));
    expect(tea.getAttribute('role')).toBe('checkbox');
    expect(part(tea, 'checkbox-mark-off')).not.toBeNull();
    expect(part(view, 'question-submit')!.disabled).toBe(true);

    await press(teal);
    expect(part(teal, 'radio-mark-on')).not.toBeNull();
    await press(tea);
    await press(button(view, t.option('B', 'Biscuits')));
    expect(part(tea, 'checkbox-mark-on')).not.toBeNull();
    await press(part(view, 'question-submit')!);
    expect(port.answer).toHaveBeenCalledWith({
      answers: [
        { id: 'colour', selected: ['Teal'] },
        { id: 'snacks', selected: ['Tea', 'Biscuits'] },
      ],
    });
  });

  it('marks a single question as a heading with question wording on its badge', async () => {
    const single = { ...pendingQuestion, questions: [pendingQuestion.questions[0]!] };
    const port = questionPort(async () => single);
    const view = await render(createElement(QuestionView, { port, botName: 'Inbox QA' }));
    expect(view.querySelector('[role="header"]')?.textContent).toBe('Which colour?');
    expect(view.textContent).toContain(t.needsAnswer);
    await press(button(view, t.option('B', 'Amber')));
    expect(port.answer).toHaveBeenCalledWith({ answers: [{ id: 'colour', selected: ['Amber'] }] });
  });

  it('re-reads when the live Inbox drops a question answered elsewhere', async () => {
    let status: QuestionRequest['status'] = 'pending';
    const port = questionPort(async () => ({ ...pendingQuestion, status }));
    const view = await render(createElement(QuestionView, { port, botName: 'Inbox QA' }));
    status = 'decided';
    await rerender(createElement(QuestionView, { port, botName: 'Inbox QA', listed: false }));
    expect(port.load).toHaveBeenCalledTimes(2);
    expect(view.textContent).toContain(t.elsewhere(t.cardAnswered));
  });
});
