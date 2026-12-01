import { ToolCallId } from '@deepseek-ai/dsh-llm';
import { humanContext, OWNER_HUMAN_CONTEXT } from '../src/humans/context.js';
import { Context } from '@deepseek-ai/cordis';

import { describe, expect, it, vi } from 'vitest';

import {
  ChannelUserQuestions,
  registerChannelUserQuestions,
  type TimedQuestionPort,
} from '../src/channels/user-questions.js';
import { createBotStateTracker } from '../src/state/bot-state.js';

import { channelId, fixture, questions, sessionId } from './fixtures/user-questions.js';

describe('native DSH questions in a PersonaBot DM', () => {
  it('publishes only committed requests and accepted answers, while a broken observer cannot settle the owner', async () => {
    const state = fixture();
    const notices: string[] = [];
    state.answerer.observe((notice, status) => {
      expect(state.channels.message(channelId, notice.messageId)).toBeDefined();
      notices.push(status);
    });
    state.answerer.observe(() => {
      throw new Error('observer failed');
    });
    const wait = state.answerer.ask({ agent: state.agent, questions });
    await vi.waitFor(() => expect(notices).toEqual(['pending']));
    const id = state.answerer.activeMessageIds()[0]!;
    expect(state.answerer.pending('ada', id)?.sessionId).toBe(sessionId);
    expect(
      await state.answerer.answer(
        'ada',
        id,
        {
          answers: [{ id: questions[0]!.id, selected: ['main'] }],
        },
        OWNER_HUMAN_CONTEXT,
      ),
    ).toBe(true);
    await wait;
    expect(notices).toEqual(['pending', 'answered']);
    expect(state.warn).toHaveBeenCalledWith('user-question-notification-failed');
  });

  it('rechecks external authority inside the canonical Channel commit queue and preserves the ask when it is revoked', async () => {
    const state = fixture();
    const wait = state.answerer.ask({ agent: state.agent, questions });
    await vi.waitFor(() => expect(state.answerer.activeMessageIds()).toHaveLength(1));
    const id = state.answerer.activeMessageIds()[0]!;
    let authorized = true;
    await vi.waitFor(() => expect(state.answerer.pending('ada', id)).toBeDefined());
    const answer = { answers: [{ id: questions[0]!.id, selected: ['main'] }] };
    const result = state.answerer.answer('ada', id, answer, OWNER_HUMAN_CONTEXT, {
      actor: {
        platform: 'feishu',
        bindingId: 'binding',
        fingerprint: 'a'.repeat(64),
        actorId: 'ou_human',
        pairingId: 'pairing',
        pairingRevision: 1,
        conversationId: 'oc_dm',
        messageId: 'om_card',
      },
      authorized: () => authorized,
    });
    authorized = false;
    expect(await result).toBe(false);
    expect(state.channels.readMessages(channelId)).toHaveLength(1);
    expect(state.answerer.status('ada', id)).toBe('pending');
    expect(await state.answerer.answer('ada', id, answer, OWNER_HUMAN_CONTEXT)).toBe(true);
    expect(await wait).toEqual(answer);
  });

  it('keeps the original native ask after a failed answer write and accepts only one winner', async () => {
    const state = fixture();
    const wait = state.answerer.ask({ agent: state.agent, questions });
    await vi.waitFor(() => expect(state.answerer.activeMessageIds()).toHaveLength(1));
    const id = state.answerer.activeMessageIds()[0]!;
    const answer = { answers: [{ id: questions[0]!.id, selected: ['main'] }] };
    await vi.waitFor(() => expect(state.answerer.pending('ada', id)).toBeDefined());
    vi.spyOn(state.channels, 'appendMessage').mockRejectedValueOnce(
      new Error('answer write failed'),
    );
    await expect(state.answerer.answer('ada', id, answer, OWNER_HUMAN_CONTEXT)).rejects.toThrow(
      'answer write failed',
    );
    expect(state.answerer.status('ada', id)).toBe('pending');
    expect(
      await Promise.all([
        state.answerer.answer('ada', id, answer, OWNER_HUMAN_CONTEXT),
        state.answerer.answer('ada', id, answer, OWNER_HUMAN_CONTEXT),
      ]),
    ).toEqual([true, false]);
    expect(await wait).toEqual(answer);
    expect(
      state.channels.readMessages(channelId).filter((m) => m.userQuestionResolution),
    ).toHaveLength(1);
  });

  it('requires explicit owner reconciliation after a write commits but reports an uncertain result', async () => {
    const state = fixture();
    const wait = state.answerer.ask({ agent: state.agent, questions });
    await vi.waitFor(() => expect(state.answerer.activeMessageIds()).toHaveLength(1));
    const id = state.answerer.activeMessageIds()[0]!;
    await vi.waitFor(() => expect(state.answerer.pending('ada', id)).toBeDefined());
    const answer = { answers: [{ id: questions[0]!.id, selected: ['main'] }] };
    const append = state.channels.appendMessage.bind(state.channels);
    vi.spyOn(state.channels, 'appendMessage').mockImplementationOnce(async (...args) => {
      await append(...args);
      throw new Error('post-commit write outcome unknown');
    });
    await expect(state.answerer.answer('ada', id, answer, OWNER_HUMAN_CONTEXT)).rejects.toThrow(
      'unknown',
    );
    expect(await state.answerer.answer('ada', id, answer, OWNER_HUMAN_CONTEXT)).toBe(false);
    expect(state.answerer.pending('ada', id)).toBeDefined();
    expect(state.answerer.reconcile('ada', id)).toBe(true);
    expect(await wait).toEqual(answer);
    expect(
      state.channels.readMessages(channelId).filter((m) => m.userQuestionResolution),
    ).toHaveLength(1);
  });

  it('commits a card, validates the Human answer, and resumes the same waiting request', async () => {
    const state = fixture();
    const wait = state.answerer.ask({ agent: state.agent, questions });
    await vi.waitFor(() => expect(state.channels.readMessages(channelId)).toHaveLength(1));
    const request = state.channels.readMessages(channelId)[0]!;
    expect(request.userQuestionRequest).toEqual({ sessionId, questions });
    expect(state.answerer.status('ada', request.id)).toBe('pending');
    expect(state.states.snapshot('ada')).toMatchObject({
      state: 'working',
      attention: { approvalCount: 0, questionCount: 1 },
    });
    expect(state.answerer.activeMessageIds()).toEqual([request.id]);
    expect(
      await state.answerer.answer(
        'other-bot',
        request.id,
        {
          answers: [{ id: 'memory-branch', selected: ['history-qa'] }],
        },
        OWNER_HUMAN_CONTEXT,
      ),
    ).toBe(false);
    expect(
      await state.answerer.answer(
        'ada',
        request.id,
        {
          answers: [{ id: 'memory-branch', selected: ['unoffered'] }],
        },
        OWNER_HUMAN_CONTEXT,
      ),
    ).toBe(false);
    const expected = { answers: [{ id: 'memory-branch', selected: ['history-qa'] }] };
    expect(await state.answerer.answer('ada', request.id, expected, OWNER_HUMAN_CONTEXT)).toBe(
      true,
    );
    expect(await wait).toEqual(expected);
    expect(state.states.snapshot('ada').attention).toBeUndefined();
    expect(
      state.channels
        .readMessages(channelId)
        .find((item) => item.userQuestionResolution !== undefined)?.userQuestionResolution,
    ).toEqual({
      requestMessageId: request.id,
      state: 'answered',
      answers: expected.answers,
      decidedBy: { humanId: OWNER_HUMAN_CONTEXT.humanId },
    });
    expect(state.answerer.status('ada', request.id)).toBe('answered');
    expect(state.answerer.activeMessageIds()).toEqual([]);
    expect(await state.answerer.answer('ada', request.id, expected, OWNER_HUMAN_CONTEXT)).toBe(
      false,
    );
    const restarted = new ChannelUserQuestions(
      state.channels,
      state.ownership,
      () => false,
      state.warn,
    );
    expect(restarted.status('ada', request.id)).toBe('answered');
    expect(restarted.status('ada', 'missing-request')).toBe('expired');
    expect(restarted.activeMessageIds()).toEqual([]);
    expect(await restarted.answer('ada', request.id, expected, OWNER_HUMAN_CONTEXT)).toBe(false);
  });

  it('finds answered questions beyond the latest page before and after service restart', async () => {
    const state = fixture();
    const wait = state.answerer.ask({ agent: state.agent, questions });
    await vi.waitFor(() => expect(state.answerer.activeMessageIds()).toHaveLength(1));
    const id = state.answerer.activeMessageIds()[0]!;
    const appendHistory = async (prefix: string) => {
      for (let index = 0; index < 205; index++) {
        await state.channels.appendMessage(OWNER_HUMAN_CONTEXT, channelId, {
          id: `${prefix}-${index}`,
          at: new Date().toISOString(),
          author: { kind: 'human' },
          body: 'Intervening message',
        });
      }
    };
    await appendHistory('before-answer');
    const answer = { answers: [{ id: questions[0]!.id, selected: ['main'] }] };
    expect(await state.answerer.answer('ada', id, answer, OWNER_HUMAN_CONTEXT)).toBe(true);
    expect(await wait).toEqual(answer);
    expect(state.answerer.status('ada', id)).toBe('answered');
    await appendHistory('after-answer');
    const restarted = new ChannelUserQuestions(
      state.channels,
      state.ownership,
      () => false,
      state.warn,
    );
    expect(restarted.status('ada', id)).toBe('answered');
    expect(await restarted.answer('ada', id, answer, OWNER_HUMAN_CONTEXT)).toBe(false);
  });

  it('posts a card for more than three questions and a long question instead of leaving them to DSH', async () => {
    const state = fixture();
    const many = Array.from({ length: 5 }, (_, index) => ({
      id: 'q' + index,
      question: 'Question ' + index + '?',
      ...(index === 0 ? { detail: 'x'.repeat(20_000) } : {}),
      options: [{ label: 'yes' }, { label: 'no' }],
    }));
    const wait = state.answerer.ask({ agent: state.agent, questions: many });
    await vi.waitFor(() => expect(state.channels.readMessages(channelId)).toHaveLength(1));
    const request = state.channels.readMessages(channelId)[0]!;
    expect(request.userQuestionRequest?.questions).toHaveLength(5);
    const expected = {
      answers: many.map((item, index) =>
        index === 0
          ? { id: item.id, selected: [], custom: 'y'.repeat(5_000) }
          : { id: item.id, selected: ['yes'] },
      ),
    };
    expect(await state.answerer.answer('ada', request.id, expected, OWNER_HUMAN_CONTEXT)).toBe(
      true,
    );
    expect(await wait).toEqual(expected);
  });

  it('accepts a free-text answer and prevents a stopped or stale Session from resuming', async () => {
    const state = fixture();
    const controller = new AbortController();
    const wait = state.answerer.ask({ agent: state.agent, questions, signal: controller.signal });
    const rejected = expect(wait).rejects.toThrow(/cancelled/);
    await vi.waitFor(() => expect(state.channels.readMessages(channelId)).toHaveLength(1));
    const request = state.channels.readMessages(channelId)[0]!;
    controller.abort();
    await rejected;
    expect(state.states.snapshot('ada').attention).toBeUndefined();
    await vi.waitFor(() => expect(state.channels.readMessages(channelId)).toHaveLength(2));
    expect(
      state.channels
        .readMessages(channelId)
        .find((item) => item.userQuestionResolution !== undefined)?.userQuestionResolution?.state,
    ).toBe('cancelled');
    expect(state.answerer.status('ada', request.id)).toBe('expired');
    expect(state.answerer.activeMessageIds()).toEqual([]);
    expect(
      await state.answerer.answer(
        'ada',
        request.id,
        {
          answers: [{ id: 'memory-branch', selected: [], custom: 'my-history' }],
        },
        OWNER_HUMAN_CONTEXT,
      ),
    ).toBe(false);
  });

  it('expires a stale live Agent without accepting a late answer', async () => {
    const state = fixture();
    const wait = state.answerer.ask({ agent: state.agent, questions });
    const rejected = expect(wait).rejects.toThrow(/cancelled/);
    await vi.waitFor(() => expect(state.channels.readMessages(channelId)).toHaveLength(1));
    const id = state.channels.readMessages(channelId)[0]!.id;
    state.setLive(false);
    expect(state.answerer.status('ada', id)).toBe('expired');
    expect(
      await state.answerer.answer(
        'ada',
        id,
        {
          answers: [{ id: 'memory-branch', selected: ['history-qa'] }],
        },
        OWNER_HUMAN_CONTEXT,
      ),
    ).toBe(false);
    await rejected;
    expect(state.states.snapshot('ada').attention).toBeUndefined();
    expect(state.answerer.status('ada', id)).toBe('expired');
    await vi.waitFor(() =>
      expect(state.channels.readMessages(channelId)[0]?.userQuestionResolution?.state).toBe(
        'cancelled',
      ),
    );
  });

  it('keeps cancellation final when a Session stops during answer persistence', async () => {
    const state = fixture();
    const controller = new AbortController();
    const wait = state.answerer.ask({ agent: state.agent, questions, signal: controller.signal });
    const rejected = expect(wait).rejects.toThrow(/cancelled/);
    await vi.waitFor(() => expect(state.channels.readMessages(channelId)).toHaveLength(1));
    const id = state.channels.readMessages(channelId)[0]!.id;
    const append = state.channels.appendMessage.bind(state.channels);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.spyOn(state.channels, 'appendMessage').mockImplementation(
      async (human, channel, message) => {
        const saved = await append(human, channel, message);
        if (message.userQuestionResolution?.state === 'answered') await gate;
        return saved;
      },
    );
    const answer = state.answerer.answer(
      'ada',
      id,
      {
        answers: [{ id: 'memory-branch', selected: ['history-qa'] }],
      },
      OWNER_HUMAN_CONTEXT,
    );
    await vi.waitFor(() =>
      expect(
        state.channels
          .readMessages(channelId)
          .some((item) => item.userQuestionResolution?.state === 'answered'),
      ).toBe(true),
    );
    controller.abort();
    release();
    expect(await answer).toBe(false);
    await rejected;
    expect(state.states.snapshot('ada').attention).toBeUndefined();
    await vi.waitFor(() =>
      expect(state.channels.readMessages(channelId)[0]?.userQuestionResolution?.state).toBe(
        'cancelled',
      ),
    );
  });

  it('leaves Assignment questions to another native answerer', async () => {
    const state = fixture('assignment');
    expect(await state.answerer.ask({ agent: state.agent, questions })).toBeUndefined();
    expect(state.channels.readMessages(channelId)).toHaveLength(0);
  });

  it('allows custom answers but rejects incomplete or fabricated option sets', async () => {
    const state = fixture();
    const wait = state.answerer.ask({ agent: state.agent, questions });
    await vi.waitFor(() => expect(state.channels.readMessages(channelId)).toHaveLength(1));
    const id = state.channels.readMessages(channelId)[0]!.id;
    expect(await state.answerer.answer('ada', id, { answers: [] }, OWNER_HUMAN_CONTEXT)).toBe(
      false,
    );
    expect(
      await state.answerer.answer(
        'ada',
        id,
        {
          answers: [{ id: 'memory-branch', selected: ['main', 'history-qa'] }],
        },
        OWNER_HUMAN_CONTEXT,
      ),
    ).toBe(false);
    expect(
      await state.answerer.answer(
        'ada',
        id,
        {
          answers: [{ id: 'memory-branch', selected: ['main'], custom: 'another-branch' }],
        },
        OWNER_HUMAN_CONTEXT,
      ),
    ).toBe(false);
    const expected = { answers: [{ id: 'memory-branch', selected: [], custom: 'another-branch' }] };
    expect(await state.answerer.answer('ada', id, expected, OWNER_HUMAN_CONTEXT)).toBe(true);
    expect(await wait).toEqual(expected);
    expect(state.states.snapshot('ada').attention).toBeUndefined();
  });
});

