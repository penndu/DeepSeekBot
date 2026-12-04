import { questionAnswerHash, type QuestionAnswerReceipts } from './question-answer-receipts.js';
import { z } from 'zod';
import type { Context } from '@deepseek-ai/cordis';
import type { NativeDelivery, TimedQuestionPort } from './user-questions.js';
import type { DshSessionStore } from '../sessions/source.js';

const submissionType = 'plugin:botharness/question-answer';
const submissionSchema = z.object({
  callId: z.string(),
  humanId: z.string().nullable(),
  answerHash: z.string(),
});
type Submission = z.infer<typeof submissionSchema>;

interface NativeQuestionRuntime {
  bindNativeQuestionInput?(
    sessionId: string,
    channelId: string,
    question?: { messageId: string; callId: string },
  ): NativeDelivery | undefined;
  recoverNativeQuestionInput?(
    sessionId: string,
    channelId: string,
    requestMessageId: string,
  ): NativeDelivery | undefined;
  nativeQuestionAvailable?(sessionId: string, channelId: string): boolean;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : undefined;
}

export function nativeTimedQuestions(
  ctx: Context,
  runtime: NativeQuestionRuntime,
  sessions: DshSessionStore,
  receipts?: QuestionAnswerReceipts,
): TimedQuestionPort {
  const submissions = new Map<string, Submission>();
  const remember = (sessionId: string, events: unknown) => {
    if (!Array.isArray(events)) return;
    for (const event of events) {
      const row = record(event);
      if (row?.['type'] !== submissionType || row['ignorable'] !== true) continue;
      const receipt = submissionSchema.safeParse(row['data']);
      if (receipt.success) submissions.set(sessionId + ':' + receipt.data.callId, receipt.data);
    }
  };
  const views = new Map<string, Record<string, unknown>>();
  const liveRoot = (sessionId: string): unknown => {
    const agents = record(ctx.get('agents'));
    if (typeof agents?.['get'] !== 'function') return undefined;
    const agent: unknown = agents['get'].call(agents, sessionId);
    return record(record(agent)?.['session'])?.['id'] === sessionId ? agent : undefined;
  };
  const questionsOf = (sessionId: string): Record<string, unknown> | undefined => {
    const session = record(liveRoot(sessionId))?.['session'] ?? sessions.get(sessionId);
    if (session === undefined) return views.get(sessionId);
    const service = record(ctx.get('sessionProjections'));
    if (typeof service?.['stateOf'] !== 'function') return undefined;
    const fold: unknown = service['stateOf'].call(service, session, 'userQuestions');
    const questions = record(record(fold)?.['questions']);
    if (questions === undefined) views.delete(sessionId);
    else views.set(sessionId, questions);
    return questions;
  };
  return {
    recordAnswer(sessionId, callId, answer, human) {
      if (!receipts) throw new Error('question-answer-receipts-unavailable');
      receipts.save(sessionId, callId, answer, human);
    },
    discardAnswer(sessionId, callId) {
      if (!receipts) throw new Error('question-answer-receipts-unavailable');
      receipts.discard(sessionId, callId);
    },
    answeringHuman(sessionId, callId, answer) {
      let receipt: Submission | undefined = receipts?.read(sessionId, callId);
      if (receipt === undefined) {
        const session = record(liveRoot(sessionId))?.['session'] ?? sessions.get(sessionId);
        const snapshot = record(session)?.['snapshotEvents'];
        if (typeof snapshot === 'function') remember(sessionId, snapshot.call(session));
        receipt = submissions.get(sessionId + ':' + callId);
      }
      return receipt?.humanId && receipt.answerHash === questionAnswerHash(answer)
        ? { humanId: receipt.humanId }
        : undefined;
    },
    bind: (sessionId, channelId, question) =>
      runtime.bindNativeQuestionInput?.(sessionId, channelId, question),
    recover: (sessionId, channelId, requestMessageId) =>
      runtime.recoverNativeQuestionInput?.(sessionId, channelId, requestMessageId),
    available: (sessionId, channelId) =>
      runtime.nativeQuestionAvailable?.(sessionId, channelId) ?? true,
    async load(sessionIds) {
      const query = record(ctx.get('sessionQuery'));
      const projections = record(ctx.get('sessionProjections'));
      const unavailable = new Set<string>();
      for (const sessionId of sessionIds) {
        if (liveRoot(sessionId) !== undefined || sessions.get(sessionId) !== undefined) continue;
        if (
          typeof query?.['readSession'] !== 'function' ||
          typeof projections?.['restore'] !== 'function'
        ) {
          unavailable.add(sessionId);
          continue;
        }
        try {
          const snapshot = record(await query['readSession'].call(query, sessionId));
          remember(sessionId, snapshot?.['events']);
          const restored: unknown = projections['restore'].call(
            projections,
            {},
            snapshot?.['events'],
            0,
            snapshot?.['session'],
            snapshot?.['inheritedEventCount'] ?? 0,
          );
          const questions = record(
            record(record(record(restored)?.['snapshot'])?.['values'])?.['userQuestions'],
          );
          if (questions !== undefined) views.set(sessionId, questions);
        } catch {
          unavailable.add(sessionId);
          ctx.logger.warn(`botharness.channel_question.native_read_failed session=${sessionId}`);
        }
      }
      return unavailable;
    },
    read(sessionId, callId) {
      const questions = questionsOf(sessionId);
      const active = questions?.['active'];
      if (!Array.isArray(active)) return undefined;
      const pending = record(active.find((item: unknown) => record(item)?.['callId'] === callId));
      const state = pending?.['state'];
      if (state === 'open' || state === 'continued') return { state };
      const settled = questions?.['settled'];
      if (!Array.isArray(settled)) return undefined;
      const answers = record(
        settled.find((item: unknown) => record(item)?.['callId'] === callId),
      )?.['answers'];
      if (!Array.isArray(answers)) return undefined;
      return { state: 'answered', answer: { answers } };
    },
    answer(sessionId, callId, answer) {
      const service = record(ctx.get('userQuestions'));
      const agent = liveRoot(sessionId);
      if (typeof service?.['answer'] !== 'function' || agent === undefined) return 'retry';
      return service['answer'].call(service, agent, callId, answer) === true ? 'accepted' : 'lost';
    },
  };
}
