import { describe, expect, it, vi } from 'vitest';
import { approvalSurface, questionSurface } from '../src/messaging/interactions/surface.js';
import {
  MessagingProviderError,
  type MessagingApprovalCard,
  type MessagingProvider,
  type MessagingQuestionCard,
} from '../src/messaging/provider.js';

const route = { version: 1 as const, messageId: 'om_source', conversationId: 'oc_private' };
const receipt = { version: 1 as const, messageId: 'om_text', conversationId: 'oc_private' };

function setup(cards?: Partial<Pick<MessagingProvider, 'approvalCard' | 'questionCard'>>) {
  const texts: string[] = [];
  const reply = vi.fn<NonNullable<MessagingProvider['reply']>>(async (input) => {
    texts.push(input.text);
    return { accepted: true as const, receipt };
  });
  const provider = { reply, ...cards } as unknown as MessagingProvider;
  return {
    texts,
    reply,
    context: { provider, identity: { platform: 'feishu' }, paired: { actorId: 'ou_alice' } },
  };
}

const envelope = (beforeSend = () => true) => ({
  accountRef: 'lark-qa',
  fingerprint: 'a'.repeat(64),
  route,
  signal: new AbortController().signal,
  beforeSend,
});

const approval = (over: Partial<MessagingApprovalCard> = {}): MessagingApprovalCard => ({
  requestId: '00000000-0000-4000-8000-000000000001',
  title: 'Tool approval / 工具审批',
  detail: 'Awaiting an authorized decision\nbash\n{"command":"date"}',
  status: 'pending',
  ...over,
});

const question = (over: Partial<MessagingQuestionCard> = {}): MessagingQuestionCard => ({
  requestId: '00000000-0000-4000-8000-000000000002',
  reference: '0123456789AB',
  status: 'pending',
  detail: 'Alpha',
  questions: [
    {
      id: 'one',
      header: 'Pick',
      question: 'Which one?',
      options: [{ label: 'Alpha', description: 'First' }, { label: 'Beta' }],
    },
    { id: 'many', question: 'Which ones?', multiSelect: true, options: [{ label: 'Gamma' }] },
    { id: 'free', question: 'Why?' },
  ],
  ...over,
});

const pairing = {
  kind: 'pairing',
  requestId: '00000000-0000-4000-8000-000000000003',
} as unknown as Parameters<NonNullable<MessagingProvider['approvalCard']>>[0]['card'];

describe('plain text presenter', () => {
  it('renders approval and question text', async () => {
    const f = setup();
    const approve = approvalSurface(f.context)!;
    const ask = questionSurface(f.context)!;
    await approve({ ...envelope(), card: approval() });
    await approve({ ...envelope(), card: approval({ actions: ['allowed-once'] }) });
    await approve({ ...envelope(), card: approval({ actions: ['rejected'] }) });
    for (const status of ['rejected', 'expired', 'executed'] as const)
      await approve({
        ...envelope(),
        card: approval({ status, detail: `${status}\ninternal` }),
        update: true,
      });
    await ask({ ...envelope(), card: question() });
    await ask({ ...envelope(), card: question({ questions: question().questions.slice(0, 1) }) });
    for (const status of ['answered', 'cancelled', 'expired', 'web-required'] as const)
      await ask({ ...envelope(), card: question({ status }), update: true });
    expect(f.texts).toMatchSnapshot();
  });

  it('returns the receipt and the route it replied to', async () => {
    const f = setup();
    const replyTo = {
      messageId: 'om_source',
      conversationId: 'oc_private',
      actorId: 'ou_alice',
    };
    expect(await approvalSurface(f.context)!({ ...envelope(), card: approval() })).toEqual({
      sent: true,
      receipt,
      replyTo,
    });
    expect(f.reply.mock.calls[0]![0]).toMatchObject({ route: replyTo, standalone: true });
  });

  it('sends nothing when the request is no longer live', async () => {
    const f = setup();
    await expect(
      approvalSurface(f.context)!({ ...envelope(() => false), card: approval() }),
    ).rejects.toMatchObject({ code: 'request-expired', disposition: 'not-started' });
    expect(f.reply).not.toHaveBeenCalled();
  });

  it('has no surface without cards and replies', () => {
    const context = {
      provider: {} as MessagingProvider,
      identity: { platform: 'feishu' },
      paired: { actorId: 'ou_alice' },
    };
    expect(approvalSurface(context)).toBeUndefined();
    expect(questionSurface(context)).toBeUndefined();
  });
});

describe('presenter degradation', () => {
  const refuse = (code: string, disposition: 'not-started' | 'unknown') => async () => {
    throw new MessagingProviderError(code, disposition);
  };

  it('uses text only when cards are known to be unavailable and unsent', async () => {
    const f = setup({
      approvalCard: refuse('capability-unavailable', 'not-started'),
      questionCard: refuse('capability-unavailable', 'not-started'),
    });
    await approvalSurface(f.context)!({ ...envelope(), card: approval() });
    await questionSurface(f.context)!({ ...envelope(), card: question() });
    expect(f.reply).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['capability-unavailable', 'unknown'],
    ['provider-result-unknown', 'unknown'],
    ['stale-route', 'not-started'],
  ] as const)('keeps %s with %s as the result', async (code, disposition) => {
    const f = setup({
      approvalCard: refuse(code, disposition),
      questionCard: refuse(code, disposition),
    });
    await expect(
      approvalSurface(f.context)!({ ...envelope(), card: approval() }),
    ).rejects.toMatchObject({ code, disposition });
    await expect(
      questionSurface(f.context)!({ ...envelope(), card: question() }),
    ).rejects.toMatchObject({ code, disposition });
    expect(f.reply).not.toHaveBeenCalled();
  });

  it('never turns a pairing card into text', async () => {
    const f = setup({ approvalCard: refuse('capability-unavailable', 'not-started') });
    await expect(
      approvalSurface(f.context)!({ ...envelope(), card: pairing }),
    ).rejects.toMatchObject({ code: 'capability-unavailable' });
    await expect(
      approvalSurface(setup().context)!({ ...envelope(), card: pairing }),
    ).rejects.toMatchObject({ code: 'capability-unavailable' });
    expect(f.reply).not.toHaveBeenCalled();
  });

  it('keeps card failures when the provider cannot reply', async () => {
    const context = {
      provider: {
        approvalCard: refuse('capability-unavailable', 'not-started'),
      } as unknown as MessagingProvider,
      identity: { platform: 'feishu' },
      paired: { actorId: 'ou_alice' },
    };
    await expect(
      approvalSurface(context)!({ ...envelope(), card: approval() }),
    ).rejects.toMatchObject({ code: 'capability-unavailable' });
  });
});