describe('native timed question card continuation', () => {
  it('logs unexpected answer failures without prompt or answer text and leaves the card retryable', async () => {
    const port = {
      read: () => ({ state: 'open' as const }),
      answer: vi.fn(() => 'accepted' as const),
      recordAnswer: vi.fn(),
    };
    port.recordAnswer.mockImplementationOnce(() => {
      throw new TypeError('CONFIDENTIAL_PROMPT CONFIDENTIAL_ANSWER');
    });
    const state = fixture('orchestrator', port);
    const pending = state.answerer.ask({
      agent: state.agent,
      questions,
      wait: { callId: ToolCallId('log-failure'), timed: true },
    });
    void pending.catch(() => {});
    await vi.waitFor(() => expect(state.answerer.activeMessageIds()).toHaveLength(1));
    const id = state.answerer.activeMessageIds()[0]!;
    const answer = { answers: [{ id: questions[0]!.id, selected: ['main'] }] };
    await expect(state.answerer.answer('ada', id, answer, OWNER_HUMAN_CONTEXT)).rejects.toThrow(
      TypeError,
    );
    const log = state.warn.mock.calls.map((call) => String(call[0])).join('\n');
    expect(log).toContain(
      'botharness.channel_question.answer_failed method=userQuestionAnswer phase=native-receipt kind=type',
    );
    expect(log).not.toContain('CONFIDENTIAL');
    expect(state.answerer.status('ada', id)).toBe('pending');
    expect(await state.answerer.answer('ada', id, answer, OWNER_HUMAN_CONTEXT)).toBe(true);
    expect(await pending).toEqual(answer);
    state.answerer.close();
  });

  it('notifies subscribers of a deferred native answer before settlement', async () => {
    const answer = { answers: [{ id: 'memory-branch', selected: ['main'] }] };
    let native: ReturnType<TimedQuestionPort['read']> = { state: 'open' };
    const port: TimedQuestionPort = {
      read: () => native,
      answer: vi.fn(() => 'accepted' as const),
    };
    const state = fixture('orchestrator', port);
    const wait = state.answerer.ask({
      agent: state.agent,
      questions,
      wait: { callId: 'in-time', timed: true },
    } as Parameters<ChannelUserQuestions['ask']>[0]);
    await vi.waitFor(() => expect(state.channels.readMessages(channelId)).toHaveLength(1));
    const id = state.channels.readMessages(channelId)[0]!.id;
    const statusChanged = vi.fn(({ messageId }: { messageId: string }) =>
      state.answerer.status('ada', messageId),
    );
    const unsubscribe = state.answerer.subscribeStatus(statusChanged);
    expect(await state.answerer.answer('ada', id, answer, OWNER_HUMAN_CONTEXT)).toBe(true);
    expect(await wait).toEqual(answer);
    expect(state.channels.readMessages(channelId)).toHaveLength(1);
    expect(state.answerer.status('ada', id)).toBe('submitted');
    expect(statusChanged).toHaveBeenCalledExactlyOnceWith({ channelId, messageId: id });
    expect(statusChanged).toHaveReturnedWith('submitted');
    unsubscribe();
    expect(port.answer).not.toHaveBeenCalled();
    native = { state: 'answered', answer };
    await state.answerer.reconcileSession(sessionId);
    expect(state.answerer.status('ada', id)).toBe('answered');
  });
  async function continued() {
    const answer = { answers: [{ id: 'memory-branch', selected: ['history-qa'] }] };
    let native: ReturnType<TimedQuestionPort['read']> = { state: 'open' };
    const port: TimedQuestionPort = {
      read: vi.fn(() => native),
      answer: vi.fn(() => 'accepted' as const),
    };
    const state = fixture('orchestrator', port);
    const controller = new AbortController();
    const wait = state.answerer.ask({
      agent: state.agent,
      questions,
      signal: controller.signal,
      wait: { callId: 'original', timed: true },
    } as Parameters<ChannelUserQuestions['ask']>[0]);
    await vi.waitFor(() => expect(state.channels.readMessages(channelId)).toHaveLength(1));
    const id = state.channels.readMessages(channelId)[0]!.id;
    const error = Object.assign(new Error('native deadline'), {
      name: 'UserQuestionError',
      code: 'ASK_TIMED_OUT',
    });
    const rejected = expect(wait).rejects.toBe(error);
    controller.abort(error);
    await rejected;
    native = { state: 'continued' };
    return {
      ...state,
      port,
      id,
      answer,
      setNative: (value: typeof native) => {
        native = value;
      },
    };
  }

  it('keeps the original card answerable after the foreground ends and settles only on native admission', async () => {
    const state = await continued();
    expect(state.channels.readMessages(channelId)).toHaveLength(1);
    expect(state.channels.readMessages(channelId)[0]?.userQuestionRequest?.callId).toBe('original');
    expect(state.answerer.status('ada', state.id)).toBe('pending');
    expect(state.answerer.requests('ada')).toMatchObject([
      { messageId: state.id, callId: 'original' },
    ]);
    expect(state.answerer.activeSessionIds()).toEqual([sessionId]);
    expect(state.states.snapshot('ada').attention?.questionCount).toBe(1);
    expect(await state.answerer.answer('other', state.id, state.answer, OWNER_HUMAN_CONTEXT)).toBe(
      false,
    );
    expect(await state.answerer.answer('ada', state.id, { answers: [] }, OWNER_HUMAN_CONTEXT)).toBe(
      false,
    );
    expect(state.port.answer).not.toHaveBeenCalled();
    expect(await state.answerer.answer('ada', state.id, state.answer, OWNER_HUMAN_CONTEXT)).toBe(
      true,
    );
    expect(state.port.answer).toHaveBeenCalledWith(sessionId, 'original', state.answer);
    expect(state.answerer.status('ada', state.id)).toBe('submitted');
    expect(state.answerer.requests('ada')).toMatchObject([
      { messageId: state.id, callId: 'original' },
    ]);
    await state.answerer.reconcileSession(sessionId);
    expect(state.channels.readMessages(channelId)).toHaveLength(1);
    expect(await state.answerer.answer('ada', state.id, state.answer, OWNER_HUMAN_CONTEXT)).toBe(
      false,
    );
    state.setNative({ state: 'answered', answer: state.answer });
    await state.answerer.reconcileSession(sessionId);
    expect(state.channels.readMessages(channelId)[0]?.userQuestionResolution).toMatchObject({
      state: 'answered',
      answers: state.answer.answers,
    });
    expect(state.channels.readMessages(channelId)[0]?.author).toEqual({
      kind: 'human',
      humanId: OWNER_HUMAN_CONTEXT.humanId,
      displayName: 'Human',
    });
    expect(state.answerer.status('ada', state.id)).toBe('answered');
    expect(state.answerer.requests('ada')).toEqual([]);
    expect(state.answerer.activeMessageIds()).toEqual([]);
    expect(state.states.snapshot('ada').attention).toBeUndefined();
  });

  it('lets a discarded native reply be submitted again without falsely recording an answer', async () => {
    const state = await continued();
    const discard = vi.fn();
    state.port.discardAnswer = discard;
    const changes: string[] = [];
    const off = state.answerer.subscribeStatus((card) => {
      expect(card).toEqual({ channelId, messageId: state.id });
      changes.push(state.answerer.status('ada', state.id));
    });
    expect(await state.answerer.answer('ada', state.id, state.answer, OWNER_HUMAN_CONTEXT)).toBe(
      true,
    );
    state.answerer.discardReply(sessionId, 'other-call');
    expect(state.answerer.status('ada', state.id)).toBe('submitted');
    expect(changes).toEqual(['submitted']);
    state.answerer.discardReply(sessionId, 'original');
    expect(discard).toHaveBeenCalledWith(sessionId, 'original');
    expect(state.answerer.status('ada', state.id)).toBe('pending');
    expect(state.channels.readMessages(channelId)).toHaveLength(1);
    expect(await state.answerer.answer('ada', state.id, state.answer, OWNER_HUMAN_CONTEXT)).toBe(
      true,
    );
    state.setNative({ state: 'answered', answer: state.answer });
    await state.answerer.reconcileSession(sessionId);
    expect(
      state.channels.readMessages(channelId)[0]?.userQuestionResolution?.decidedBy?.humanId,
    ).toBe(OWNER_HUMAN_CONTEXT.humanId);
    expect(changes).toEqual(['submitted', 'pending', 'submitted', 'answered']);
    off();
    state.answerer.close();
  });

  it.each([false, true])(
    'does not attribute a later native-only answer to the Human whose reply was discarded (receipt: %s)',
    async (receipts) => {
      const state = await continued();
      if (receipts) {
        let receipt: typeof OWNER_HUMAN_CONTEXT | undefined;
        state.port.recordAnswer = (_session, _call, _answer, human) => {
          receipt = human;
        };
        state.port.discardAnswer = () => {
          receipt = undefined;
        };
        state.port.answeringHuman = () => receipt;
      }
      expect(await state.answerer.answer('ada', state.id, state.answer, OWNER_HUMAN_CONTEXT)).toBe(
        true,
      );
      state.answerer.discardReply(sessionId, 'original');
      state.setNative({ state: 'answered', answer: state.answer });
      await state.answerer.reconcileSession(sessionId);
      const resolution = state.channels.readMessages(channelId)[0];
      expect(resolution?.userQuestionResolution?.state).toBe('answered');
      expect(resolution?.userQuestionResolution?.decidedBy).toBeUndefined();
      expect(resolution?.author).toEqual({ kind: 'system' });
      state.answerer.close();
    },
  );

  it('fails closed for changed ownership and a missing native question', async () => {
    for (const invalidate of [
      (state: Awaited<ReturnType<typeof continued>>) => state.setNative(undefined),
      (state: Awaited<ReturnType<typeof continued>>) => {
        vi.spyOn(state.ownership, 'resolve').mockReturnValue(undefined);
      },
    ]) {
      const state = await continued();
      invalidate(state);
      expect(state.answerer.status('ada', state.id)).toBe('expired');
      expect(await state.answerer.answer('ada', state.id, state.answer, OWNER_HUMAN_CONTEXT)).toBe(
        false,
      );
      expect(state.port.answer).not.toHaveBeenCalled();
      expect(state.states.snapshot('ada').attention).toBeUndefined();
    }
  });
});

