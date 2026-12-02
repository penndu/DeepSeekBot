import { expect, it } from 'vitest';

import { OWNER_HUMAN_CONTEXT } from '../src/humans/context.js';
import { createAssignmentsBridgeMethods } from '../src/features/assignments/methods.js';

function read(recorded: unknown, engine: unknown) {
  const methods = createAssignmentsBridgeMethods(OWNER_HUMAN_CONTEXT, {
    channels: {
      get: () => ({ id: 'group-1', type: 'group' }),
      listHumanMembers: () => [{ humanId: OWNER_HUMAN_CONTEXT.humanId }],
    },
    ownership: { subagentCounts: () => new Map() },
    registry: { get: () => undefined },
    runtime: {
      listChannelAssignments: () => [
        {
          sessionId: 'assignment-1',
          botSlug: 'ada',
          modelRoute: { provider: 'opencode-go', model: 'deepseek-v4.1-flash' },
        },
      ],
      sessionTurnTarget: () => recorded,
    },
    describeEngineSession: () => engine,
  } as never);
  const result = methods.channelAssignments({ channelId: 'group-1' });
  return result.ok ? result.value.assignments[0] : undefined;
}

it('reports the engine model of an engine Assignment without its account or DSH route', () => {
  const row = read(
    { kind: 'engine', engine: 'codex', account: 'ChatGPT pro', model: 'gpt-6.2-sol' },
    { engine: 'codex', account: 'ChatGPT pro', state: 'idle' },
  );
  expect(row).toMatchObject({
    currentTarget: { kind: 'engine', engine: 'codex', model: 'gpt-6.2-sol' },
  });
  expect(row).not.toHaveProperty('modelRoute');
  expect(JSON.stringify(row)).not.toContain('ChatGPT');
});

it('keeps the DSH route of a native Assignment', () => {
  const row = read(
    { kind: 'dsh', provider: 'opencode-go', model: 'deepseek-v4.1-flash' },
    undefined,
  );
  expect(row).toMatchObject({ modelRoute: { model: 'deepseek-v4.1-flash' } });
  expect(row).not.toHaveProperty('currentTarget');
});
