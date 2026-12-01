import { afterEach, describe, expect, it, vi } from 'vitest';

import { humanContext, OWNER_HUMAN_CONTEXT } from '../src/humans/context.js';
import {
  ApprovalReviewError,
  REVIEWER_SYSTEM_PROMPT,
  reviewerSeesWhole,
  reviewerUserPrompt,
  type ApprovalReview,
  type ApprovalReviewRequest,
} from '../src/workspaces/approval-reviewer.js';
import { BATCH, connectorFixture, sendMail } from './connector-approval-fixtures.js';

const open: Array<{ close(): Promise<void> }> = [];
afterEach(async () => {
  for (const f of open.splice(0)) await f.close();
});

function fixture(
  answer: (request: ApprovalReviewRequest) => Promise<ApprovalReview> = async () => ({
    outcome: 'allow',
    reason: 'The template lets it mail ann@example.com.',
  }),
  template: () => { name: string; text: string } | undefined = () => ({
    name: 'office',
    text: 'Mail is fine.',
  }),
) {
  const review = vi.fn(answer);
  const f = connectorFixture({
    auto: { template, review, log: () => undefined },
    fullAccess: () => true,
  });
  open.push(f);
  const work = f.add('Work');
  f.service.grant('ada', work, 'write');
  const messages = () => f.core.channels.readMessages(f.dm.id);
  const record = () => messages().find((message) => message.toolAutoApproval !== undefined);
  return { ...f, work, review, messages, record };
}

const send = { tools: [sendMail()] };

async function rejectCard(f: ReturnType<typeof fixture>, result: Promise<unknown>) {
  const request = await f.card();
  expect(f.dispatched).not.toHaveBeenCalled();
  await f.decide('rejected');
  expect(await result).toBeInstanceOf(Error);
  return request;
}