describe('timed question cards outlive their asking Agent', () => {
  function recoveringPort(native: () => ReturnType<TimedQuestionPort['read']>) {
    const delivered: string[][] = [];
    const port = {
      read: vi.fn(() => native()),
      answer: vi.fn(() => 'accepted' as const),
      available: vi.fn(() => true),
      bind: vi.fn(() => undefined),
      recover: vi.fn<NonNullable<TimedQuestionPort['recover']>>((sessionId, channel, messageId) => {
        delivered.push([sessionId, channel, messageId]);
        return async (deliver) => deliver();
      }),
    } satisfies TimedQuestionPort;
    return { port, delivered };
  }

  async function askTimed(state: ReturnType<typeof fixture>, callId = 'original') {
    const controller = new AbortController();
    const wait = state.answerer.ask({
      agent: state.agent,
      questions,
      signal: controller.signal,
      wait: { callId, timed: true },
    } as Parameters<ChannelUserQuestions['ask']>[0]);
    void wait.catch(() => undefined);
    await vi.waitFor(() => expect(state.channels.readMessages(channelId)).toHaveLength(1));
    return { controller, id: state.channels.readMessages(channelId)[0]!.id };
  }

  const answer = { answers: [{ id: 'memory-branch', selected: ['history-qa'] }] };

  it('keeps the card open across a Host restart and answers it through the resumed Session', async () => {
    let native: ReturnType<TimedQuestionPort['read']> = { state: 'open' };
    const before = recoveringPort(() => native);
    const state = fixture('orchestrator', before.port);
    const { id } = await askTimed(state);
    state.answerer.close();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(state.channels.readMessages(channelId)).toHaveLength(1);

    const states = createBotStateTracker();
    const after = recoveringPort(() => native);
    const restarted = new ChannelUserQuestions(
      state.channels,
      state.ownership,
      () => false,
      vi.fn(),
      (slug, count) => states.setQuestionCount(slug, count),
      after.port,
    );
    expect(restarted.status('ada', id)).toBe('expired');
    await restarted.recover([{ channelId, messageId: id }]);
    expect(restarted.status('ada', id)).toBe('pending');
    expect(restarted.requests('ada')).toMatchObject([{ messageId: id, callId: 'original' }]);
    expect(restarted.activeMessageIds()).toEqual([id]);
    expect(states.snapshot('ada').attention?.questionCount).toBe(1);

    after.port.recover.mockImplementationOnce((sessionId, channel, messageId) => {
      after.delivered.push([sessionId, channel, messageId]);
      return async (deliver) => {
        native = { state: 'continued' };
        return deliver();
      };
    });
    expect(await restarted.answer('ada', id, answer, OWNER_HUMAN_CONTEXT)).toBe(true);
    expect(after.delivered).toEqual([[sessionId, channelId, id]]);
    expect(after.port.answer).toHaveBeenCalledWith(sessionId, 'original', answer);
    expect(restarted.status('ada', id)).toBe('submitted');
    native = { state: 'answered', answer };
    await restarted.reconcileSession(sessionId);
    expect(
      state.channels.readMessages(channelId).find((item) => item.userQuestionResolution)
        ?.userQuestionResolution,
    ).toEqual({
      requestMessageId: id,
      state: 'answered',
      answers: answer.answers,
      decidedBy: { humanId: OWNER_HUMAN_CONTEXT.humanId, displayName: 'Human' },
    });
    expect(restarted.status('ada', id)).toBe('answered');
    expect(states.snapshot('ada').attention).toBeUndefined();
  });

  it.each(['foreground', 'continued'] as const)(
    'recovers the submitting member after a %s answer before the Channel commit',
    async (mode) => {
      let native: ReturnType<TimedQuestionPort['read']> = { state: 'open' };
      let receipt: { answer: typeof answer; human: ReturnType<typeof humanContext> } | undefined;
      const { port } = recoveringPort(() => native);
      const timed: TimedQuestionPort = {
        ...port,
        recordAnswer: (_session, _call, submitted, human) => {
          receipt = { answer: submitted, human };
        },
        answeringHuman: (_session, _call, submitted) =>
          JSON.stringify(receipt?.answer) === JSON.stringify(submitted)
            ? receipt?.human
            : undefined,
      };
      const state = fixture('orchestrator', timed);
      const { id, controller } = await askTimed(state);
      if (mode === 'continued') {
        controller.abort(Object.assign(new Error('native deadline'), { code: 'ASK_TIMED_OUT' }));
        state.setLive(false);
        native = { state: 'continued' };
      }
      const member = humanContext('bob');
      expect(await state.answerer.answer('ada', id, answer, member)).toBe(true);
      expect(receipt?.human).toEqual(member);
      state.answerer.close();
      native = { state: 'answered', answer };
      const restarted = new ChannelUserQuestions(
        state.channels,
        state.ownership,
        () => false,
        undefined,
        undefined,
        timed,
      );
      await restarted.recover([{ channelId, messageId: id }]);
      const resolution = state.channels
        .readMessages(channelId)
        .find((item) => item.userQuestionResolution);
      expect(resolution?.userQuestionResolution?.decidedBy).toEqual({
        humanId: 'bob',
        displayName: 'Human',
      });
      expect(resolution?.author).toMatchObject({ kind: 'human', humanId: 'bob' });
      restarted.close();
    },
  );

  it('records a native answer settled while the Host was down', async () => {
    const { port } = recoveringPort(() => ({ state: 'answered', answer }));
    const state = fixture('orchestrator', port);
    const message = await state.channels.appendMessage(OWNER_HUMAN_CONTEXT, channelId, {
      id: 'recovered-card',
      at: new Date().toISOString(),
      author: { kind: 'bot', slug: 'ada' },
      body: questions[0]!.question,
      userQuestionRequest: { sessionId, callId: 'original', questions },
    });
    expect(message).toBeDefined();
    await state.answerer.recover([{ channelId, messageId: 'recovered-card' }]);
    expect(state.answerer.status('ada', 'recovered-card')).toBe('answered');
    expect(state.answerer.activeMessageIds()).toEqual([]);
    const resolution = state.channels
      .readMessages(channelId)
      .find((item) => item.userQuestionResolution);
    expect(resolution?.author).toEqual({ kind: 'system' });
    expect(resolution?.userQuestionResolution?.decidedBy).toBeUndefined();
  });

  it.each(['missing', 'unavailable', 'foreign'] as const)(
    'does not recover a timed question for a %s Session',
    async (status) => {
      const { port } = recoveringPort(() => ({ state: 'continued' }));
      const state = fixture('orchestrator', port);
      await state.channels.appendMessage(OWNER_HUMAN_CONTEXT, channelId, {
        id: 'card',
        at: new Date().toISOString(),
        author: { kind: 'bot', slug: 'ada' },
        body: 'card',
        userQuestionRequest: { sessionId, callId: 'original', questions },
      });
      if (status === 'missing') port.read.mockReturnValue(undefined);
      if (status === 'unavailable') port.available.mockReturnValue(false);
      if (status === 'foreign') vi.spyOn(state.ownership, 'resolve').mockReturnValue(undefined);
      await state.answerer.recover([{ channelId, messageId: 'card' }]);
      expect(state.answerer.activeMessageIds()).toEqual([]);
      expect(
        state.channels.readMessages(channelId).find((message) => message.userQuestionResolution)
          ?.userQuestionResolution,
      ).toEqual(
        status === 'foreign' ? undefined : { requestMessageId: 'card', state: 'cancelled' },
      );
      expect(state.states.snapshot('ada').attention).toBeUndefined();
    },
  );

  it('does not recover a blocking question after restart', async () => {
    const { port } = recoveringPort(() => ({ state: 'continued' }));
    const state = fixture('orchestrator', port);
    await state.channels.appendMessage(OWNER_HUMAN_CONTEXT, channelId, {
      id: 'blocking',
      at: new Date().toISOString(),
      author: { kind: 'bot', slug: 'ada' },
      body: 'blocking',
      userQuestionRequest: { sessionId, questions },
    });
    await state.answerer.recover([{ channelId, messageId: 'blocking' }]);
    expect(state.answerer.activeMessageIds()).toEqual([]);
  });

  it('keeps a timed card answerable when its Agent is disposed or goes stale', async () => {
    for (const end of [
      (state: ReturnType<typeof fixture>) => state.answerer.cancelSession(sessionId),
      (state: ReturnType<typeof fixture>) => state.setLive(false),
    ]) {
      let native: ReturnType<TimedQuestionPort['read']> = { state: 'continued' };
      const { port, delivered } = recoveringPort(() => native);
      const state = fixture('orchestrator', port);
      const { id } = await askTimed(state);
      end(state);
      expect(state.answerer.status('ada', id)).toBe('pending');
      expect(state.states.snapshot('ada').attention?.questionCount).toBe(1);
      expect(await state.answerer.answer('ada', id, answer, OWNER_HUMAN_CONTEXT)).toBe(true);
      expect(delivered).toEqual([[sessionId, channelId, id]]);
      expect(port.answer).toHaveBeenCalledWith(sessionId, 'original', answer);
      native = undefined;
      state.answerer.discardReply(sessionId, 'original');
      expect(state.answerer.status('ada', id)).toBe('expired');
    }
  });

  it('expires a cancelled timed card before the native result commits', async () => {
    const { port } = recoveringPort(() => ({ state: 'open' }));
    const state = fixture('orchestrator', port);
    const { controller, id } = await askTimed(state);
    controller.abort(new Error('turn stopped'));
    expect(state.answerer.status('ada', id)).toBe('expired');
    expect(await state.answerer.answer('ada', id, answer, OWNER_HUMAN_CONTEXT)).toBe(false);
    await vi.waitFor(() =>
      expect(
        state.channels.readMessages(channelId).find((item) => item.userQuestionResolution)
          ?.userQuestionResolution?.state,
      ).toBe('cancelled'),
    );
    expect(state.answerer.activeMessageIds()).toEqual([]);
  });

  it('still cancels a blocking card on Host shutdown', async () => {
    const state = fixture();
    const wait = state.answerer.ask({ agent: state.agent, questions });
    const rejected = expect(wait).rejects.toThrow(/cancelled/);
    await vi.waitFor(() => expect(state.channels.readMessages(channelId)).toHaveLength(1));
    state.answerer.close();
    await rejected;
    await vi.waitFor(() =>
      expect(
        state.channels.readMessages(channelId).find((item) => item.userQuestionResolution)
          ?.userQuestionResolution?.state,
      ).toBe('cancelled'),
    );
  });
});

