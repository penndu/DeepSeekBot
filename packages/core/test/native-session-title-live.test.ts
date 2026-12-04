import { Context } from '@deepseek-ai/cordis';
import { foldSessionTitle } from '@deepseek-ai/dsh-session-title';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { apply, type BotHarnessCore } from '../src/index.js';
import { createTempRoot } from './helpers.js';

const contexts: Context[] = [];

beforeEach(() => {
  vi.stubEnv('DSH_HOME', createTempRoot('botharness-native-title-'));
});

afterEach(async () => {
  for (const ctx of contexts.splice(0).reverse()) await ctx.fiber.dispose();
  vi.unstubAllEnvs();
});

type Event = { type: string; seq: number; time: number; data: Record<string, unknown> };

function nativeHost() {
  const ctx = new Context().extend({ invocation: { peer: { principal: { kind: 'owner' } } } });
  contexts.push(ctx);
  const id = 'native-title-1';
  const events: Event[] = [];
  const header = { id, cwd: '/work/site', createdAt: 1 };
  const session = { id, header, snapshotEvents: () => events };
  const title = () => foldSessionTitle(events as never)?.title;
  ctx.provide('tools', { register: () => () => undefined, guard: () => () => undefined });
  ctx.provide('systemPrompt', { section: () => () => undefined });
  ctx.provide('sessions', {
    list: () => [session],
    get: (key: string) => (key === id ? session : undefined),
  });
  ctx.provide('agents', {
    create: vi.fn(),
    get: () => undefined,
    resume: vi.fn(),
    list: () => [],
  } as never);
  ctx.provide('skills', { register: () => () => undefined });
  ctx.provide('sessionController', {
    list: async () => ({
      items: [
        {
          sessionId: id,
          cwd: header.cwd,
          running: false,
          updatedAt: events.at(-1)?.time ?? 1,
          projections: { values: { title: title(), sessionListMetadata: { lastPromptAt: 1 } } },
        },
      ],
    }),
    projections: async () => ({ values: { title: title() } }),
    state: async () => ({
      cursor: events.length,
      active: false,
      running: false,
      queue: [],
      pendingInput: [],
    }),
    async *follow() {
      yield {
        type: 'snapshot',
        projections: { values: { title: title() } },
        records: events.map((event) => ({ event })),
        cursor: events.at(-1)?.seq ?? 0,
      };
    },
  } as never);
  apply(ctx, { enabled: true });
  const core = ctx.get('botharness') as BotHarnessCore | undefined;
  const bridge = ctx.get('botharnessBridge');
  if (core === undefined || bridge === undefined) throw new Error('Core unavailable');
  const append = (type: string, data: Record<string, unknown>) => {
    const event = { type, seq: events.length + 1, time: events.length + 1, data };
    events.push(event);
    ctx.emit('session/event', session as never, event as never);
  };
  return { id, core, bridge, append };
}

it('pushes a DSH-generated title to the Session list and header without a reload', async () => {
  const { id, core, bridge, append } = nativeHost();
  const pushed = vi.spyOn(core.live, 'publishResourceChanged');
  const prompt = 'please fix the login redirect loop on the site';
  append('user/message', { content: [{ type: 'text', text: prompt }], source: { kind: 'user' } });
  append('session/title', {
    title: prompt,
    messageSeqs: [1],
    source: { kind: 'fallback' },
  });
  await vi.waitFor(() => expect(pushed).toHaveBeenCalledWith('sessions'), { timeout: 3_000 });
  pushed.mockClear();
  const opened = await bridge.sessionListChanges();
  const cursor = opened.cursor;
  const firstRows = await bridge.sessionList();
  expect(firstRows.sessions).toMatchObject([{ sessionId: id, title: prompt }]);
  const firstView = await bridge.sessionTranscript(null, id);
  expect(firstView).toMatchObject({ displayTitle: prompt, titleFallback: true });
  const liveBefore = await bridge.sessionLive(null, id, undefined, new AbortController().signal);
  expect(pushed).not.toHaveBeenCalled();

  append('session/title', {
    title: 'Login redirect fix',
    messageSeqs: [1],
    source: { kind: 'provider', provider: 'dsh-title' },
  });

  await vi.waitFor(() => expect(pushed).toHaveBeenCalledWith('sessions'), { timeout: 3_000 });
  const changed = await bridge.sessionListChanges(cursor.seq, cursor.epoch);
  expect(changed).toMatchObject({ sessions: [{ sessionId: id, title: 'Login redirect fix' }] });
  const liveAfter = await bridge.sessionLive(
    null,
    id,
    liveBefore.revision,
    new AbortController().signal,
  );
  expect(liveAfter.seq).toBeGreaterThan(firstView.seq);
  const view = await bridge.sessionTranscript(null, id);
  expect(view.displayTitle).toBe('Login redirect fix');
  expect(view).not.toHaveProperty('titleFallback');
}, 20_000);