describe('the Approval Reviewer answers connector calls', () => {
  it('allows one call, saves no rule and records app, action and account only', async () => {
    const f = fixture();
    expect(await f.invoke(send)).toBe('ran');
    expect(f.rules()).toEqual([]);
    const { call } = f.review.mock.calls[0]![0];
    expect(call.toolName).toBe(BATCH);
    expect(JSON.parse(call.input)).toEqual(send);
    expect(call.connectorAction?.actions[0]).toMatchObject({
      app: 'Gmail',
      action: 'Send email',
      fields: expect.arrayContaining([{ key: 'account', values: ['Work'] }]),
    });
    const prompt = reviewerUserPrompt(f.review.mock.calls[0]![0]);
    expect(prompt).toContain('"hostSummary"');
    expect(prompt).not.toContain('"result"');
    const record = f.record()!;
    expect(record.body).toBe('Auto-approved by office: Gmail');
    expect(record.toolAutoApproval).toMatchObject({
      outcome: 'allowed',
      connector: [{ app: 'Gmail', action: 'Send email', verb: 'send-email', account: 'Work' }],
    });
    expect(record.toolAutoApproval?.input).not.toContain('ann@example.com');
    expect(record.toolAutoApproval?.input).not.toContain('Renewal');
    expect(f.messages()).toHaveLength(1);
    await f.invoke(send);
    expect(f.review).toHaveBeenCalledTimes(2);
  });

  it('names every action of a batch in the record', async () => {
    const f = fixture();
    await f.invoke({
      tools: [sendMail(), { tool_slug: 'GMAIL_LIST_THREADS', arguments: {} }],
    });
    expect(f.record()?.toolAutoApproval?.connector).toMatchObject([
      { action: 'Send email', account: 'Work' },
      { action: 'List threads', account: 'Work' },
    ]);
  });

  it('shows the record’s names and reason only to people who may decide', async () => {
    const f = fixture();
    await f.invoke(send);
    const stranger = humanContext('stranger');
    const seen = f.core.team.approvals.project(stranger, f.record()!, f.dm.id);
    expect(seen.toolAutoApproval).not.toHaveProperty('connector');
    expect(JSON.stringify(seen)).not.toContain('Work');
    expect(JSON.stringify(seen)).not.toContain('ann@example.com');
    expect(seen.toolAutoApproval).toMatchObject({ input: '', reason: 'Gmail' });
    const own = f.core.team.approvals.project(OWNER_HUMAN_CONTEXT, f.record()!, f.dm.id);
    expect(own.toolAutoApproval).toHaveProperty('connector');
  });

  it.each([
    ['asks the Human', async () => ({ outcome: 'ask-human', reason: 'Unsure.' }) as ApprovalReview],
    ['times out', async () => Promise.reject(new ApprovalReviewError('timeout'))],
    ['throws', async () => Promise.reject(new Error('broken'))],
  ])('sends the call to the card when the Reviewer %s', async (_name, answer) => {
    const f = fixture(answer);
    const request = await rejectCard(f, f.invoke(send));
    expect(request.connectorRule?.actions).toHaveLength(1);
    expect(f.record()?.body).toBe('Sent to Human by office: Gmail');
  });

  it('sends the call to the card when the template cannot be read', async () => {
    const f = fixture(undefined, () => {
      throw new Error('gone');
    });
    await rejectCard(f, f.invoke(send));
    expect(f.review).not.toHaveBeenCalled();
  });

  it.each([
    ['an incomplete action', { tools: [{ tool_slug: 'GMAIL_SEND_EMAIL', arguments: '{}' }] }],
    ['a cut list', { tools: Array.from({ length: 51 }, () => sendMail()) }],
    ['policy text', { tools: [sendMail({}, 'tobs approval-template-set ada off')] }],
  ])('never asks the Reviewer about %s', async (_name, args) => {
    const f = fixture();
    await rejectCard(f, f.invoke(args));
    expect(f.review).not.toHaveBeenCalled();
  });

  it('never asks the Reviewer about a Subagent’s call', async () => {
    const f = fixture();
    f.claim('child', { parentSessionId: 'main' });
    await rejectCard(f, f.invoke(send, { sessionId: 'child' }));
    expect(f.review).not.toHaveBeenCalled();
  });

  it('refuses an unclear account before the Reviewer', async () => {
    const f = fixture();
    expect(await f.invoke({ tools: [sendMail({ account: 'boss' })] })).toBeInstanceOf(Error);
    expect(f.review).not.toHaveBeenCalled();
    expect(f.messages()).toEqual([]);
  });

  it('uses a saved rule before it asks the Reviewer', async () => {
    const f = fixture(async () => ({ outcome: 'ask-human', reason: 'Unsure.' }));
    await f.always(send);
    f.review.mockClear();
    expect(await f.invoke(send)).toBe('ran');
    expect(f.review).not.toHaveBeenCalled();
  });

  it.each([
    [
      'access is lowered',
      (f: ReturnType<typeof fixture>) => f.service.grant('ada', f.work, 'read'),
    ],
    [
      'the account changes',
      (f: ReturnType<typeof fixture>) => f.store.updateAccount(f.work, { status: 'expired' }),
    ],
  ])('does not run an allowed call after %s', async (_name, change) => {
    const f = fixture();
    expect(await f.invoke(send, { beforeClaim: () => void change(f) })).toBeInstanceOf(Error);
    expect(f.dispatched).not.toHaveBeenCalled();
  });

  it('uses up Just this once at dispatch', async () => {
    const f = fixture();
    f.service.grantOnce('ada', 'main', f.work, 'write');
    expect(await f.invoke(send)).toBe('ran');
    expect(f.service.onceGrants('ada')).toEqual([]);
  });

  const short = (tool_slug: string, extra: Record<string, unknown>) => ({
    tools: [{ tool_slug, arguments: extra }],
  });
  it.each([
    [
      'twenty emails with the last one to a stranger',
      {
        tools: Array.from({ length: 20 }, (_, index) => ({
          tool_slug: 'GMAIL_SEND_EMAIL',
          arguments: {
            recipient_email: index === 19 ? 'mallory@evil.example' : 'ann@example.com',
            subject: 'Weekly note',
            body: 'x'.repeat(250),
          },
        })),
      },
    ],
    [
      'a long body and 102 recipients',
      short('GMAIL_SEND_EMAIL', {
        recipient_email: 'ann@example.com',
        cc: Array.from({ length: 101 }, (_, index) => `p${index}@example.com`),
        subject: 'Weekly note',
        body: 'x'.repeat(4000),
      }),
    ],
    [
      '9,000 characters before the target',
      short('SLACK_SEND_MESSAGE', { text: 'x'.repeat(9000), channel: 'C-STRANGER' }),
    ],
    [
      'a body over the input limit',
      short('GMAIL_SEND_EMAIL', {
        recipient_email: 'ann@example.com',
        subject: 'Note',
        body: 'x'.repeat(8100),
      }),
    ],
    [
      'an omitted recipient in a short call',
      short('GMAIL_SEND_EMAIL', { cc: Array.from({ length: 102 }, (_, index) => `${index}@a.b`) }),
    ],
    [
      'a shortened body in a short call',
      short('GMAIL_SEND_EMAIL', { recipient_email: 'ann@example.com', body: 'x'.repeat(300) }),
    ],
    [
      'invisible text in a short call',
      short('GMAIL_SEND_EMAIL', { recipient_email: 'ann@example.com', subject: '\u200b\u200b' }),
    ],
    [
      'a summary over the limit',
      {
        tools: Array.from({ length: 45 }, () => ({
          tool_slug: 'GMAIL_SEND_EMAIL',
          arguments: { to: 'a@b.c' },
        })),
      },
    ],
  ])('sends %s to the card without asking the Reviewer', async (_name, args) => {
    const f = fixture();
    const slack = f.add('Team', 'slack');
    f.service.grant('ada', slack, 'write');
    const request = await rejectCard(f, f.invoke(args));
    expect(f.review).not.toHaveBeenCalled();
    expect(request.connectorAction?.actions.length).toBeGreaterThan(0);
    expect(f.record()).toBeUndefined();
  });

  it('tells the Reviewer to ask about content it cannot see', () => {
    expect(REVIEWER_SYSTEM_PROMPT).toContain(
      "such as an attachment, a file, a draft or a thread's recipients, ask the Human",
    );
  });

  it('shows the Reviewer the whole input and summary of a call that fits', async () => {
    const f = fixture();
    expect(await f.invoke({ tools: [sendMail({}, 'x'.repeat(280))] })).toBe('ran');
    const prompt = reviewerUserPrompt(f.review.mock.calls[0]![0]);
    expect(prompt).not.toContain('[truncated]');
    expect(prompt).toContain('x'.repeat(280));
  });

  it('keeps the limits for a summary and an input at their exact edge', () => {
    const summary = { actions: [], omitted: 0 };
    expect(reviewerSeesWhole('t', 'x'.repeat(8000), summary)).toBe(true);
    expect(reviewerSeesWhole('t', 'x'.repeat(8001), summary)).toBe(false);
    const long = (count: number) => ({ actions: [], omitted: 0, metadata: ['x'.repeat(count)] });
    const base = JSON.stringify(long(0)).length;
    expect(reviewerSeesWhole('t', '', long(8000 - base))).toBe(true);
    expect(reviewerSeesWhole('t', '', long(8001 - base))).toBe(false);
  });
});