describe('live question attention authority', () => {
  it('counts committed requests, combines approvals, and independently clears each source', async () => {
    const state = fixture();
    const original = state.states.snapshot('ada');
    state.states.setApprovalCount('ada', 2);
    const first = state.answerer.ask({ agent: state.agent, questions });
    const second = state.answerer.ask({ agent: state.agent, questions });
    await vi.waitFor(() => expect(state.states.snapshot('ada').attention?.questionCount).toBe(2));
    const ids = state.answerer.activeMessageIds();
    const answer = { answers: [{ id: 'memory-branch', selected: ['main'] }] };
    expect(await state.answerer.answer('ada', ids[0]!, answer, OWNER_HUMAN_CONTEXT)).toBe(true);
    await first;
    expect(state.states.snapshot('ada').attention).toEqual({ approvalCount: 2, questionCount: 1 });
    expect(await state.answerer.answer('ada', ids[1]!, answer, OWNER_HUMAN_CONTEXT)).toBe(true);
    await second;
    expect(state.states.snapshot('ada')).toEqual({ ...original, attention: { approvalCount: 2 } });
    state.states.setApprovalCount('ada', 0);
    expect(state.states.snapshot('ada')).toEqual(original);
    const fresh = new ChannelUserQuestions(state.channels, state.ownership);
    expect(fresh.activeMessageIds()).toEqual([]);
    expect(createBotStateTracker().snapshot('ada').attention).toBeUndefined();
  });

  it('does not publish an uncommitted or failed request, including abort during persistence', async () => {
    const state = fixture();
    let release!: () => void;
    const gate = new Promise<void>((done) => {
      release = done;
    });
    const append = state.channels.appendMessage.bind(state.channels);
    vi.spyOn(state.channels, 'appendMessage').mockImplementation(
      async (human, channel, message) => {
        if (message.userQuestionRequest) await gate;
        return append(human, channel, message);
      },
    );
    const controller = new AbortController();
    const request = state.answerer.ask({
      agent: state.agent,
      questions,
      signal: controller.signal,
    });
    const rejected = expect(request).rejects.toThrow(/cancelled/);
    expect(state.states.snapshot('ada').attention).toBeUndefined();
    expect(state.answerer.requests('ada')).toEqual([]);
    controller.abort();
    release();
    await rejected;
    expect(state.states.snapshot('ada').attention).toBeUndefined();
    vi.mocked(state.channels.appendMessage).mockRejectedValueOnce(new Error('storage failed'));
    await expect(state.answerer.ask({ agent: state.agent, questions })).rejects.toThrow(
      'storage failed',
    );
    expect(state.states.snapshot('ada').attention).toBeUndefined();
    expect(state.answerer.activeMessageIds()).toEqual([]);
  });

  it('cancels questions in a disbanded group without writing to it', async () => {
    const state = fixture();
    const request = state.answerer.ask({ agent: state.agent, questions });
    const rejected = expect(request).rejects.toThrow(/its Group ended/);
    await vi.waitFor(() => expect(state.states.snapshot('ada').attention?.questionCount).toBe(1));
    const written = state.channels.readMessages(channelId).length;
    state.answerer.cancelChannel('group-other');
    expect(state.answerer.activeMessageIds()).toHaveLength(1);
    state.answerer.cancelChannel(channelId);
    await rejected;
    expect(state.answerer.activeMessageIds()).toEqual([]);
    expect(state.states.snapshot('ada').attention).toBeUndefined();
    expect(state.channels.readMessages(channelId)).toHaveLength(written);
  });

  it('cancels questions of only the Bots that left a group', async () => {
    const state = fixture();
    const request = state.answerer.ask({ agent: state.agent, questions });
    const rejected = expect(request).rejects.toThrow(/its Group ended/);
    await vi.waitFor(() => expect(state.states.snapshot('ada').attention?.questionCount).toBe(1));
    const written = state.channels.readMessages(channelId).length;
    state.answerer.cancelChannel(channelId, new Set(['another-bot']));
    expect(state.answerer.activeMessageIds()).toHaveLength(1);
    state.answerer.cancelChannel(channelId, new Set(['ada']));
    await rejected;
    expect(state.answerer.activeMessageIds()).toEqual([]);
    expect(state.states.snapshot('ada').attention).toBeUndefined();
    expect(state.channels.readMessages(channelId)).toHaveLength(written);
  });

  it('clears disposed Sessions and close without requiring a query or changing execution', async () => {
    const state = fixture();
    const request = state.answerer.ask({ agent: state.agent, questions });
    const rejected = expect(request).rejects.toThrow(/cancelled/);
    await vi.waitFor(() => expect(state.states.snapshot('ada').attention?.questionCount).toBe(1));
    state.answerer.cancelSession(sessionId);
    await rejected;
    expect(state.states.snapshot('ada').attention).toBeUndefined();
    expect(state.states.snapshot('ada').state).toBe('working');
    const next = state.answerer.ask({ agent: state.agent, questions });
    const closed = expect(next).rejects.toThrow(/cancelled/);
    await vi.waitFor(() => expect(state.states.snapshot('ada').attention?.questionCount).toBe(1));
    state.answerer.close();
    await closed;
    expect(state.states.snapshot('ada').attention).toBeUndefined();
  });
});

