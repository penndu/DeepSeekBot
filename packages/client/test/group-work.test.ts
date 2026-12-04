// @vitest-environment jsdom
import { type Root } from 'react-dom/client';
import { type ChannelAssignmentSummary } from '../../core/src/runtime/bot-runtime.js';
import { type ChannelSummary } from '../src/client/store.js';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => ({
  ...(await import('./primitive-mocks.js')).shellPrimitives(),
  ...(await import('./primitive-mocks.js')).comboboxPrimitives(),

  relativeTime: () => ({ unit: 'now', n: 0 }),
}));

import type { BridgeActions } from '../src/client/actions.js';
import { GroupWorkEntry } from '../src/client/group-work-entry.js';
import { zhTranslate } from '../src/client/locale.js';
import { store } from '../src/client/store.js';

const AT = '2026-10-08T00:00:00Z';

const GROUP: ChannelSummary = {
  id: 'g-qa',
  type: 'group',
  name: 'QA 群',
  members: ['ada', 'bob'],
  createdAt: AT,
  updatedAt: AT,
};

const assignment = (
  sessionId: string,
  botSlug: string,
  purpose: string,
  activity: ChannelAssignmentSummary['activity'],
  report?: NonNullable<ChannelAssignmentSummary['latestReport']>['state'],
): ChannelAssignmentSummary => ({
  sessionId,
  botSlug,
  title: purpose,
  description: purpose,
  activity,
  ...(report === undefined
    ? {}
    : { latestReport: { state: report, summary: purpose + ' report', at: AT } }),
  createdAt: AT,
  updatedAt: AT,
});

let root: Root;
let host: HTMLDivElement;
let actions: BridgeActions;
let assignments: ChannelAssignmentSummary[];

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  store.setRoster(
    [
      { slug: 'ada', displayName: 'Ada', roles: [], aggregateState: 'idle', createdAt: AT },
      { slug: 'bob', displayName: 'Bob', roles: [], aggregateState: 'idle', createdAt: AT },
    ] as never,
    [GROUP],
  );
  assignments = [];
  actions = {
    channelAssignments: vi.fn(async () => assignments),
    openSession: vi.fn(),
  } as unknown as BridgeActions;
});

