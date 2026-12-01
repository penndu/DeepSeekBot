import { z } from 'zod';
import { memoryDsh } from './fixtures/engine-dsh.js';
import type { CodexTransport } from '../src/engines/codex-engine.js';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { engineRouteFetch } from '../src/engines/engine-route.js';
import { createEngineGateway } from '../src/engines/engine-gateway.js';
import { EngineHost } from '../src/engines/engine-host.js';
import { createEngineStore, engineStorePath } from '../src/engines/engine-store.js';
import { ownerEngineSelection } from './engine-route-fixture.js';
import { createTempRoot } from './helpers.js';
import { memberEngineBlockedForBot } from '../src/team/models.js';
import { cleanup, enabledFixture } from './team-mode-fixtures.js';

afterEach(cleanup);

describe('Orchestrator runner summaries', () => {
  it('reads legacy Session accounts only for the selected engine and the owning Bot', async () => {
    const root = createTempRoot('runner-legacy-');
    const sessions = vi.fn((slug: string) =>
      slug === 'ada' ? ['newest', 'oldest'] : slug === 'eve' ? ['other'] : [],
    );
    const detect = vi.fn();
    const host = new EngineHost({
      root,
      local: true,
      gateway: createEngineGateway(),
      sessions: () => undefined,
      persistence: () => undefined,
      sessionIdsForBot: sessions,
      detectCodex: detect,
    });
    try {
      host.store.rememberNativeSession('oldest', 'codex', 'thread-old', 'ChatGPT Plus');
      host.store.rememberNativeSession('newest', 'codex', 'thread-new', 'ChatGPT Pro');
      host.store.rememberNativeSession('other', 'codex', 'thread-other', 'ChatGPT Team');
      expect(host.orchestratorRunner('ada')).toBeUndefined();
      expect(sessions).not.toHaveBeenCalled();
      host.use('ada', 'orchestrator', 'codex');
      expect(host.orchestratorRunner('ada')).toEqual({
        engine: 'codex',
        displayName: 'Codex',
        account: 'ChatGPT Pro',
      });
      expect(host.orchestratorRunner('eve')).toBeUndefined();
      host.store.rememberAccount('ada', 'codex', 'ChatGPT Plus');
      sessions.mockClear();
      for (let index = 0; index < 100; index += 1)
        expect(host.orchestratorRunner('ada')).toEqual({
          engine: 'codex',
          displayName: 'Codex',
          account: 'ChatGPT Plus',
        });
      expect(sessions).not.toHaveBeenCalled();
      expect(detect).not.toHaveBeenCalled();
      host.use('fresh', 'orchestrator', 'codex');
      for (let index = 0; index < 100; index += 1)
        expect(host.orchestratorRunner('fresh')).toEqual({ engine: 'codex', displayName: 'Codex' });
      expect(sessions).toHaveBeenCalledTimes(1);
      host.use('fresh', 'orchestrator', undefined);
      const restored = createEngineStore(engineStorePath(root));
      expect(restored.account('ada', 'codex')).toBe('ChatGPT Plus');
      expect(restored.account('eve', 'codex')).toBeUndefined();
      host.use('ada', 'orchestrator', undefined);
      expect(host.orchestratorRunner('ada')).toBeUndefined();
      expect(restored.selections()).toEqual([
        { botSlug: 'ada', role: 'orchestrator', engine: 'codex', fallback: false },
      ]);
      expect(createEngineStore(engineStorePath(root)).selections()).toEqual([]);
    } finally {
      await host.close();
    }
  });
});

it.each(['orchestrator', 'assignment'] as const)(
  'keeps an explicit native %s selection instead of inheriting the Default preset engine',
  async (role) => {
    const root = createTempRoot('runner-native-selection-');
    const open = () =>
      new EngineHost({
        root,
        local: true,
        inheritedChoice: () => ({ engine: 'codex', model: 'gpt-6' }),
        gateway: createEngineGateway(),
        sessions: () => undefined,
        persistence: () => undefined,
      });
    const host = open();
    try {
      expect(host.engineFor('ada', role)).toBe('codex');
      const bridge = ownerEngineSelection(host, (slug) => slug === 'ada');
      expect(
        await bridge.engineSelection({ action: 'use', bot: 'ada', role, engine: null }),
      ).toMatchObject({ ok: true });
      expect(host.engineFor('ada', role)).toBeUndefined();
      expect(host.choiceFor('ada', role)).toBeUndefined();
      const restored = open();
      try {
        expect(restored.engineFor('ada', role)).toBeUndefined();
        expect(restored.engineFor('eve', role)).toBe('codex');
        restored.use('ada', role, undefined);
        expect(restored.engineFor('ada', role)).toBe('codex');
      } finally {
        await restored.close();
      }
    } finally {
      await host.close();
    }
  },
);