describe('Channel question routing before native Client answerers', () => {
  it('commits and resolves an owned question before an earlier answerer can consume it', async () => {
    const state = fixture();
    const ctx = new Context();
    const native = vi.fn(async () => ({ answers: [{ id: 'memory-branch', selected: ['main'] }] }));
    ctx.on('user-questions/request', native, { global: true });
    registerChannelUserQuestions(ctx, state.answerer);
    const waiting = ctx.waterfall(
      'user-questions/request',
      { agent: state.agent, questions },
      native,
    );
    await vi.waitFor(() => expect(state.channels.readMessages(channelId)).toHaveLength(1));
    const request = state.channels.readMessages(channelId)[0]!;
    const answer = { answers: [{ id: 'memory-branch', selected: ['history-qa'] }] };
    expect(await state.answerer.answer('ada', request.id, answer, OWNER_HUMAN_CONTEXT)).toBe(true);
    expect(await waiting).toEqual(answer);
    expect(native).not.toHaveBeenCalled();
  });

  it.each(['unowned', 'not-live'] as const)(
    'preserves native fallback for %s callers',
    async (kind) => {
      const state = fixture(kind === 'unowned' ? 'assignment' : 'orchestrator');
      if (kind === 'not-live') state.setLive(false);
      const ctx = new Context();
      const expected = { answers: [{ id: 'memory-branch', selected: ['main'] }] };
      const native = vi.fn(async () => expected);
      ctx.on('user-questions/request', native, { global: true });
      registerChannelUserQuestions(ctx, state.answerer);
      expect(
        await ctx.waterfall('user-questions/request', { agent: state.agent, questions }, native),
      ).toEqual(expected);
      expect(native).toHaveBeenCalledOnce();
      expect(state.channels.readMessages(channelId)).toEqual([]);
    },
  );
});
