import { join } from 'node:path';
import type { Agent } from '@deepseek-ai/dsh-agent';
import { expect, it, vi } from 'vitest';
import { createChannelStore } from '../src/channels/store.js';
import { ChannelUserQuestions, type TimedQuestionPort } from '../src/channels/user-questions.js';
import { humanContext, OWNER_HUMAN_CONTEXT as owner } from '../src/humans/context.js';
import { channelId, questions, sessionId } from './fixtures/user-questions.js';
import { createTempRoot, createTestOwnership } from './helpers.js';
import { fingerprint } from './lark-approval-fixtures.js';

const member = humanContext('member');
const actor = {
  platform: 'feishu' as const,
  bindingId: 'binding',
  fingerprint,
  actorId: 'ou_bob',
  pairingId: 'pairing',
  pairingRevision: 1,
  conversationId: 'oc_private',
  messageId: 'om_card',
};
const answer = { answers: [{ id: 'memory-branch', selected: ['main'] }] };

async function ask(timed: boolean) {
  const channels = createChannelStore({
    rootDir: join(createTempRoot('question-answerer-'), 'channels'),
  });
  channels.getOrCreateDm(owner, 'ada', 'Ada');
  const answered = vi.fn();
  let state: 'open' | 'continued' = 'open';
  const port: TimedQuestionPort = {
    read: () => ({ state }),
    answer: () => 'accepted',
    recordAnswer: () => undefined,
  };
  const broker = new ChannelUserQuestions(
    channels,
    createTestOwnership({ [sessionId]: { botSlug: 'ada', rootRole: 'orchestrator' } }),
    () => true,
    () => undefined,
    () => undefined,
    timed ? port : undefined,
    undefined,
    undefined,
    answered,
  );
  const controller = new AbortController();
  const agent = { session: { id: sessionId, header: { cwd: '/qa' } } } as Agent;
  const result = broker.ask({
    agent,
    questions,
    signal: controller.signal,
    ...(timed && { wait: { timed: true, callId: 'call' } }),
  } as Parameters<ChannelUserQuestions['ask']>[0]);
  void result.catch(() => undefined);
  const messageId = await vi.waitFor(() => {
    const id = channels.readMessages(channelId)[0]?.id;
    if (!id || broker.requests('ada').length === 0) throw new Error('Missing question card');
    return id;
  });
  return {
    answered,
    broker,
    messageId,
    detach() {
      state = 'continued';
      controller.abort(Object.assign(new Error('Fixture timeout'), { code: 'ASK_TIMED_OUT' }));
    },
  };
}

it.each([
  { route: 'card', timed: false, detached: false },
  { route: 'live timed question', timed: true, detached: false },
  { route: 'continued timed question', timed: true, detached: true },
])('reports who answered a $route', async ({ timed, detached }) => {
  const person = await ask(timed);
  if (detached) person.detach();
  expect(await person.broker.answer('ada', person.messageId, answer, member)).toBe(true);
  expect(person.answered.mock.calls).toEqual([[sessionId, member, undefined]]);
  const outside = await ask(timed);
  if (detached) outside.detach();
  expect(
    await outside.broker.answer('ada', outside.messageId, answer, owner, {
      actor,
      authorized: () => true,
    }),
  ).toBe(true);
  expect(outside.answered.mock.calls).toEqual([[sessionId, owner, actor]]);
  person.broker.close();
  outside.broker.close();
});