it('updates runner notifications and emits only one title through fake engine turns and resume', async () => {
  const root = createTempRoot('runner-turn-');
  const dsh = memoryDsh();
  const snapshots: unknown[] = [];
  const teamFixture = process.platform === 'linux' ? await enabledFixture() : undefined;
  if (teamFixture)
    expect(teamFixture.registry.create({ slug: 'ada', displayName: 'Ada' }).ok).toBe(true);
  let plan = 'plus';
  let memberEngineBlocked = false;
  let pauseTurn = false;
  let finishPausedTurn: (() => void) | undefined;
  const host = new EngineHost({
    root,
    local: true,
    sessions: () => dsh.store,
    persistence: () => dsh.persistence,
    gateway: {
      start: async () => 'http://engine-test.invalid',
      grant: () => ({
        url: 'http://engine-test.invalid',
        token: 'test-only',
        revoke: () => undefined,
      }),
      close: async () => undefined,
    },
    memberEngineBlocked: (slug) =>
      memberEngineBlocked ||
      (teamFixture !== undefined &&
        memberEngineBlockedForBot(teamFixture.team, teamFixture.registry.get(slug))),
    changed: () => snapshots.push(host.orchestratorRunner('ada')),
    openCodex: () => {
      const listeners: Array<(message: unknown) => void> = [];
      const emit = (message: unknown) => listeners.forEach((listener) => listener(message));
      return {
        onMessage: (listener) => {
          listeners.push(listener);
        },
        onExit: () => undefined,
        close: async () => undefined,
        send: (message) => {
          const parsed = z.object({ id: z.number(), method: z.string() }).safeParse(message);
          if (!parsed.success) return;
          const { id, method } = parsed.data;
          const result =
            method === 'account/read'
              ? { account: { type: 'chatgpt', planType: plan } }
              : method.startsWith('thread/')
                ? { thread: { id: 'native-thread' }, model: 'gpt-6-astra' }
                : method === 'turn/start'
                  ? { turn: { id: 'turn' } }
                  : {};
          queueMicrotask(() => emit({ id, result }));
          if (method === 'turn/start') {
            const finish = () =>
              emit({ method: 'turn/completed', params: { turn: { status: 'completed' } } });
            if (pauseTurn) finishPausedTurn = finish;
            else setTimeout(finish, 5);
          }
          if (method === 'turn/interrupt')
            queueMicrotask(() =>
              emit({ method: 'turn/completed', params: { turn: { status: 'interrupted' } } }),
            );
        },
      } satisfies CodexTransport;
    },
  });
  const request = {
    botSlug: 'ada',
    sessionId: 'runner-turn',
    channelId: 'dm-ada',
    input:
      '[Human DM]\nSource Event ID: s1 [Human]\nChannel: dm-ada\nMessage ID: m1\nFix the build',
    instructions: 'You are Ada',
    tools: [],
    execute: async () => undefined,
    signal: new AbortController().signal,
  };
  try {
    host.use('ada', 'orchestrator', 'codex');
    await host.runTurn(request);
    plan = 'pro';
    await host.runTurn({ ...request, input: 'Second message' });
    expect(host.describe(request.sessionId)?.account).toBe('ChatGPT pro');
    expect(snapshots).toEqual([
      { engine: 'codex', displayName: 'Codex' },
      { engine: 'codex', displayName: 'Codex', account: 'ChatGPT plus' },
      { engine: 'codex', displayName: 'Codex', account: 'ChatGPT plus', model: 'gpt-6-astra' },
      { engine: 'codex', displayName: 'Codex', account: 'ChatGPT pro', model: 'gpt-6-astra' },
    ]);
    pauseTurn = true;
    const trialTurn = host.runTurn({ ...request, input: 'Turn started during trial' });
    await vi.waitFor(() => expect(finishPausedTurn).toBeDefined());
    memberEngineBlocked = true;
    finishPausedTurn?.();
    await trialTurn;
    await expect(host.runTurn(request)).rejects.toMatchObject({ code: 'engine-member-unisolated' });
    memberEngineBlocked = false;

    const running = host.runTurn({ ...request, input: 'Interrupted message' });
    const refused = expect(running).rejects.toMatchObject({ code: 'engine-member-unisolated' });
    await vi.waitFor(() => expect(host.describe(request.sessionId)?.state).toBe('running'));
    memberEngineBlocked = true;
    await host.releaseBlockedSessions();
    await refused;
    expect(host.store.nativeSession(request.sessionId)?.nativeId).toBe('native-thread');
    const response = await engineRouteFetch(
      new Request('http://localhost/api/botharness/engines', {
        method: 'POST',
        body: JSON.stringify({ action: 'use', bot: 'ada', role: 'orchestrator', engine: 'codex' }),
      }),
      { host, botExists: () => true, ...ownerEngineSelection(host, () => true) },
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: { code: 'engine-member-unisolated' } });
    await expect(host.runTurn(request)).rejects.toMatchObject({ code: 'engine-member-unisolated' });
    memberEngineBlocked = false;
    pauseTurn = false;
    await host.runTurn({ ...request, input: 'Message after resume' });
    const events = dsh.stored.get(request.sessionId)!.events;
    expect(
      events.filter((event) => event.type === 'session/title').map((event) => event.data.title),
    ).toEqual(['Fix the build']);
    expect(
      events.filter((event) => event.type === 'turn/start').map((event) => event.data.turn),
    ).toEqual([1, 2, 3, 4, 5]);
    expect(createEngineStore(engineStorePath(root)).account('ada', 'codex')).toBe('ChatGPT pro');
    if (teamFixture) {
      vi.spyOn(teamFixture.registry, 'get').mockReturnValue(undefined);
      expect(host.describe(request.sessionId)?.state).toBe('idle');
      await expect(host.runTurn(request)).rejects.toMatchObject({
        code: 'engine-member-unisolated',
      });
      const fresh = { ...request, sessionId: 'unregistered-runner' };
      await expect(host.runTurn(fresh)).rejects.toMatchObject({ code: 'engine-member-unisolated' });
      expect(host.describe(fresh.sessionId)).toBeUndefined();
    }
    host.use('ada', 'orchestrator', undefined);
    expect(snapshots.at(-1)).toBeUndefined();
  } finally {
    await host.close();
  }
});