afterEach(async () => {
  await act(async () => root.unmount());
  store.applyActivity({ generation: 'reset', revision: 0, bots: [] });
  store.setRoster([], []);
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

const render = () =>
  act(async () =>
    root.render(
      createElement(GroupWorkEntry, {
        scope: 'channel',
        channelId: GROUP.id,
        botSlug: undefined,
        actions,
        t: zhTranslate,
        nativeSessions: (() => {
          const snapshot = {
            ids: assignments.map((a) => a.sessionId),
            byId: Object.fromEntries(
              assignments.map((a) => [
                a.sessionId,
                { displayTitle: a.title, updatedAt: 1, running: a.activity === 'working' },
              ]),
            ),
          };
          return { subscribe: () => () => {}, getSnapshot: () => snapshot };
        })(),
      }),
    ),
  );

it('groups the Group’s Assignments and keeps Done collapsed', async () => {
  assignments = [
    assignment('s-ask', 'bob', 'Pick a branch', 'idle', 'waiting-human'),
    assignment('s-run', 'ada', 'Run the build', 'working', 'progress'),
    assignment('s-idle', 'bob', 'Draft notes', 'idle'),
    assignment('s-done', 'ada', 'Ship docs', 'idle', 'completed'),
    assignment('s-stop', 'bob', 'Stopped task', 'stopped'),
    { ...assignment('s-old', 'ada', 'Old task', 'idle', 'completed'), archivedAt: AT },
  ];
  await render();
  expect(actions.channelAssignments).toHaveBeenCalledWith(GROUP.id);
  const sections = [...host.querySelectorAll('section[data-group]')];
  expect(sections.map((section) => section.getAttribute('data-group'))).toEqual([
    'waiting',
    'working',
    'idle',
    'done',
  ]);
  const titles = () =>
    [...host.querySelectorAll('.bh-card-title')].map((title) => title.textContent);
  expect(titles()).toEqual([
    'Pick a branch',
    'Run the build',
    'Draft notes',
    'Ship docs',
    'Stopped task',
  ]);
  expect(host.querySelector('.bh-card-row')?.textContent).toContain('Pick a branch report');
  expect(host.querySelector('.bh-card-row')?.textContent).toContain('Bob');

  const done = host.querySelector<HTMLButtonElement>('section[data-group="done"] button')!;
  expect(done.getAttribute('aria-expanded')).toBe('false');
  expect(done.textContent).toContain(zhTranslate('sessions.section.resolved'));
  await act(async () => done.click());
  expect(titles()).toEqual([
    'Pick a branch',
    'Run the build',
    'Draft notes',
    'Ship docs',
    'Stopped task',
    'Old task',
  ]);

  await act(async () => host.querySelector<HTMLButtonElement>('.bh-card-main')!.click());
  expect(actions.openSession).toHaveBeenCalledWith('s-ask');
});

it('shows an engine Assignment as its logo, short model name and external-engine badge', async () => {
  assignments = [
    {
      ...assignment('s-run', 'ada', 'Run the build', 'working', 'progress'),
      modelRoute: { provider: 'deepseek', model: 'deepseek-v4' },
      currentTarget: {
        kind: 'engine',
        engine: 'claude',
        account: 'Claude Max',
        model: 'claude-opus-5-5',
      },
    },
  ];
  (actions as { routingGroupEngines?: unknown }).routingGroupEngines = vi.fn(async () => [
    {
      engine: 'claude',
      available: true,
      models: [{ id: 'claude-opus-5-5', name: 'Opus 5.5', efforts: [] }],
    },
  ]);
  await render();
  const row = host.querySelector('.bh-card-row')!;
  expect(row.querySelector('[data-session-meta-chip="engine"]')?.textContent).toBe('Opus 5.5');
  expect(row.querySelector('[data-external-engine-badge]')?.getAttribute('aria-label')).toBe(
    zhTranslate('engine.externalLabel'),
  );
  expect(row.textContent).not.toContain('deepseek');
});

it('shows the Assignment model and reads its Subagents only when expanded', async () => {
  assignments = [
    {
      ...assignment('s-run', 'ada', 'Run the build', 'working', 'progress'),
      modelRoute: { provider: 'deepseek', model: 'deepseek-v4', reasoningEffort: 'high' },
      subagentCount: 2,
    },
    assignment('s-idle', 'bob', 'Draft notes', 'idle'),
  ];
  const sessionSubagents = vi.fn(async () => ({
    omitted: 0,
    subagents: [
      {
        sessionId: 'sub-1',
        index: 1,
        title: 'Check the docs',
        route: { provider: 'deepseek', model: 'deepseek-v4-flash' },
        state: 'done' as const,
        toolCount: 3,
      },
      { sessionId: 'sub-2', index: 2, state: 'running' as const, toolCount: 0 },
    ],
  }));
  (actions as { sessionSubagents?: unknown }).sessionSubagents = sessionSubagents;
  await render();
  const row = host.querySelector('.bh-card-row')!;
  expect(row.textContent).toContain('deepseek/deepseek-v4 · high');
  expect(host.querySelectorAll('[data-session-subagents-toggle]')).toHaveLength(1);
  expect(sessionSubagents).not.toHaveBeenCalled();

  const toggle = host.querySelector<HTMLButtonElement>('[data-session-subagents-toggle]')!;
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  await act(async () => toggle.click());
  expect(sessionSubagents).toHaveBeenCalledWith('ada', 's-run');
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  const list = host.querySelector('[data-session-subagents="s-run"]')!;
  const rows = [...list.querySelectorAll('.bh-card-row')].map((item) => item.textContent ?? '');
  expect(rows[0]).toContain(zhTranslate('sessions.subagents.untitled', { index: '02' }));
  expect(rows[0]).toContain(zhTranslate('sessions.subagents.state.running'));
  expect(rows[1]).toContain('Check the docs');
  expect(rows[1]).toContain('deepseek/deepseek-v4-flash');
  expect(rows[1]).toContain(zhTranslate('sessions.subagents.state.done'));

  await act(async () => toggle.click());
  expect(host.querySelector('[data-session-subagents]')).toBeNull();
});

it('says where Group work will appear before there is any', async () => {
  await render();
  expect(host.querySelector('[role="status"]')?.textContent).toBe(zhTranslate('groupWork.empty'));
  expect(host.querySelector('section')).toBeNull();
});

const orchestratorActivity = (revision: number, running: readonly string[], turn = 1) =>
  store.applyActivity({
    generation: 'group-work-host',
    revision,
    bots: ['ada', 'bob'].map((slug) =>
      running.includes(slug)
        ? {
            slug,
            state: 'working' as const,
            sessions: [
              {
                id: `activity-${slug === 'ada' ? 'aaaaaaaa' : 'bbbbbbbb'}-1111-4111-8111-${String(turn).padStart(12, '0')}`,
                role: 'orchestrator' as const,
                revision,
                at: 1,
                state: 'working' as const,
              },
            ],
          }
        : { slug, state: 'idle' as const },
    ),
  });

it('lists running member Orchestrators under Working now and stops one into this Group', async () => {
  assignments = [assignment('s-run', 'ada', 'Run the build', 'working', 'progress')];
  const readSessions = vi.fn(async (slug: string) => [
    { sessionId: `${slug}-old`, role: 'orchestrator', createdAt: '2026-10-01T00:00:00Z' },
    {
      sessionId: `${slug}-orch`,
      role: 'orchestrator',
      createdAt: '2026-10-02T00:00:00Z',
      currentOrchestrator: true,
    },
    { sessionId: 's-run', role: 'assignment', createdAt: AT },
  ]);
  let settle: () => void = () => undefined;
  const stopSession = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        settle = resolve;
      }),
  );
  Object.assign(actions, { readSessions, stopSession });
  await render();
  expect(host.querySelector('section[data-group="working-now"]')).toBeNull();

  await act(async () => orchestratorActivity(1, ['ada', 'bob']));
  const workingNow = () => host.querySelector('section[data-group="working-now"]');
  const names = () =>
    [...(workingNow()?.querySelectorAll('.bh-card-title') ?? [])].map((t) => t.textContent);
  expect(names()).toEqual(['Ada', 'Bob']);
  expect(workingNow()?.textContent).toContain(zhTranslate('groupWork.workingNow'));
  expect(
    [...host.querySelectorAll('section[data-group]')].map((s) => s.getAttribute('data-group')),
  ).toEqual(['working-now', 'working']);

  await act(async () => orchestratorActivity(2, ['bob']));
  expect(names()).toEqual(['Bob']);

  const stop = workingNow()!.querySelector<HTMLButtonElement>('[data-session-stop]')!;
  expect(stop.getAttribute('aria-label')).toBe(zhTranslate('sessions.stopNamed', { title: 'Bob' }));
  await act(async () => stop.click());
  expect(stopSession).toHaveBeenCalledWith('bob', 'bob-orch', GROUP.id);
  expect(stop.disabled).toBe(true);
  expect(workingNow()?.textContent).toContain(zhTranslate('sessions.status.stopping'));

  await act(async () => settle());
  expect(workingNow()?.textContent).toContain(zhTranslate('sessions.status.stopping'));
  await act(async () => orchestratorActivity(3, []));
  expect(workingNow()).toBeNull();

  await act(async () => orchestratorActivity(4, ['bob'], 2));
  expect(workingNow()?.querySelector<HTMLButtonElement>('[data-session-stop]')?.disabled).toBe(
    false,
  );
  await act(async () => workingNow()!.querySelector<HTMLButtonElement>('.bh-card-main')!.click());
  expect(actions.openSession).toHaveBeenCalledWith('bob-orch');
});

it('ignores Orchestrators of Bots outside the Group', async () => {
  store.setRoster(
    [
      { slug: 'ada', displayName: 'Ada', roles: [], aggregateState: 'idle', createdAt: AT },
      { slug: 'bob', displayName: 'Bob', roles: [], aggregateState: 'idle', createdAt: AT },
      { slug: 'cy', displayName: 'Cy', roles: [], aggregateState: 'idle', createdAt: AT },
    ] as never,
    [GROUP],
  );
  Object.assign(actions, { readSessions: vi.fn(async () => []) });
  await render();
  await act(async () =>
    store.applyActivity({
      generation: 'outsider-host',
      revision: 1,
      bots: [
        {
          slug: 'cy',
          state: 'working',
          sessions: [
            {
              id: 'activity-cccccccc-1111-4111-8111-111111111111',
              role: 'orchestrator',
              revision: 1,
              at: 1,
              state: 'working',
            },
          ],
        },
      ],
    }),
  );
  expect(host.querySelector('section[data-group="working-now"]')).toBeNull();
});
